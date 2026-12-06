import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AlertLogRecord,
  DailyBriefRecord,
  EventDomain,
  EventSensitivity,
  EventUpdateRecord,
  SourceHealthRecord,
  SourceStatus,
  UnifiedEvent,
  WatchlistRule,
} from './types';

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function encodeGeohash(lat: number, lng: number, precision = 6): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;

  while (geohash.length < precision) {
    if (evenBit) {
      const mid = (lngMin + lngMax) / 2;
      if (lng >= mid) {
        idx = idx * 2 + 1;
        lngMin = mid;
      } else {
        idx = idx * 2;
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (lat >= mid) {
        idx = idx * 2 + 1;
        latMin = mid;
      } else {
        idx = idx * 2;
        latMax = mid;
      }
    }
    evenBit = !evenBit;
    if (++bit === 5) {
      geohash += BASE32.charAt(idx);
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolved = dbPath || process.env.SQLITE_PATH || path.join(process.cwd(), '.data', 'milz-sentry.db');
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  let db = new DatabaseSync(resolved);
  if (resolved !== ':memory:') {
    try {
      const check = db.prepare('PRAGMA quick_check(1)').get() as { quick_check?: string } | undefined;
      if (check?.quick_check !== 'ok') {
        throw new Error(`SQLite quick_check failed: ${check?.quick_check}`);
      }
    } catch (err: any) {
      console.warn('[db] Detected corrupt local SQLite store, rebuilding cleanly:', err?.message);
      try { db.close(); } catch {}
      for (const suffix of ['', '-wal', '-shm']) {
        try { fs.unlinkSync(`${resolved}${suffix}`); } catch {}
      }
      db = new DatabaseSync(resolved);
    }
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = FULL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Unified events table + migrations
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      domain TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      lat REAL,
      lng REAL,
      geom TEXT,
      geohash TEXT,
      severity INTEGER NOT NULL DEFAULT 0,
      sensitivity TEXT NOT NULL DEFAULT 'normal',
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      url TEXT NOT NULL,
      raw TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE
    );

    CREATE INDEX IF NOT EXISTS idx_events_geom ON events (geohash, lat, lng);
    CREATE INDEX IF NOT EXISTS idx_events_domain ON events (domain, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_events_updated_at ON events (updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_events_severity ON events (severity DESC, updated_at DESC);

    CREATE TABLE IF NOT EXISTS event_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      severity INTEGER NOT NULL,
      summary TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_event_updates_event_id ON event_updates (event_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS source_health (
      source TEXT PRIMARY KEY,
      domain TEXT NOT NULL,
      phase INTEGER NOT NULL DEFAULT 1,
      schedule_ms INTEGER NOT NULL DEFAULT 300000,
      last_attempt_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      latency_ms INTEGER,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      items_ingested INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'idle'
    );

    CREATE TABLE IF NOT EXISTS watchlists (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      name TEXT NOT NULL,
      domains TEXT NOT NULL DEFAULT '[]',
      keywords TEXT NOT NULL DEFAULT '[]',
      tickers TEXT NOT NULL DEFAULT '[]',
      bbox TEXT,
      min_severity INTEGER NOT NULL DEFAULT 60,
      telegram_chat_id TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      watchlist_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      event_title TEXT NOT NULL,
      domain TEXT NOT NULL,
      severity INTEGER NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alerts_owner ON alerts (owner_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_alerts_dedupe ON alerts (watchlist_id, event_id, channel);

    CREATE TABLE IF NOT EXISTS briefs (
      id TEXT PRIMARY KEY,
      date_key TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      model TEXT NOT NULL,
      event_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_briefs_created ON briefs (created_at DESC);

    CREATE TABLE IF NOT EXISTS invites (
      email TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'analyst',
      active INTEGER NOT NULL DEFAULT 1,
      invited_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kv_cache (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
  `);

  // Seed admin & INVITED_EMAILS allowlist on startup
  const adminEmail = (process.env.ADMIN_EMAIL || 'mmzzdevs@gmail.com').trim().toLowerCase();
  const now = new Date().toISOString();
  const upsertInvite = db.prepare(`
    INSERT INTO invites (email, role, active, invited_by, created_at, updated_at)
    VALUES (?, ?, 1, 'system', ?, ?)
    ON CONFLICT(email) DO UPDATE SET updated_at = excluded.updated_at
  `);
  if (adminEmail) {
    upsertInvite.run(adminEmail, 'admin', now, now);
  }
  const extraInvited = (process.env.INVITED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const email of extraInvited) {
    upsertInvite.run(email, email === adminEmail ? 'admin' : 'analyst', now, now);
  }

  return db;
}

export class EventStore {
  public readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    this.db = createDatabase(dbPath);
  }

  upsertEvent(input: Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>): {
    event: UnifiedEvent;
    action: 'inserted' | 'updated' | 'unchanged';
  } {
    const existing = this.db
      .prepare('SELECT id, severity, summary, started_at, updated_at FROM events WHERE dedupe_key = ?')
      .get(input.dedupe_key) as
      | { id: string; severity: number; summary: string; started_at: string; updated_at: string }
      | undefined;

    const hasCoords =
      typeof input.lat === 'number' &&
      typeof input.lng === 'number' &&
      Number.isFinite(input.lat) &&
      Number.isFinite(input.lng);

    const geom = hasCoords
      ? JSON.stringify({ type: 'Point', coordinates: [input.lng, input.lat] })
      : null;
    const geohash = hasCoords ? encodeGeohash(input.lat!, input.lng!, 6) : null;
    const rawJson = JSON.stringify(input.raw ?? {});

    if (!existing) {
      const id = crypto.createHash('sha1').update(input.dedupe_key).digest('hex').slice(0, 20);
      this.db
        .prepare(`
          INSERT INTO events (
            id, source, domain, type, title, summary, lat, lng, geom, geohash,
            severity, sensitivity, started_at, updated_at, url, raw, dedupe_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            summary = excluded.summary,
            lat = excluded.lat,
            lng = excluded.lng,
            geom = excluded.geom,
            geohash = excluded.geohash,
            severity = excluded.severity,
            sensitivity = excluded.sensitivity,
            updated_at = excluded.updated_at,
            url = excluded.url,
            raw = excluded.raw
        `)
        .run(
          id,
          input.source,
          input.domain,
          input.type,
          input.title,
          input.summary,
          input.lat,
          input.lng,
          geom,
          geohash,
          Math.max(0, Math.min(100, Math.round(input.severity))),
          input.sensitivity,
          input.started_at,
          input.updated_at,
          input.url,
          rawJson,
          input.dedupe_key
        );

      this.db
        .prepare(
          'INSERT INTO event_updates (event_id, dedupe_key, severity, summary, recorded_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(id, input.dedupe_key, input.severity, input.summary, input.updated_at);

      return {
        event: {
          ...input,
          id,
          geom,
          geohash,
        },
        action: 'inserted',
      };
    }

    const sevChanged = Math.round(input.severity) !== existing.severity;
    const summaryChanged = input.summary !== existing.summary;
    const timeChanged = input.updated_at !== existing.updated_at;

    if (!sevChanged && !summaryChanged && !timeChanged) {
      return {
        event: {
          ...input,
          id: existing.id,
          geom,
          geohash,
          started_at: existing.started_at,
        },
        action: 'unchanged',
      };
    }

    this.db
      .prepare(`
        UPDATE events
        SET title = ?, summary = ?, lat = ?, lng = ?, geom = ?, geohash = ?,
            severity = ?, sensitivity = ?, updated_at = ?, url = ?, raw = ?
        WHERE id = ?
      `)
      .run(
        input.title,
        input.summary,
        input.lat,
        input.lng,
        geom,
        geohash,
        Math.max(0, Math.min(100, Math.round(input.severity))),
        input.sensitivity,
        input.updated_at,
        input.url,
        rawJson,
        existing.id
      );

    if (sevChanged || summaryChanged) {
      this.db
        .prepare(
          'INSERT INTO event_updates (event_id, dedupe_key, severity, summary, recorded_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(existing.id, input.dedupe_key, Math.round(input.severity), input.summary, input.updated_at);
    }

    return {
      event: {
        ...input,
        id: existing.id,
        geom,
        geohash,
        started_at: existing.started_at,
      },
      action: 'updated',
    };
  }

  private rowToEvent(row: any): UnifiedEvent {
    let rawParsed: Record<string, unknown> = {};
    try {
      rawParsed = JSON.parse(row.raw || '{}');
    } catch {
      rawParsed = {};
    }
    return {
      id: row.id,
      source: row.source,
      domain: row.domain as EventDomain,
      type: row.type,
      title: row.title,
      summary: row.summary,
      lat: row.lat,
      lng: row.lng,
      geom: row.geom,
      geohash: row.geohash,
      severity: row.severity,
      sensitivity: (row.sensitivity || 'normal') as EventSensitivity,
      started_at: row.started_at,
      updated_at: row.updated_at,
      url: row.url,
      raw: rawParsed,
      dedupe_key: row.dedupe_key,
    };
  }

  queryEvents(opts: {
    domains?: EventDomain[];
    windowHours?: number;
    minSeverity?: number;
    includeSensitive?: boolean;
    limit?: number;
    q?: string;
    source?: string;
  } = {}): UnifiedEvent[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];

    if (opts.domains && opts.domains.length > 0) {
      clauses.push(`domain IN (${opts.domains.map(() => '?').join(',')})`);
      params.push(...opts.domains);
    }
    if (typeof opts.windowHours === 'number' && opts.windowHours > 0) {
      const cutoff = new Date(Date.now() - opts.windowHours * 3600 * 1000).toISOString();
      clauses.push('updated_at >= ?');
      params.push(cutoff);
    }
    if (typeof opts.minSeverity === 'number' && opts.minSeverity > 0) {
      clauses.push('severity >= ?');
      params.push(opts.minSeverity);
    }
    if (!opts.includeSensitive) {
      clauses.push("sensitivity = 'normal'");
    }
    if (opts.source) {
      clauses.push('source = ?');
      params.push(opts.source);
    }
    if (opts.q && opts.q.trim()) {
      const like = `%${opts.q.trim()}%`;
      clauses.push('(title LIKE ? OR summary LIKE ? OR type LIKE ?)');
      params.push(like, like, like);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(500, Math.max(1, opts.limit ?? 250));
    params.push(limit);

    const rows = this.db
      .prepare(`SELECT * FROM events ${whereSql} ORDER BY severity DESC, updated_at DESC LIMIT ?`)
      .all(...params);
    return rows.map((r) => this.rowToEvent(r));
  }

  getEventWithTimeline(id: string): {
    event: UnifiedEvent | null;
    updates: EventUpdateRecord[];
    related: UnifiedEvent[];
  } {
    const row = this.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    if (!row) return { event: null, updates: [], related: [] };
    const event = this.rowToEvent(row);

    const updates = this.db
      .prepare('SELECT * FROM event_updates WHERE event_id = ? ORDER BY recorded_at DESC LIMIT 20')
      .all(id) as unknown as EventUpdateRecord[];

    const relatedRows = this.db
      .prepare(
        'SELECT * FROM events WHERE domain = ? AND id != ? ORDER BY severity DESC, updated_at DESC LIMIT 6'
      )
      .all(event.domain, id);
    const related = relatedRows.map((r) => this.rowToEvent(r));

    return { event, updates, related };
  }

  registerSource(source: string, domain: EventDomain, phase: number, scheduleMs: number) {
    this.db
      .prepare(`
        INSERT INTO source_health (source, domain, phase, schedule_ms, status)
        VALUES (?, ?, ?, ?, 'idle')
        ON CONFLICT(source) DO UPDATE SET
          domain = excluded.domain,
          phase = excluded.phase,
          schedule_ms = excluded.schedule_ms
      `)
      .run(source, domain, phase, scheduleMs);
  }

  pruneUnregisteredSources(activeSources: string[]) {
    if (activeSources.length === 0) return;
    const placeholders = activeSources.map(() => '?').join(', ');
    this.db
      .prepare(`DELETE FROM source_health WHERE source NOT IN (${placeholders})`)
      .run(...activeSources);
  }

  recordSourceSuccess(source: string, latencyMs: number, itemsIngested: number) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        UPDATE source_health
        SET last_attempt_at = ?, last_success_at = ?, last_error = NULL,
            latency_ms = ?, consecutive_failures = 0, items_ingested = ?, status = 'ok'
        WHERE source = ?
      `)
      .run(now, now, Math.round(latencyMs), itemsIngested, source);
  }

  recordSourceFailure(source: string, latencyMs: number, errorMessage: string) {
    const now = new Date().toISOString();
    const row = this.db
      .prepare('SELECT consecutive_failures, last_success_at FROM source_health WHERE source = ?')
      .get(source) as { consecutive_failures: number; last_success_at: string | null } | undefined;

    const failures = (row?.consecutive_failures ?? 0) + 1;
    const status: SourceStatus = row?.last_success_at && failures < 3 ? 'degraded' : 'error';

    this.db
      .prepare(`
        UPDATE source_health
        SET last_attempt_at = ?, last_error = ?, latency_ms = ?,
            consecutive_failures = ?, status = ?
        WHERE source = ?
      `)
      .run(now, errorMessage.slice(0, 500), Math.round(latencyMs), failures, status, source);
  }

  getSourceHealth(): SourceHealthRecord[] {
    return this.db
      .prepare('SELECT * FROM source_health ORDER BY phase ASC, domain ASC, source ASC')
      .all() as unknown as SourceHealthRecord[];
  }

  // Cache helpers (respect API terms & rate limits)
  getCache<T>(key: string): T | null {
    const row = this.db
      .prepare('SELECT payload, expires_at FROM kv_cache WHERE cache_key = ?')
      .get(key) as { payload: string; expires_at: number } | undefined;
    if (!row || row.expires_at < Date.now()) return null;
    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  }

  setCache<T>(key: string, payload: T, ttlMs: number) {
    this.db
      .prepare(`
        INSERT INTO kv_cache (cache_key, payload, expires_at)
        VALUES (?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at
      `)
      .run(key, JSON.stringify(payload), Date.now() + ttlMs);
  }

  // Invite allowlist
  isEmailInvited(email: string): { invited: boolean; role: 'admin' | 'analyst' | null } {
    const normalized = email.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT role, active FROM invites WHERE email = ?')
      .get(normalized) as { role: 'admin' | 'analyst'; active: number } | undefined;
    if (!row || row.active !== 1) return { invited: false, role: null };
    return { invited: true, role: row.role };
  }

  listInvites() {
    return this.db.prepare('SELECT * FROM invites ORDER BY created_at DESC').all();
  }

  upsertInvite(email: string, role: 'admin' | 'analyst', active: boolean, invitedBy: string) {
    const now = new Date().toISOString();
    const normalized = email.trim().toLowerCase();
    this.db
      .prepare(`
        INSERT INTO invites (email, role, active, invited_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET
          role = excluded.role,
          active = excluded.active,
          updated_at = excluded.updated_at
      `)
      .run(normalized, role, active ? 1 : 0, invitedBy, now, now);
  }

  deleteInvite(email: string) {
    this.db.prepare('DELETE FROM invites WHERE email = ?').run(email.trim().toLowerCase());
  }

  // Watchlists & Alerts
  listWatchlists(ownerId?: string): WatchlistRule[] {
    const rows = ownerId
      ? this.db.prepare('SELECT * FROM watchlists WHERE owner_id = ? ORDER BY updated_at DESC').all(ownerId)
      : this.db.prepare('SELECT * FROM watchlists WHERE enabled = 1 ORDER BY updated_at DESC').all();
    return rows.map((r: any) => ({
      id: r.id,
      owner_id: r.owner_id,
      owner_email: r.owner_email,
      name: r.name,
      domains: JSON.parse(r.domains || '[]'),
      keywords: JSON.parse(r.keywords || '[]'),
      tickers: JSON.parse(r.tickers || '[]'),
      bbox: r.bbox ? JSON.parse(r.bbox) : null,
      min_severity: r.min_severity,
      telegram_chat_id: r.telegram_chat_id,
      enabled: r.enabled === 1,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  }

  upsertWatchlist(rule: WatchlistRule) {
    this.db
      .prepare(`
        INSERT INTO watchlists (
          id, owner_id, owner_email, name, domains, keywords, tickers, bbox,
          min_severity, telegram_chat_id, enabled, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          domains = excluded.domains,
          keywords = excluded.keywords,
          tickers = excluded.tickers,
          bbox = excluded.bbox,
          min_severity = excluded.min_severity,
          telegram_chat_id = excluded.telegram_chat_id,
          enabled = excluded.enabled,
          updated_at = excluded.updated_at
      `)
      .run(
        rule.id,
        rule.owner_id,
        rule.owner_email,
        rule.name,
        JSON.stringify(rule.domains || []),
        JSON.stringify(rule.keywords || []),
        JSON.stringify(rule.tickers || []),
        rule.bbox ? JSON.stringify(rule.bbox) : null,
        rule.min_severity,
        rule.telegram_chat_id,
        rule.enabled ? 1 : 0,
        rule.created_at,
        rule.updated_at
      );
  }

  deleteWatchlist(id: string, ownerId: string, isAdmin: boolean) {
    if (isAdmin) {
      this.db.prepare('DELETE FROM watchlists WHERE id = ?').run(id);
    } else {
      this.db.prepare('DELETE FROM watchlists WHERE id = ? AND owner_id = ?').run(id, ownerId);
    }
  }

  hasAlertBeenSent(watchlistId: string, eventId: string, channel: string): boolean {
    const row = this.db
      .prepare('SELECT id FROM alerts WHERE watchlist_id = ? AND event_id = ? AND channel = ?')
      .get(watchlistId, eventId, channel);
    return Boolean(row);
  }

  insertAlertLog(log: AlertLogRecord) {
    this.db
      .prepare(`
        INSERT OR IGNORE INTO alerts (
          id, watchlist_id, owner_id, event_id, event_title, domain, severity, channel, status, detail, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        log.id,
        log.watchlist_id,
        log.owner_id,
        log.event_id,
        log.event_title,
        log.domain,
        log.severity,
        log.channel,
        log.status,
        log.detail,
        log.created_at
      );
  }

  listAlerts(ownerId: string, isAdmin: boolean): AlertLogRecord[] {
    const rows = isAdmin
      ? this.db.prepare('SELECT * FROM alerts ORDER BY created_at DESC LIMIT 100').all()
      : this.db.prepare('SELECT * FROM alerts WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100').all(ownerId);
    return rows as unknown as AlertLogRecord[];
  }

  saveBrief(brief: DailyBriefRecord) {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO briefs (id, date_key, title, summary, model, event_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(brief.id, brief.date_key, brief.title, brief.summary, brief.model, brief.event_count, brief.created_at);
  }

  getLatestBrief(): DailyBriefRecord | null {
    const row = this.db.prepare('SELECT * FROM briefs ORDER BY created_at DESC LIMIT 1').get();
    return (row as unknown as DailyBriefRecord) || null;
  }

  listBriefs(limit = 10): DailyBriefRecord[] {
    return this.db
      .prepare('SELECT * FROM briefs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as DailyBriefRecord[];
  }
}
