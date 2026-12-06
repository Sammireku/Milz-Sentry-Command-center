import { describe, it, expect } from 'vitest';
import {
  normalizeLookupTarget,
  isPrivateIpOrHost,
  runFootprintBreachCheck,
  sanitizeOsintCatPhoneResponse,
  sanitizeOsintCatBreachResponse,
} from './lookup';
import { eventMatchesWatchlist } from './alerts';
import { generateDailyBrief, BriefGenerationError } from './brief';
import { formatGeminiError, generateContentWithRetry } from './gemini';
import { EventStore } from './db';
import type { UnifiedEvent, WatchlistRule } from './types';

describe('Phase 7 Lookup Guardrails (Infrastructure Only & Scoped Footprint)', () => {
  it('blocks private/loopback IPs and hosts against SSRF', () => {
    expect(isPrivateIpOrHost('127.0.0.1')).toBe(true);
    expect(isPrivateIpOrHost('169.254.169.254')).toBe(true);
    expect(isPrivateIpOrHost('10.0.1.5')).toBe(true);
    expect(isPrivateIpOrHost('localhost')).toBe(true);
    expect(normalizeLookupTarget('ip', '127.0.0.1').valid).toBe(false);
    expect(normalizeLookupTarget('ip', '8.8.8.8').valid).toBe(true);
  });

  it('rejects person-identity lookup queries', () => {
    const res = normalizeLookupTarget('domain', 'home address lookup for John Doe');
    expect(res.valid).toBe(false);
  });

  it('restricts footprint email checks to own email or configured team domain', async () => {
    const denied = await runFootprintBreachCheck({
      requesterEmail: 'alice@example.org',
      queryTarget: 'stranger@otherdomain.com',
    });
    expect(denied.ok).toBe(false);
    expect(denied.status).toBe(403);
  });

  it('strips linked personal accounts from OsintCat phone validation and redacts passwords from breach summaries', () => {
    const phone = sanitizeOsintCatPhoneResponse({
      module: 'phone',
      found: true,
      risk: { score: 12, level: 'low' },
      summary: [
        { label: 'Valid number', value: 'Yes' },
        { label: 'Carrier', value: 'Telekom Deutschland' },
        { label: 'Line type', value: 'Mobile' },
        { label: 'Country', value: 'Germany' },
      ],
      sections: [{ title: 'Linked Accounts', items: [{ account: 'private-user-handle' }] }],
      raw: { ownerName: 'Should Never Surface' },
    });
    expect(phone.carrierName).toBe('Telekom Deutschland');
    expect((phone as any).sections).toBeUndefined();
    expect((phone as any).raw).toBeUndefined();

    const breaches = sanitizeOsintCatBreachResponse({
      timestamp: '2026-12-06',
      breach_data: [
        { email: 'alice@example.org', username: 'alice', password: 'secret-password-123', source_db: 'ACME_2022' },
      ],
    });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].Name).toBe('ACME_2022');
    expect(JSON.stringify(breaches)).not.toContain('secret-password-123');
  });
});

describe('Watchlist Alert Matcher', () => {
  const sampleEvent: UnifiedEvent = {
    id: 'ev1',
    source: 'usgs-earthquakes',
    domain: 'hazards',
    type: 'earthquake',
    title: 'M6.4 Earthquake off Honshu, Japan',
    summary: 'Shallow tectonic rupture near coastal infrastructure',
    lat: 38.2,
    lng: 141.5,
    geom: null,
    geohash: 'xne000',
    severity: 82,
    sensitivity: 'normal',
    started_at: '2026-12-06T08:00:00Z',
    updated_at: '2026-12-06T08:00:00Z',
    url: 'https://earthquake.usgs.gov',
    raw: {},
    dedupe_key: 'usgs:ev1',
  };

  it('matches domain, severity threshold, keywords, and polygon bbox', () => {
    const rule: WatchlistRule = {
      id: 'w1',
      owner_id: 'u1',
      owner_email: 'analyst@team.org',
      name: 'Japan Seismic',
      domains: ['hazards'],
      keywords: ['Japan'],
      tickers: [],
      bbox: [128, 30, 148, 46],
      min_severity: 70,
      telegram_chat_id: null,
      enabled: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };
    expect(eventMatchesWatchlist(sampleEvent, rule)).toBe(true);
    expect(eventMatchesWatchlist(sampleEvent, { ...rule, min_severity: 90 })).toBe(false);
    expect(eventMatchesWatchlist(sampleEvent, { ...rule, bbox: [-130, 30, -110, 45] })).toBe(false);
  });
});

describe('Gemini Daily Brief Generator', () => {
  it('saves clean empty-window brief when no elevated events exist', async () => {
    const store = new EventStore(':memory:');
    const brief = await generateDailyBrief(store, { throwOnError: true });
    expect(brief).not.toBeNull();
    expect(brief?.event_count).toBe(0);
    expect(brief?.model).toBe('none');
  });

  it('throws 503 when GEMINI_API_KEY is missing during explicit brief generation', async () => {
    const store = new EventStore(':memory:');
    const now = new Date().toISOString();
    store.upsertEvent({
      source: 'usgs-earthquakes',
      domain: 'hazards',
      type: 'earthquake',
      title: 'M6.8 Seismic Event',
      summary: 'Major tremor',
      lat: 35.1,
      lng: 139.2,
      severity: 85,
      sensitivity: 'normal',
      started_at: now,
      updated_at: now,
      url: 'https://earthquake.usgs.gov/earthquakes/eventpage/test',
      raw: {},
      dedupe_key: 'test:sev1',
    });

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      await expect(generateDailyBrief(store, { throwOnError: true })).rejects.toBeInstanceOf(
        BriefGenerationError
      );
      const bgResult = await generateDailyBrief(store, { throwOnError: false });
      expect(bgResult).toBeNull();
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('falls back to gemini-3.1-flash-lite when primary hits 429 and formats quota errors clearly', async () => {
    const fakeAi = {
      models: {
        generateContent: async ({ model }: { model: string }) => {
          if (model === 'gemini-4-hydrogen') {
            const err: any = new Error('RESOURCE_EXHAUSTED');
            err.status = 429;
            throw err;
          }
          return { text: 'Fallback brief summary' };
        },
      },
    } as any;

    const result = await generateContentWithRetry(fakeAi, { contents: 'test prompt' });
    expect(result.model).toBe('gemini-3.1-flash-lite');
    expect(result.text).toBe('Fallback brief summary');

    const formatted = formatGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' });
    expect(formatted.status).toBe(429);
    expect(formatted.message).toContain('Settings > Secrets');
  });
});
