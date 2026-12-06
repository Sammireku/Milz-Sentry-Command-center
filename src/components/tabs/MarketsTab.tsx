import React, { useEffect, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface MarketsOverview {
  yieldCurve: Array<{ maturity: string; yield: number; date: string }>;
  recessionSpread10y2y: { value: number; prev: number; date: string } | null;
  vix: { value: number; prev: number; date: string } | null;
  fxMatrix: Array<{ pair: string; currency: string; rate: number; changePct: number; date: string }>;
  cryptoMovers: Array<{ id: string; symbol: string; name: string; price: number; changePct24h: number; marketCap: number }>;
  equities: Array<{ symbol: string; price: number; changePct: number; high: number; low: number; provider: string }>;
}

export const MarketsTab: React.FC = () => {
  const [data, setData] = useState<MarketsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<MarketsOverview>('/api/markets/overview');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load market telemetry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const spread = data?.recessionSpread10y2y?.value ?? null;
  const isInverted = spread !== null && spread < 0;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Global Markets & Macro Telemetry</h2>
          <p className="text-xs text-slate-400">FRED Treasury yields, Frankfurter FX strength, CoinGecko crypto, and equity benchmarks</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs text-slate-200"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {error && <div className="p-3 rounded bg-rose-950/50 border border-rose-800 text-xs text-rose-200">{error}</div>}

      {/* Row 1: Yield Curve + Recession Indicator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-200">US Treasury Yield Curve (FRED)</h3>
            <span className="text-xs font-mono-hud text-slate-400">
              {data?.yieldCurve?.[0]?.date || 'Latest close'}
            </span>
          </div>
          <div className="h-60 w-full">
            {data?.yieldCurve && data.yieldCurve.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.yieldCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="maturity" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} domain={['auto', 'auto']} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                    formatter={(val: any) => [`${Number(val).toFixed(2)}%`, 'Yield']}
                  />
                  <Area type="monotone" dataKey="yield" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.18} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                {loading ? 'Loading Treasury yields...' : 'Waiting for FRED macro ingestion'}
              </div>
            )}
          </div>
        </div>

        {/* Recession Indicator Panel */}
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-slate-200">Recession Indicator (10Y–2Y Spread)</h3>
            <p className="text-xs text-slate-400">FRED T10Y2Y Treasury constant maturity differential</p>
          </div>

          <div className="space-y-2">
            <div className="text-3xl font-semibold font-mono-hud tabular-nums text-slate-100">
              {spread !== null ? `${spread >= 0 ? '+' : ''}${spread.toFixed(2)}%` : '—'}
            </div>
            <div className={`text-xs font-medium ${isInverted ? 'text-rose-400' : 'text-emerald-400'}`}>
              {spread === null
                ? 'Awaiting FRED observation'
                : isInverted
                  ? 'Inverted Yield Curve — Elevated Recession Risk'
                  : 'Positive Slope — Normal Term Premium'}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">CBOE VIX</span>
            <span className="font-mono-hud tabular-nums font-semibold text-amber-400">
              {data?.vix ? data.vix.value.toFixed(2) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Currency Strength Heatmap & Crypto Top Movers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-medium text-slate-200">Currency Strength Heatmap (vs USD · ECB Frankfurter)</h3>
          {data?.fxMatrix && data.fxMatrix.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {data.fxMatrix.map((fx) => {
                const strongerUsd = fx.changePct >= 0;
                return (
                  <div
                    key={fx.pair}
                    className={`p-3 rounded-lg border text-xs ${
                      strongerUsd
                        ? 'bg-emerald-950/30 border-emerald-800/50'
                        : 'bg-rose-950/30 border-rose-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-slate-300 font-medium">
                      <span>{fx.pair}</span>
                      <span className={`font-mono-hud tabular-nums ${strongerUsd ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {fx.changePct >= 0 ? '+' : ''}{fx.changePct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-mono-hud tabular-nums text-slate-100">{fx.rate.toFixed(4)}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-500">Synchronizing Frankfurter FX matrix...</div>
          )}
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-medium text-slate-200">Crypto Top Movers (CoinGecko)</h3>
          {data?.cryptoMovers && data.cryptoMovers.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-slate-800">
                    <th className="py-2 font-medium">Asset</th>
                    <th className="py-2 text-right font-medium">Price</th>
                    <th className="py-2 text-right font-medium">24h</th>
                    <th className="py-2 text-right font-medium">Market Cap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-hud tabular-nums">
                  {data.cryptoMovers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 font-sans font-medium text-slate-200">
                        {c.name} <span className="text-slate-500 uppercase">{c.symbol}</span>
                      </td>
                      <td className="py-2 text-right text-slate-100">${Number(c.price).toLocaleString()}</td>
                      <td className={`py-2 text-right ${c.changePct24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        <span className="inline-flex items-center gap-1">
                          {c.changePct24h >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                          {c.changePct24h >= 0 ? '+' : ''}{Number(c.changePct24h).toFixed(2)}%
                        </span>
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        ${Math.round(Number(c.marketCap || 0) / 1e9)}B
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Synchronizing CoinGecko market feed...</div>
          )}
        </div>
      </div>

      {/* Row 3: Equities */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-medium text-slate-200">Strategic Equities & ETFs (Finnhub / Twelve Data)</h3>
        {data?.equities && data.equities.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {data.equities.map((q) => (
              <div key={q.symbol} className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-xs font-semibold text-slate-300">{q.symbol}</div>
                <div className="text-base font-mono-hud tabular-nums text-slate-100 mt-1">${q.price.toFixed(2)}</div>
                <div className={`text-xs font-mono-hud tabular-nums ${q.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {q.changePct >= 0 ? '+' : ''}{q.changePct.toFixed(2)}%
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Configure <code className="text-slate-300">FINNHUB_API_KEY</code> or <code className="text-slate-300">TWELVE_DATA_API_KEY</code> in environment variables to stream live defense/energy equities.
          </p>
        )}
      </div>
    </div>
  );
};
