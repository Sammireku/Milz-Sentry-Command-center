import type { EventStore } from '../db';
import type { SseBroker } from '../sse';
import type { UnifiedEvent, WorkerModule } from '../types';

export interface RunnerHooks {
  onNewHighSeverityEvent?: (event: UnifiedEvent) => Promise<void> | void;
}

export class RateLimitError extends Error {
  retryAfterMs: number;
  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

export class PermanentHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 8000, ...rest } = init;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...rest,
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'MilzSentryCommand/2.0',
        ...(rest.headers || {}),
      },
    });
    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get('retry-after') || '60');
      throw new RateLimitError(
        `HTTP 429 Rate Limited by ${new URL(url).hostname}`,
        (Number.isFinite(retryAfterSec) ? retryAfterSec : 60) * 1000
      );
    }
    if (!res.ok) {
      const msg = `HTTP ${res.status} from ${new URL(url).hostname}`;
      if ([400, 401, 403, 404, 410].includes(res.status)) {
        throw new PermanentHttpError(msg, res.status);
      }
      throw new Error(msg);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export class WorkerRunner {
  private workers: WorkerModule<any>[] = [];
  private timers = new Map<string, NodeJS.Timeout>();
  private lastRunAt = new Map<string, number>();
  private rateLimitUntil = new Map<string, number>();
  private running = new Set<string>();

  constructor(
    private store: EventStore,
    private sse: SseBroker,
    private hooks: RunnerHooks = {}
  ) {}

  register(worker: WorkerModule<any>) {
    this.workers.push(worker);
    this.store.registerSource(worker.name, worker.domain, worker.phase, worker.scheduleMs);
  }

  getWorkers() {
    return this.workers;
  }

  async runWorker(name: string, force = false): Promise<{ ok: boolean; count: number; error?: string }> {
    const worker = this.workers.find((w) => w.name === name);
    if (!worker) {
      return { ok: false, count: 0, error: `Unknown worker ${name}` };
    }
    if (this.running.has(name)) {
      return { ok: false, count: 0, error: 'Already running' };
    }

    if (worker.requiresKey && !(process.env[worker.requiresKey] || '').trim()) {
      const msg = `${worker.requiresKey} not configured (optional)`;
      this.store.recordSourceFailure(name, 0, msg);
      return { ok: false, count: 0, error: msg };
    }

    const now = Date.now();
    const blockedUntil = this.rateLimitUntil.get(name) || 0;
    if (!force && now < blockedUntil) {
      return { ok: false, count: 0, error: 'Rate limit backoff active' };
    }

    const minInterval = worker.minIntervalMs ?? 5000;
    const last = this.lastRunAt.get(name) || 0;
    if (!force && now - last < minInterval) {
      return { ok: false, count: 0, error: 'Respecting minimum source interval' };
    }

    this.running.add(name);
    this.lastRunAt.set(name, now);
    const start = Date.now();

    try {
      const raw = await this.executeWithRetry(() => worker.fetch(), name);
      const normalized = worker.normalize(raw);
      let persistedCount = 0;

      for (const item of normalized) {
        const result = this.store.upsertEvent(item);
        persistedCount++;
        if (result.action === 'inserted' || result.action === 'updated') {
          this.sse.emitEvent(result.action, result.event);
          if (this.hooks.onNewHighSeverityEvent) {
            Promise.resolve(this.hooks.onNewHighSeverityEvent(result.event)).catch((err) =>
              console.warn('Alert evaluator hook warning:', err?.message)
            );
          }
        }
      }

      const latency = Date.now() - start;
      this.store.recordSourceSuccess(name, latency, persistedCount);
      this.sse.emitHealthUpdate(this.workers.length);
      return { ok: true, count: persistedCount };
    } catch (err: any) {
      const latency = Date.now() - start;
      const msg = err?.message || 'Worker execution failed';
      if (err instanceof RateLimitError) {
        this.rateLimitUntil.set(name, Date.now() + err.retryAfterMs);
      }
      this.store.recordSourceFailure(name, latency, msg);
      this.sse.emitHealthUpdate(this.workers.length);
      return { ok: false, count: 0, error: msg };
    } finally {
      this.running.delete(name);
    }
  }

  private async executeWithRetry<T>(fn: () => Promise<T>, sourceName: string, maxRetries = 2): Promise<T> {
    let attempt = 0;
    let lastError: unknown;
    while (attempt <= maxRetries) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (err instanceof RateLimitError || err instanceof PermanentHttpError || attempt === maxRetries) {
          throw err;
        }
        const backoff = Math.min(8000, 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        if (attempt >= 1) {
          console.warn(`[worker:${sourceName}] attempt ${attempt + 1} failed, retrying in ${backoff}ms`);
        } else {
          console.info(`[worker:${sourceName}] transient retry 1 in ${backoff}ms`);
        }
        await new Promise((r) => setTimeout(r, backoff));
        attempt++;
      }
    }
    throw lastError;
  }

  startAll(staggerInitialMs = 250) {
    this.workers.forEach((worker, idx) => {
      const initialDelay = idx * staggerInitialMs;
      const initTimer = setTimeout(() => {
        this.runWorker(worker.name, true).catch(() => {});
        const interval = setInterval(() => {
          this.runWorker(worker.name).catch(() => {});
        }, worker.scheduleMs);
        if (interval.unref) interval.unref();
        this.timers.set(worker.name, interval);
      }, initialDelay);
      if (initTimer.unref) initTimer.unref();
    });
  }

  stopAll() {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
  }
}
