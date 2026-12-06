export type EventDomain =
  | 'hazards'
  | 'weather'
  | 'movement'
  | 'conflict'
  | 'markets'
  | 'health'
  | 'cyber'
  | 'infrastructure';

export type EventSensitivity = 'normal' | 'sensitive';

export interface UnifiedEvent {
  id: string;
  source: string;
  domain: EventDomain;
  type: string;
  title: string;
  summary: string;
  lat: number | null;
  lng: number | null;
  geom: string | null; // GeoJSON Point or Polygon JSON string
  geohash: string | null;
  severity: number; // 0-100
  sensitivity: EventSensitivity;
  started_at: string; // ISO-8601
  updated_at: string; // ISO-8601
  url: string;
  raw: Record<string, unknown>;
  dedupe_key: string;
}

export interface EventUpdateRecord {
  id: number;
  event_id: string;
  dedupe_key: string;
  severity: number;
  summary: string;
  recorded_at: string;
}

export type SourceStatus = 'ok' | 'degraded' | 'error' | 'idle';

export interface SourceHealthRecord {
  source: string;
  domain: EventDomain;
  phase: number;
  schedule_ms: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  latency_ms: number | null;
  consecutive_failures: number;
  items_ingested: number;
  status: SourceStatus;
}

export interface WorkerModule<TRaw = unknown> {
  name: string;
  domain: EventDomain;
  phase: number;
  schedule: string; // Human-readable schedule (e.g. "2m", "5m")
  scheduleMs: number;
  minIntervalMs?: number;
  requiresKey?: string;
  fetch: () => Promise<TRaw>;
  normalize: (raw: TRaw) => Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>[];
}

export interface WatchlistRule {
  id: string;
  owner_id: string;
  owner_email: string;
  name: string;
  domains: EventDomain[];
  keywords: string[];
  tickers: string[];
  bbox: [number, number, number, number] | null; // [west, south, east, north]
  min_severity: number;
  telegram_chat_id: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AlertLogRecord {
  id: string;
  watchlist_id: string;
  owner_id: string;
  event_id: string;
  event_title: string;
  domain: EventDomain;
  severity: number;
  channel: 'telegram' | 'webhook' | 'in_app';
  status: 'sent' | 'failed' | 'skipped';
  detail: string | null;
  created_at: string;
}

export interface DailyBriefRecord {
  id: string;
  date_key: string;
  title: string;
  summary: string;
  model: string;
  event_count: number;
  created_at: string;
}

export interface KpiSnapshot {
  vix: { value: number | null; changePct: number | null; source: string };
  us10y: { value: number | null; changePct: number | null; source: string };
  dxy: { value: number | null; changePct: number | null; source: string };
  btc: { value: number | null; changePct: number | null; source: string };
  m5Quakes24h: number;
  activeConflictEvents: number;
  updatedAt: string;
}
