import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreMarketMove } from '../severity';
import { fetchWithTimeout } from './runner';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

function parseFredCsvLatest(csv: string): { value: number; prev: number; date: string } | null {
  const lines = csv.trim().split('\n').filter((l) => l && !l.startsWith('DATE') && !l.startsWith('observation_date'));
  const valid = lines
    .map((l) => l.split(','))
    .filter((p) => p.length >= 2 && p[1] !== '.' && Number.isFinite(Number(p[1])))
    .map((p) => ({ date: p[0].trim(), val: Number(p[1]) }));
  if (valid.length === 0) return null;
  const last = valid[valid.length - 1];
  const prev = valid.length >= 2 ? valid[valid.length - 2] : last;
  return { value: last.val, prev: prev.val, date: last.date };
}

async function fetchFredSeries(seriesId: string): Promise<{ value: number; prev: number; date: string } | null> {
  const apiKey = process.env.FRED_API_KEY || '';
  if (apiKey) {
    try {
      const res = await fetchWithTimeout(
        `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=5`
      );
      const data = await res.json();
      const obs = (data.observations || []).filter((o: any) => o.value !== '.' && Number.isFinite(Number(o.value)));
      if (obs.length > 0) {
        return {
          value: Number(obs[0].value),
          prev: Number(obs[1]?.value ?? obs[0].value),
          date: obs[0].date,
        };
      }
    } catch {
      // fall back to public fredgraph CSV
    }
  }
  const csvRes = await fetchWithTimeout(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`, {
    timeoutMs: 7000,
  });
  return parseFredCsvLatest(await csvRes.text());
}

// 1. CoinGecko Crypto Top Movers
export const coinGeckoWorker: WorkerModule<any[]> = {
  name: 'coingecko-crypto',
  domain: 'markets',
  phase: 4,
  schedule: '3m',
  scheduleMs: 3 * 60 * 1000,
  minIntervalMs: 90 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana,ripple,binancecoin,cardano,chainlink&order=market_cap_desc&per_page=10&page=1&price_change_percentage=24h'
    );
    return res.json();
  },
  normalize(raw: any[]): NewEvent[] {
    const coins = Array.isArray(raw) ? raw : [];
    const now = new Date().toISOString();
    return coins.map((c) => {
      const pct = Number(c.price_change_percentage_24h || 0);
      const price = Number(c.current_price || 0);
      return {
        source: 'coingecko-crypto',
        domain: 'markets',
        type: 'crypto',
        title: `${String(c.symbol || '').toUpperCase()} $${price.toLocaleString()} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
        summary: `${c.name} 24h change ${pct.toFixed(2)}% · Market Cap $${Number(c.market_cap || 0).toLocaleString()}`,
        lat: null,
        lng: null,
        severity: scoreMarketMove({ changePct: pct, volatility30dPct: 3.5 }),
        sensitivity: 'normal',
        started_at: now,
        updated_at: now,
        url: `https://www.coingecko.com/en/coins/${encodeURIComponent(String(c.id))}`,
        raw: { id: c.id, symbol: c.symbol, name: c.name, price, changePct24h: pct, marketCap: c.market_cap, volume24h: c.total_volume },
        dedupe_key: `coingecko:${c.id}`,
      };
    });
  },
};

// 2. Frankfurter FX & Currency Strength
export const frankfurterFxWorker: WorkerModule<{ latest: any; prev: any }> = {
  name: 'frankfurter-fx',
  domain: 'markets',
  phase: 4,
  schedule: '15m',
  scheduleMs: 15 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const latest = await fetchWithTimeout('https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,CHF,CAD,AUD,CNY').then((r) =>
      r.json()
    );
    const prevDate = new Date(Date.now() - 4 * 86400 * 1000).toISOString().slice(0, 10);
    const prev = await fetchWithTimeout(`https://api.frankfurter.app/${prevDate}?from=USD&to=EUR,GBP,JPY,CHF,CAD,AUD,CNY`)
      .then((r) => r.json())
      .catch(() => null);
    return { latest, prev };
  },
  normalize(raw: { latest: any; prev: any }): NewEvent[] {
    const rates = raw?.latest?.rates || {};
    const prevRates = raw?.prev?.rates || {};
    const date = raw?.latest?.date || new Date().toISOString().slice(0, 10);
    const now = new Date(`${date}T12:00:00Z`).toISOString();
    return Object.entries(rates).map(([ccy, rateVal]) => {
      const rate = Number(rateVal);
      const prevRate = Number(prevRates[ccy] ?? rate);
      const changePct = prevRate ? ((rate - prevRate) / prevRate) * 100 : 0;
      return {
        source: 'frankfurter-fx',
        domain: 'markets',
        type: 'forex',
        title: `USD/${ccy} ${rate.toFixed(4)} (${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%)`,
        summary: `ECB reference FX rate USD/${ccy} = ${rate.toFixed(4)} (${changePct.toFixed(2)}% vs prior period).`,
        lat: null,
        lng: null,
        severity: scoreMarketMove({ changePct, volatility30dPct: 0.7 }),
        sensitivity: 'normal',
        started_at: now,
        updated_at: now,
        url: 'https://www.frankfurter.app/',
        raw: { pair: `USD/${ccy}`, currency: ccy, rate, prevRate, changePct, date },
        dedupe_key: `fx:USD:${ccy}`,
      };
    });
  },
};

// 3. FRED Macro Yields, VIX, DXY & 10Y-2Y Recession Spread
export const fredMacroWorker: WorkerModule<Record<string, { value: number; prev: number; date: string } | null>> = {
  name: 'fred-macro',
  domain: 'markets',
  phase: 4,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const ids = ['VIXCLS', 'DGS10', 'DGS2', 'DGS5', 'DGS30', 'DGS3MO', 'T10Y2Y', 'DTWEXBGS'];
    const entries = await Promise.all(ids.map(async (id) => [id, await fetchFredSeries(id).catch(() => null)] as const));
    const result = Object.fromEntries(entries);
    if (Object.values(result).every((v) => v === null)) {
      throw new Error('All FRED macro series queries failed');
    }
    return result;
  },
  normalize(raw: Record<string, { value: number; prev: number; date: string } | null>): NewEvent[] {
    const out: NewEvent[] = [];
    const labels: Record<string, string> = {
      VIXCLS: 'CBOE Volatility Index (VIX)',
      DGS10: 'US 10-Year Treasury Yield',
      DGS2: 'US 2-Year Treasury Yield',
      DGS5: 'US 5-Year Treasury Yield',
      DGS30: 'US 30-Year Treasury Yield',
      DGS3MO: 'US 3-Month Treasury Yield',
      T10Y2Y: 'US 10Y-2Y Yield Spread (Recession Indicator)',
      DTWEXBGS: 'Trade Weighted US Dollar Index (DXY Proxy)',
    };

    for (const [id, data] of Object.entries(raw || {})) {
      if (!data) continue;
      const changePct = data.prev ? ((data.value - data.prev) / Math.abs(data.prev)) * 100 : 0;
      const severity = scoreMarketMove({
        changePct,
        volatility30dPct: 2.0,
        vix: id === 'VIXCLS' ? data.value : undefined,
        yieldSpread10y2y: id === 'T10Y2Y' ? data.value : undefined,
      });
      const iso = new Date(`${data.date}T16:00:00Z`).toISOString();
      out.push({
        source: 'fred-macro',
        domain: 'markets',
        type: id === 'T10Y2Y' ? 'recession_indicator' : 'macro_rate',
        title: `${labels[id] || id}: ${data.value.toFixed(2)}`,
        summary: `FRED ${id} latest observation (${data.date}): ${data.value.toFixed(2)} (prior: ${data.prev.toFixed(2)})`,
        lat: 38.8921,
        lng: -77.0462,
        severity,
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: `https://fred.stlouisfed.org/series/${id}`,
        raw: { seriesId: id, label: labels[id] || id, ...data, changePct },
        dedupe_key: `fred:${id}`,
      });
    }
    return out;
  },
};

// 4. Finnhub / Twelve Data Equities (requires FINNHUB_API_KEY or TWELVE_DATA_API_KEY)
export const equitiesWorker: WorkerModule<any[]> = {
  name: 'finnhub-equities',
  domain: 'markets',
  phase: 4,
  schedule: '5m',
  scheduleMs: 5 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  requiresKey: 'FINNHUB_API_KEY',
  async fetch() {
    const finnhubKey = (process.env.FINNHUB_API_KEY || '').trim();
    const twelveKey = (process.env.TWELVE_DATA_API_KEY || '').trim();
    const tickers = ['SPY', 'QQQ', 'ITA', 'XLE', 'GLD', 'USO'];

    if (finnhubKey) {
      const settled = await Promise.allSettled(
        tickers.map(async (sym) => {
          const r = await fetchWithTimeout(
            `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}`,
            { headers: { 'X-Finnhub-Token': finnhubKey, Accept: 'application/json' }, timeoutMs: 10000 }
          );
          const q = await r.json();
          return { symbol: sym, price: q.c, changePct: q.dp, high: q.h, low: q.l, prevClose: q.pc, provider: 'finnhub' };
        })
      );
      const valid = settled
        .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
        .map((r) => r.value)
        .filter((x) => Number.isFinite(x.price) && x.price > 0);
      if (valid.length > 0) {
        return valid;
      }
      if (!twelveKey) {
        const firstErr = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        throw firstErr?.reason || new Error('Finnhub returned no valid quotes');
      }
    }

    if (twelveKey) {
      const r = await fetchWithTimeout(
        `https://api.twelvedata.com/quote?symbol=${tickers.join(',')}&apikey=${encodeURIComponent(twelveKey)}`,
        { timeoutMs: 10000 }
      );
      const data = await r.json();
      return tickers
        .map((sym) => data[sym])
        .filter((q: any) => q && Number.isFinite(Number(q.close)))
        .map((q: any) => ({
          symbol: q.symbol,
          price: Number(q.close),
          changePct: Number(q.percent_change || 0),
          high: Number(q.high || q.close),
          low: Number(q.low || q.close),
          prevClose: Number(q.previous_close || q.close),
          provider: 'twelvedata',
        }));
    }

    throw new Error('FINNHUB_API_KEY or TWELVE_DATA_API_KEY not configured');
  },
  normalize(raw: any[]): NewEvent[] {
    const now = new Date().toISOString();
    return (Array.isArray(raw) ? raw : []).map((q) => ({
      source: 'finnhub-equities',
      domain: 'markets',
      type: 'equity',
      title: `${q.symbol} $${Number(q.price).toFixed(2)} (${q.changePct >= 0 ? '+' : ''}${Number(q.changePct || 0).toFixed(2)}%)`,
      summary: `${q.provider} live quote · High $${Number(q.high || 0).toFixed(2)} · Low $${Number(q.low || 0).toFixed(2)}`,
      lat: 40.7069,
      lng: -74.0113,
      severity: scoreMarketMove({ changePct: Number(q.changePct || 0), volatility30dPct: 1.4 }),
      sensitivity: 'normal',
      started_at: now,
      updated_at: now,
      url: `https://finance.yahoo.com/quote/${encodeURIComponent(String(q.symbol))}`,
      raw: q,
      dedupe_key: `equity:${q.symbol}`,
    }));
  },
};

export const phase4Workers: WorkerModule<any>[] = [
  coinGeckoWorker,
  frankfurterFxWorker,
  fredMacroWorker,
  equitiesWorker,
];
