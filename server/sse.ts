import type { Response, Request } from 'express';
import crypto from 'node:crypto';
import type { EventDomain, UnifiedEvent } from './types';

interface SseClient {
  id: string;
  res: Response;
  domains: Set<EventDomain> | null;
  minSeverity: number;
  keywords: string[];
  includeSensitive: boolean;
}

export class SseBroker {
  private clients = new Map<string, SseClient>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.heartbeatTimer = setInterval(() => {
      for (const [id, client] of this.clients.entries()) {
        try {
          client.res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          this.clients.delete(id);
        }
      }
    }, 25000);
    if (this.heartbeatTimer.unref) this.heartbeatTimer.unref();
  }

  subscribe(req: Request, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const domainsRaw = typeof req.query.domains === 'string' ? req.query.domains : '';
    const domainsList = domainsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as EventDomain[];

    const keywordsRaw = typeof req.query.keywords === 'string' ? req.query.keywords : '';
    const keywords = keywordsRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const minSeverity = Number(req.query.minSeverity || 0) || 0;
    const includeSensitive = req.query.includeSensitive === 'true';

    const id = crypto.randomUUID();
    const client: SseClient = {
      id,
      res,
      domains: domainsList.length > 0 ? new Set(domainsList) : null,
      minSeverity,
      keywords,
      includeSensitive,
    };

    this.clients.set(id, client);
    res.write(`event: connected\ndata: ${JSON.stringify({ clientId: id, timestamp: new Date().toISOString() })}\n\n`);

    req.on('close', () => {
      this.clients.delete(id);
    });
  }

  emitEvent(action: 'inserted' | 'updated', event: UnifiedEvent) {
    if (this.clients.size === 0) return;

    const payload = JSON.stringify({ action, event });
    const textHaystack = `${event.title} ${event.summary} ${event.source}`.toLowerCase();

    for (const [id, client] of this.clients.entries()) {
      if (!client.includeSensitive && event.sensitivity === 'sensitive') continue;
      if (event.severity < client.minSeverity) continue;
      if (client.domains && !client.domains.has(event.domain)) continue;
      if (client.keywords.length > 0 && !client.keywords.some((kw) => textHaystack.includes(kw))) continue;

      try {
        client.res.write(`event: intel\ndata: ${payload}\n\n`);
      } catch {
        this.clients.delete(id);
      }
    }
  }

  emitHealthUpdate(sourcesCount: number) {
    if (this.clients.size === 0) return;
    const payload = JSON.stringify({ sourcesCount, updatedAt: new Date().toISOString() });
    for (const [id, client] of this.clients.entries()) {
      try {
        client.res.write(`event: health\ndata: ${payload}\n\n`);
      } catch {
        this.clients.delete(id);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }

  close() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }
}
