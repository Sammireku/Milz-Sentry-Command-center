export type EventDomain =
  | 'hazards'
  | 'weather'
  | 'movement'
  | 'conflict'
  | 'markets'
  | 'health'
  | 'cyber'
  | 'infrastructure';

export type DashboardTab =
  | 'overview'
  | 'markets'
  | 'conflict'
  | 'health'
  | 'cyber'
  | 'lookup'
  | 'admin';

export type TimeWindowHours = 1 | 6 | 24 | 168;

export interface UnifiedEvent {
  id: string;
  source: string;
  domain: EventDomain;
  type: string;
  title: string;
  summary: string;
  lat: number | null;
  lng: number | null;
  geom: string | null;
  geohash: string | null;
  severity: number;
  sensitivity: 'normal' | 'sensitive';
  started_at: string;
  updated_at: string;
  url: string;
  raw: Record<string, any>;
  dedupe_key: string;
}

export interface EventUpdateRecord {
  id: number;
  event_id: string;
  severity: number;
  summary: string;
  recorded_at: string;
}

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
  status: 'ok' | 'degraded' | 'error' | 'idle';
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

export interface DailyBriefRecord {
  id: string;
  date_key: string;
  title: string;
  summary: string;
  model: string;
  event_count: number;
  created_at: string;
}

export interface WatchlistRule {
  id: string;
  owner_id: string;
  owner_email: string;
  name: string;
  domains: EventDomain[];
  keywords: string[];
  tickers: string[];
  bbox: [number, number, number, number] | null;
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
  channel: string;
  status: string;
  detail: string | null;
  created_at: string;
}

export const DOMAIN_META: Record<
  EventDomain,
  { label: string; colorHex: string; colorRgb: [number, number, number]; short: string }
> = {
  hazards: { label: 'Hazards', colorHex: '#f97316', colorRgb: [249, 115, 22], short: 'HAZ' },
  weather: { label: 'Weather', colorHex: '#38bdf8', colorRgb: [56, 189, 248], short: 'WX' },
  movement: { label: 'Movement', colorHex: '#34d399', colorRgb: [52, 211, 153], short: 'MOV' },
  conflict: { label: 'Security & Conflict', colorHex: '#ef4444', colorRgb: [239, 68, 68], short: 'SEC' },
  markets: { label: 'Markets', colorHex: '#eab308', colorRgb: [234, 179, 8], short: 'MKT' },
  health: { label: 'Health', colorHex: '#a78bfa', colorRgb: [167, 139, 250], short: 'HLT' },
  cyber: { label: 'Cyber', colorHex: '#f43f5e', colorRgb: [244, 63, 94], short: 'CYB' },
  infrastructure: { label: 'Infrastructure & Cams', colorHex: '#94a3b8', colorRgb: [148, 163, 184], short: 'INF' },
};

export function safeHref(url?: string): string {
  if (!url) return '#';
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '#';
  } catch {
    return '#';
  }
}
