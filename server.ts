import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

import { EventStore } from './server/db';
import { SseBroker } from './server/sse';
import { createAuthMiddleware } from './server/auth';
import { WorkerRunner, fetchWithTimeout } from './server/workers/runner';
import { evaluateEventWatchlists } from './server/alerts';
import { generateDailyBrief, scheduleDailyBriefJob } from './server/brief';
import { createGeminiClient, formatGeminiError, generateContentWithRetry } from './server/gemini';
import { runFootprintBreachCheck, runInfrastructureLookup } from './server/lookup';
import { phase1Workers } from './server/workers/phase1';
import { phase2Workers } from './server/workers/phase2';
import { phase3Workers } from './server/workers/phase3';
import { phase4Workers } from './server/workers/phase4';
import { phase5Workers } from './server/workers/phase5';
import { phase6Workers } from './server/workers/phase6';
import { phase7Workers } from './server/workers/phase7';
import type { EventDomain, KpiSnapshot } from './server/types';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  app.use(express.json({ limit: '512kb' }));

  const store = new EventStore();
  const sse = new SseBroker();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);

  const runner = new WorkerRunner(store, sse, {
    onNewHighSeverityEvent: (event) => evaluateEventWatchlists(store, event),
  });

  const allWorkers = [
    ...phase1Workers,
    ...phase2Workers,
    ...phase3Workers,
    ...phase4Workers,
    ...phase5Workers,
    ...phase6Workers,
    ...phase7Workers,
  ];
  for (const w of allWorkers) {
    runner.register(w);
  }
  store.pruneUnregisteredSources(allWorkers.map((w) => w.name));

  if (process.env.RUN_EMBEDDED_WORKERS !== 'false') {
    runner.startAll(350);
    scheduleDailyBriefJob(store);
  }

  const ai = createGeminiClient();

  // ---------------------------------------------------------------------------
  // Public Health & Auth Session Endpoint
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      sseClients: sse.getClientCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({
      user: req.user,
      teamDomain: process.env.TEAM_DOMAIN || null,
    });
  });

  // ---------------------------------------------------------------------------
  // Unified Events & Live SSE Stream
  // ---------------------------------------------------------------------------
  app.get('/api/events', requireAuth, (req, res) => {
    const domainsParam = typeof req.query.domains === 'string' ? req.query.domains : '';
    const domains = domainsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as EventDomain[];

    const windowHours = Number(req.query.windowHours || 24);
    const minSeverity = Number(req.query.minSeverity || 0);
    const includeSensitive = req.query.includeSensitive === 'true';
    const limit = Number(req.query.limit || 250);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const source = typeof req.query.source === 'string' ? req.query.source : undefined;

    const events = store.queryEvents({
      domains: domains.length > 0 ? domains : undefined,
      windowHours: Number.isFinite(windowHours) ? windowHours : 24,
      minSeverity: Number.isFinite(minSeverity) ? minSeverity : 0,
      includeSensitive,
      limit: Number.isFinite(limit) ? limit : 250,
      q,
      source,
    });

    res.json({ events, count: events.length });
  });

  app.get('/api/events/:id', requireAuth, (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
      return res.status(400).json({ error: 'Invalid event ID' });
    }
    const detail = store.getEventWithTimeline(id);
    if (!detail.event) {
      return res.status(404).json({ error: 'Event not found' });
    }
    if (detail.event.sensitivity === 'sensitive' && req.query.includeSensitive !== 'true') {
      return res.json({
        ...detail,
        event: { ...detail.event, summary: '[Sensitive content — unlock Sensitive layer to view details]' },
      });
    }
    res.json(detail);
  });

  app.get(['/api/stream', '/stream'], requireAuth, (req, res) => {
    sse.subscribe(req, res);
  });

  // ---------------------------------------------------------------------------
  // Top Strip KPIs & Markets Overview
  // ---------------------------------------------------------------------------
  app.get('/api/kpis', requireAuth, (_req, res) => {
    const marketEvents = store.queryEvents({ domains: ['markets'], windowHours: 168, limit: 80 });
    const findFred = (id: string) => marketEvents.find((e) => e.dedupe_key === `fred:${id}`);
    const findCrypto = (id: string) => marketEvents.find((e) => e.dedupe_key === `coingecko:${id}`);

    const vixEv = findFred('VIXCLS');
    const us10yEv = findFred('DGS10');
    const dxyEv = findFred('DTWEXBGS');
    const btcEv = findCrypto('bitcoin');

    const hazards24h = store.queryEvents({ domains: ['hazards'], windowHours: 24, limit: 300 });
    const m5Quakes24h = hazards24h.filter(
      (e) => e.type === 'earthquake' && Number((e.raw as any)?.mag ?? 0) >= 5.0
    ).length;

    const activeConflictEvents = store.queryEvents({
      domains: ['conflict'],
      windowHours: 24,
      includeSensitive: true,
      limit: 300,
    }).length;

    const kpis: KpiSnapshot = {
      vix: {
        value: vixEv ? Number((vixEv.raw as any).value ?? null) : null,
        changePct: vixEv ? Number((vixEv.raw as any).changePct ?? null) : null,
        source: 'FRED VIXCLS',
      },
      us10y: {
        value: us10yEv ? Number((us10yEv.raw as any).value ?? null) : null,
        changePct: us10yEv ? Number((us10yEv.raw as any).changePct ?? null) : null,
        source: 'FRED DGS10',
      },
      dxy: {
        value: dxyEv ? Number((dxyEv.raw as any).value ?? null) : null,
        changePct: dxyEv ? Number((dxyEv.raw as any).changePct ?? null) : null,
        source: 'FRED DTWEXBGS',
      },
      btc: {
        value: btcEv ? Number((btcEv.raw as any).price ?? null) : null,
        changePct: btcEv ? Number((btcEv.raw as any).changePct24h ?? null) : null,
        source: 'CoinGecko',
      },
      m5Quakes24h,
      activeConflictEvents,
      updatedAt: new Date().toISOString(),
    };

    res.json(kpis);
  });

  app.get('/api/markets/overview', requireAuth, (_req, res) => {
    const events = store.queryEvents({ domains: ['markets'], windowHours: 168, limit: 120 });
    const yieldIds = [
      { id: 'DGS3MO', label: '3M' },
      { id: 'DGS2', label: '2Y' },
      { id: 'DGS5', label: '5Y' },
      { id: 'DGS10', label: '10Y' },
      { id: 'DGS30', label: '30Y' },
    ];

    const yieldCurve = yieldIds
      .map((y) => {
        const ev = events.find((e) => e.dedupe_key === `fred:${y.id}`);
        return ev ? { maturity: y.label, yield: Number((ev.raw as any).value), date: (ev.raw as any).date } : null;
      })
      .filter(Boolean);

    const spreadEv = events.find((e) => e.dedupe_key === 'fred:T10Y2Y');
    const vixEv = events.find((e) => e.dedupe_key === 'fred:VIXCLS');

    const fxMatrix = events
      .filter((e) => e.source === 'frankfurter-fx')
      .map((e) => e.raw);

    const cryptoMovers = events
      .filter((e) => e.source === 'coingecko-crypto')
      .map((e) => e.raw);

    const equities = events
      .filter((e) => e.source === 'finnhub-equities')
      .map((e) => e.raw);

    res.json({
      yieldCurve,
      recessionSpread10y2y: spreadEv ? spreadEv.raw : null,
      vix: vixEv ? vixEv.raw : null,
      fxMatrix,
      cryptoMovers,
      equities,
    });
  });

  // Viewport-cached flight query (Phase 2 rate-limit respect)
  app.get('/api/movement/viewport', requireAuth, async (req, res) => {
    const lamin = Number(req.query.lamin);
    const lomin = Number(req.query.lomin);
    const lamax = Number(req.query.lamax);
    const lomax = Number(req.query.lomax);
    if (![lamin, lomin, lamax, lomax].every(Number.isFinite)) {
      return res.status(400).json({ error: 'Numeric lamin, lomin, lamax, lomax required' });
    }
    const cacheKey = `opensky:${lamin.toFixed(1)}:${lomin.toFixed(1)}:${lamax.toFixed(1)}:${lomax.toFixed(1)}`;
    const cached = store.getCache<any>(cacheKey);
    if (cached) {
      return res.json({ ...cached, cached: true });
    }
    try {
      const url = `https://opensky-network.org/api/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`;
      const r = await fetchWithTimeout(url, { timeoutMs: 6000 });
      const raw = await r.json();
      const tracks = (Array.isArray(raw?.states) ? raw.states : [])
        .filter((s: any[]) => s[5] != null && s[6] != null && !s[8])
        .slice(0, 60)
        .map((s: any[]) => ({
          icao24: s[0],
          callsign: String(s[1] || 'UNKN').trim(),
          country: s[2],
          lng: s[5],
          lat: s[6],
          altMeters: s[7] || 0,
          velocityMs: s[9] || 0,
          heading: s[10] || 0,
        }));
      const payload = { provider: 'opensky-viewport', tracks, updatedAt: new Date().toISOString() };
      store.setCache(cacheKey, payload, 45 * 1000);
      res.json(payload);
    } catch (err: any) {
      res.status(503).json({ error: err?.message || 'Viewport flight feed unavailable', tracks: [] });
    }
  });

  app.get('/api/radar/latest', requireAuth, (_req, res) => {
    const rv = store.queryEvents({ source: 'rainviewer-radar', windowHours: 24, limit: 1 })[0];
    res.json({
      tileTemplate: (rv?.raw as any)?.tileTemplate || null,
      updatedAt: rv?.updated_at || null,
    });
  });

  // ---------------------------------------------------------------------------
  // Daily Briefs
  // ---------------------------------------------------------------------------
  app.get('/api/briefs/latest', requireAuth, (_req, res) => {
    const cooldown = store.getCache<{ until: string }>('brief:rate_limit_cooldown');
    res.json({
      brief: store.getLatestBrief(),
      history: store.listBriefs(7),
      cooldownUntil: cooldown?.until || null,
    });
  });

  app.post('/api/briefs/generate', requireAuth, async (_req, res) => {
    try {
      const brief = await generateDailyBrief(store, { throwOnError: true });
      res.json({ brief });
    } catch (err: any) {
      const status = Number(err?.statusCode || 500);
      res.status(status).json({ error: err?.message || 'Failed to generate daily brief' });
    }
  });

  // ---------------------------------------------------------------------------
  // Watchlists & Alerts
  // ---------------------------------------------------------------------------
  app.get('/api/watchlists', requireAuth, (req, res) => {
    const ownerId = req.user!.role === 'admin' ? undefined : req.user!.uid;
    res.json({ watchlists: store.listWatchlists(ownerId) });
  });

  app.post('/api/watchlists', requireAuth, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name || name.length > 80) {
      return res.status(400).json({ error: 'Watchlist name (1-80 chars) is required' });
    }
    const now = new Date().toISOString();
    const rule = {
      id: typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(body.id) ? body.id : crypto.randomUUID(),
      owner_id: req.user!.uid,
      owner_email: req.user!.email,
      name,
      domains: Array.isArray(body.domains) ? body.domains.slice(0, 10).map(String) as EventDomain[] : [],
      keywords: Array.isArray(body.keywords) ? body.keywords.slice(0, 20).map(String) : [],
      tickers: Array.isArray(body.tickers) ? body.tickers.slice(0, 20).map(String) : [],
      bbox:
        Array.isArray(body.bbox) && body.bbox.length === 4 && body.bbox.every((n: any) => Number.isFinite(Number(n)))
          ? (body.bbox.map(Number) as [number, number, number, number])
          : null,
      min_severity: Math.max(0, Math.min(100, Number(body.minSeverity ?? 60))),
      telegram_chat_id: body.telegramChatId ? String(body.telegramChatId).slice(0, 64) : null,
      enabled: body.enabled !== false,
      created_at: now,
      updated_at: now,
    };
    store.upsertWatchlist(rule);
    res.json({ watchlist: rule });
  });

  app.delete('/api/watchlists/:id', requireAuth, (req, res) => {
    store.deleteWatchlist(String(req.params.id), req.user!.uid, req.user!.role === 'admin');
    res.json({ ok: true });
  });

  app.get('/api/alerts', requireAuth, (req, res) => {
    res.json({ alerts: store.listAlerts(req.user!.uid, req.user!.role === 'admin') });
  });

  // ---------------------------------------------------------------------------
  // Phase 7 Infrastructure-Only Lookup & Scoped Footprint Check
  // ---------------------------------------------------------------------------
  app.post('/api/lookup/infra', requireAuth, async (req, res) => {
    const { kind, target } = req.body || {};
    if (!['ip', 'domain', 'url', 'phone_validate'].includes(kind)) {
      return res.status(400).json({ error: 'Allowed lookup kinds: ip, domain, url, phone_validate' });
    }
    try {
      const result = await runInfrastructureLookup(kind, String(target || ''));
      if (!result.ok) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Upstream lookup failed' });
    }
  });

  app.post('/api/lookup/footprint', requireAuth, async (req, res) => {
    try {
      const result = await runFootprintBreachCheck({
        requesterEmail: req.user!.email,
        queryTarget: String(req.body?.target || ''),
      });
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      res.json(result);
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Footprint check failed' });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin Source Health & Invite-Only Team Management
  // ---------------------------------------------------------------------------
  app.get('/api/admin/health', requireAuth, (_req, res) => {
    res.json({
      sources: store.getSourceHealth(),
      sseClients: sse.getClientCount(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.post('/api/admin/refresh/:source', requireAdmin, async (req, res) => {
    const source = String(req.params.source || '');
    const result = await runner.runWorker(source, true);
    res.json({ source, ...result });
  });

  app.get('/api/admin/invites', requireAdmin, (_req, res) => {
    res.json({ invites: store.listInvites() });
  });

  app.post('/api/admin/invites', requireAdmin, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = req.body?.role === 'admin' ? 'admin' : 'analyst';
    const active = req.body?.active !== false;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Valid email required' });
    }
    store.upsertInvite(email, role, active, req.user!.email);
    res.json({ ok: true, invites: store.listInvites() });
  });

  app.delete('/api/admin/invites/:email', requireAdmin, (req, res) => {
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    if (email === (process.env.ADMIN_EMAIL || 'mmzzdevs@gmail.com').toLowerCase()) {
      return res.status(400).json({ error: 'Cannot remove primary bootstrap admin' });
    }
    store.deleteInvite(email);
    res.json({ ok: true, invites: store.listInvites() });
  });

  // ---------------------------------------------------------------------------
  // Preserved Geocoding, Location Intel & Optional Tactical AI Chat
  // ---------------------------------------------------------------------------
  app.get('/api/geosearch', requireAuth, async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q || q.length < 2) return res.json({ results: [] });

    const coordMatch = q.match(/^([-+]?\d{1,2}(?:\.\d+)?)[,\s]+([-+]?\d{1,3}(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lon = parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return res.json({
          results: [{ name: `Target Coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)})`, type: 'Coordinates', country: 'GPS', lon, lat }],
        });
      }
    }

    const results: Array<{ name: string; type: string; country: string; lon: number; lat: number }> = [];
    try {
      const response = await fetchWithTimeout(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8`, {
        timeoutMs: 4000,
      });
      const data = await response.json();
      for (const f of data.features || []) {
        const p = f.properties || {};
        const parts: string[] = [];
        const streetLine = p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street || '';
        if (p.name && p.name !== p.street) parts.push(p.name);
        if (streetLine && !parts.includes(streetLine)) parts.push(streetLine);
        const city = p.city || p.town || p.village || p.locality;
        if (city && !parts.includes(city)) parts.push(city);
        if (p.state && !parts.includes(p.state)) parts.push(p.state);
        if (p.country && !parts.includes(p.country)) parts.push(p.country);
        if (f.geometry?.coordinates?.length >= 2) {
          results.push({
            name: parts.join(', ') || p.name || 'Location',
            type: p.type === 'house' ? 'Street Address' : p.type || 'Location',
            country: p.country || '',
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
          });
        }
      }
    } catch {
      // Fallback to Nominatim below
    }

    if (results.length < 3) {
      try {
        const nomRes = await fetchWithTimeout(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&addressdetails=1&limit=6`,
          { timeoutMs: 4000 }
        );
        const nomData = await nomRes.json();
        for (const item of Array.isArray(nomData) ? nomData : []) {
          const lon = parseFloat(item.lon);
          const lat = parseFloat(item.lat);
          if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
          if (!results.some((r) => Math.abs(r.lat - lat) < 0.001 && Math.abs(r.lon - lon) < 0.001)) {
            results.push({
              name: item.display_name || q,
              type: item.type || 'Address',
              country: item.address?.country || '',
              lon,
              lat,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    res.json({ results: results.slice(0, 8) });
  });

  app.get('/api/location-intel', requireAuth, async (req, res) => {
    const lat = parseFloat(String(req.query.lat || '0')) || 0;
    const lon = parseFloat(String(req.query.lon || '0')) || 0;
    const name = String(req.query.name || 'Target Sector').trim();
    const country = String(req.query.country || '').trim();

    let weather: any = null;
    try {
      const r = await fetchWithTimeout(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m&timezone=auto`,
        { timeoutMs: 4000 }
      );
      const wData = await r.json();
      const cur = wData.current || {};
      weather = {
        temperature: cur.temperature_2m ?? 0,
        apparentTemperature: cur.apparent_temperature ?? 0,
        condition: `WMO Code ${cur.weather_code ?? 0}`,
        weatherCode: cur.weather_code ?? 0,
        humidity: cur.relative_humidity_2m ?? 0,
        windSpeed: cur.wind_speed_10m ?? 0,
        windDirection: cur.wind_direction_10m ?? 0,
        pressure: cur.surface_pressure ?? 1013,
        precipitation: cur.precipitation ?? 0,
        isDay: cur.is_day === 1,
      };
    } catch {
      weather = null;
    }

    let news: any[] = [];
    const newsKey = process.env.NEWS_API_KEY || '';
    if (newsKey) {
      try {
        const searchQ = country || name.split(',')[0];
        const nr = await fetchWithTimeout(
          `https://newsapi.org/v2/everything?q=${encodeURIComponent(searchQ)}&language=en&sortBy=publishedAt&pageSize=6&apiKey=${encodeURIComponent(newsKey)}`,
          { timeoutMs: 4000 }
        );
        const nd = await nr.json();
        news = (nd.articles || []).slice(0, 6).map((a: any, idx: number) => ({
          id: `loc-${idx}-${Date.now()}`,
          title: a.title,
          description: a.description || '',
          url: a.url,
          publishedAt: a.publishedAt,
          source: { name: a.source?.name || 'NewsAPI' },
        }));
      } catch {
        news = [];
      }
    }

    // Also include nearby normalized events from unified store within ~2.5 deg
    const nearbyEvents = store
      .queryEvents({ windowHours: 168, limit: 250 })
      .filter((ev) => ev.lat !== null && ev.lng !== null && Math.hypot(ev.lat - lat, ev.lng - lon) <= 3.0)
      .slice(0, 12);

    res.json({ name, country, coordinates: [lon, lat], weather, news, nearbyEvents });
  });

  app.post('/api/chat', requireAuth, async (req, res) => {
    if (!ai) {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.' });
    }
    try {
      const { prompt, context } = req.body || {};
      const result = await generateContentWithRetry(ai, {
        contents: `Context: ${JSON.stringify(context || {})}\n\nQuery: ${prompt}`,
        systemInstruction:
          'You are an intelligence analyst assistant for Milz Sentry v2. Base answers strictly on supplied event context.',
      });
      res.json({ response: result.text, model: result.model });
    } catch (err: any) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ---------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Bundle (Production)
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Milz Sentry v2 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
