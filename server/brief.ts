import crypto from 'node:crypto';
import type { EventStore } from './db';
import {
  createGeminiClient,
  formatGeminiError,
  generateContentWithRetry,
  isRateLimitError,
  resolveGeminiModel,
} from './gemini';
import type { DailyBriefRecord } from './types';

const BRIEF_COOLDOWN_CACHE_KEY = 'brief:rate_limit_cooldown';
const BRIEF_COOLDOWN_MS = 30 * 60 * 1000;

export class BriefGenerationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface GenerateBriefOptions {
  throwOnError?: boolean;
}

export async function generateDailyBrief(
  store: EventStore,
  options: GenerateBriefOptions = { throwOnError: true }
): Promise<DailyBriefRecord | null> {
  const highSeverity = store.queryEvents({
    windowHours: 24,
    minSeverity: 50,
    includeSensitive: false,
    limit: 60,
  });

  const dateKey = new Date().toISOString().slice(0, 10);

  if (highSeverity.length === 0) {
    const emptyRecord: DailyBriefRecord = {
      id: `brief-${dateKey}-${crypto.randomUUID().slice(0, 6)}`,
      date_key: dateKey,
      title: `Daily Intelligence Brief — ${dateKey}`,
      summary: `No high-severity events (severity >= 50) were recorded in the past 24 hours as of ${dateKey}.`,
      model: 'none',
      event_count: 0,
      created_at: new Date().toISOString(),
    };
    store.saveBrief(emptyRecord);
    return emptyRecord;
  }

  if (!options.throwOnError) {
    const cooldown = store.getCache<{ until: string }>(BRIEF_COOLDOWN_CACHE_KEY);
    if (cooldown) {
      return null;
    }
  }

  const ai = createGeminiClient();
  if (!ai) {
    const msg = 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.';
    if (options.throwOnError) {
      throw new BriefGenerationError(msg, 503);
    }
    console.info(`[brief] Skipping scheduled Gemini brief: ${msg}`);
    return null;
  }

  const primaryModel = resolveGeminiModel();
  const digestInput = highSeverity.slice(0, 20).map((e) => ({
    domain: e.domain,
    severity: e.severity,
    title: e.title.slice(0, 120),
    summary: e.summary.slice(0, 140),
    source: e.source,
  }));

  try {
    const { text: summary, model: usedModel } = await generateContentWithRetry(ai, {
      primaryModel,
      contents: `Summarize these normalized high-severity events from the past 24 hours (${dateKey}) for Milz Sentry v2:\n\n${JSON.stringify(digestInput)}`,
      systemInstruction:
        'You are an intelligence duty officer writing a concise, structured 24-hour briefing in Markdown (~220-350 words). Group key developments by domain, highlight cross-domain risks (hazards affecting infrastructure or markets, cyber KEVs, conflict hotspots), rely strictly on the supplied event JSON, and avoid speculation.',
    });

    if (!summary) {
      throw new BriefGenerationError('Gemini returned an empty daily brief response.', 502);
    }

    const record: DailyBriefRecord = {
      id: `brief-${dateKey}-${crypto.randomUUID().slice(0, 6)}`,
      date_key: dateKey,
      title: `Daily Intelligence Brief — ${dateKey}`,
      summary,
      model: usedModel,
      event_count: highSeverity.length,
      created_at: new Date().toISOString(),
    };

    store.saveBrief(record);
    return record;
  } catch (err: any) {
    if (err instanceof BriefGenerationError) {
      if (options.throwOnError) throw err;
      console.info('[brief] Scheduled brief skipped:', err.message);
      return null;
    }
    if (isRateLimitError(err)) {
      store.setCache(BRIEF_COOLDOWN_CACHE_KEY, { until: new Date(Date.now() + BRIEF_COOLDOWN_MS).toISOString() }, BRIEF_COOLDOWN_MS);
    }
    const formatted = formatGeminiError(err);
    if (options.throwOnError) {
      throw new BriefGenerationError(formatted.message, formatted.status);
    }
    console.info(`[brief] Scheduled brief deferred (${formatted.status}): ${formatted.message}`);
    return null;
  }
}

export function scheduleDailyBriefJob(store: EventStore): NodeJS.Timeout {
  const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
  // Generate an initial brief shortly after boot if none exists for today and no active quota cooldown
  const startupTimer = setTimeout(() => {
    const latest = store.getLatestBrief();
    const today = new Date().toISOString().slice(0, 10);
    if (!latest || latest.date_key !== today) {
      generateDailyBrief(store, { throwOnError: false }).catch(() => {});
    }
  }, 15000);
  if (startupTimer.unref) startupTimer.unref();

  const interval = setInterval(() => {
    generateDailyBrief(store, { throwOnError: false }).catch(() => {});
  }, TWENTY_FOUR_HOURS);
  if (interval.unref) interval.unref();
  return interval;
}
