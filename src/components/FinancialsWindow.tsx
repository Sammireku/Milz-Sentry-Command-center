import React, { useState, useEffect, useMemo } from 'react';
import { FinancialAsset } from '../types';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  X,
  RefreshCw,
  Maximize2,
  Minimize2,
  Share2,
  Check,
  Shield,
  Activity,
  BarChart3,
  Flame,
  Globe,
  Sparkles,
  Layers
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';

interface FinancialsWindowProps {
  isOpen: boolean;
  onClose: () => void;
  onShareIntel: (title: string, text: string, url?: string) => void;
}

export const FinancialsWindow: React.FC<FinancialsWindowProps> = ({
  isOpen,
  onClose,
  onShareIntel
}) => {
  const [assets, setAssets] = useState<FinancialAsset[]>([]);
  const [marketSentiment, setMarketSentiment] = useState<string>('RISK-CONSCIOUS / STABLE');
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeSymbol, setActiveSymbol] = useState<string>('BRENT');
  const [isMaximized, setIsMaximized] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchFinancials = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/financials');
      if (res.ok) {
        const data = await res.json();
        if (data.assets) {
          setAssets(data.assets);
          if (data.marketSentiment) setMarketSentiment(data.marketSentiment);
          if (!activeSymbol && data.assets.length > 0) {
            setActiveSymbol(data.assets[0].symbol);
          }
        }
      }
    } catch (e) {
      console.warn('Error fetching financial data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchFinancials();
    }
  }, [isOpen]);

  const filteredAssets = useMemo(() => {
    if (selectedCategory === 'all') return assets;
    return assets.filter((a) => a.category === selectedCategory);
  }, [assets, selectedCategory]);

  const currentAsset =
    assets.find((a) => a.symbol === activeSymbol) || assets[0] || null;

  if (!isOpen) return null;

  const handleShare = () => {
    if (!currentAsset) return;
    const shareText = `[MILZ SENTRY MARKET INTEL] ${currentAsset.name} (${currentAsset.symbol}): ${currentAsset.price.toLocaleString()} ${currentAsset.currency} (${currentAsset.change >= 0 ? '+' : ''}${currentAsset.changePercent.toFixed(2)}%)\nStrategic Assessment: ${currentAsset.strategicNote || 'Strategic asset quote'}\nSource: Finnhub Global Markets`;
    onShareIntel(currentAsset.name, shareText, 'https://finnhub.io');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-sm pointer-events-auto">
      <div
        className={`bg-slate-900/95 border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans backdrop-blur-2xl transition-all duration-200 ${
          isMaximized ? 'w-full h-full max-w-none' : 'w-full max-w-5xl h-[88vh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950/90 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-950 border border-cyan-500/40 text-cyan-400">
              <BarChart3 size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-100 font-mono-hud uppercase tracking-wider">
                  Finnhub Strategic Market Intelligence
                </h3>
                <span className="flex items-center gap-1 text-[10px] font-mono-hud bg-cyan-950 text-cyan-300 border border-cyan-500/40 px-1.5 py-0.2 rounded font-bold">
                  FINNHUB.IO
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono-hud">
                Real-Time Commodities, Energy Chokepoint Pricing & Defense Equities
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchFinancials}
              disabled={loading}
              title="Refresh Financial Quotes"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin text-cyan-400' : ''} />
            </button>
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              title={isMaximized ? 'Restore' : 'Maximize'}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Sub-Header Ribbon: Sentiment & Categories */}
        <div className="p-3 bg-slate-950/60 border-b border-slate-800/80 flex flex-col sm:flex-row gap-2.5 items-center justify-between shrink-0 font-mono-hud text-xs">
          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none">
            {[
              { id: 'all', label: 'All Assets' },
              { id: 'commodity', label: '🛢️ Commodities & Energy' },
              { id: 'defense', label: '🛡️ Defense & Aero' },
              { id: 'index', label: '📊 Global Indices' },
              { id: 'forex', label: '💱 Currencies' },
              { id: 'crypto', label: '₿ Digital Assets' }
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-2.5 py-1 rounded-xl text-xs whitespace-nowrap transition-all border ${
                  selectedCategory === cat.id
                    ? 'bg-cyan-950 border-cyan-500/50 text-cyan-300 font-bold shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Market Sentiment Badge */}
          <div className="flex items-center gap-2 shrink-0 bg-slate-900/90 border border-slate-800 px-3 py-1 rounded-xl">
            <span className="text-[10px] text-slate-400">SENTIMENT:</span>
            <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              {marketSentiment}
            </span>
          </div>
        </div>

        {/* Main Content Layout */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Main Chart & Strategic Deep Dive (Left) */}
          <div className="flex-1 flex flex-col overflow-y-auto p-4 gap-4 bg-slate-950/40 border-b lg:border-b-0 lg:border-r border-slate-800/90">
            {currentAsset ? (
              <>
                {/* Active Ticker Hero Card */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-extrabold text-slate-100 font-mono-hud">
                        {currentAsset.name}
                      </span>
                      <span className="text-xs font-mono-hud bg-slate-800 text-cyan-400 px-2 py-0.5 rounded border border-slate-700 font-bold">
                        {currentAsset.symbol}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-3 mt-1.5">
                      <span className="text-2xl sm:text-3xl font-extrabold text-slate-100 font-mono-hud">
                        {currentAsset.price.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 4
                        })}{' '}
                        <span className="text-sm font-normal text-slate-400">{currentAsset.currency}</span>
                      </span>

                      <div
                        className={`flex items-center gap-1 text-sm font-bold font-mono-hud px-2 py-0.5 rounded ${
                          currentAsset.change >= 0
                            ? 'text-emerald-400 bg-emerald-950/80 border border-emerald-500/30'
                            : 'text-red-400 bg-red-950/80 border border-red-500/30'
                        }`}
                      >
                        {currentAsset.change >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                        <span>
                          {currentAsset.change >= 0 ? '+' : ''}
                          {currentAsset.change.toFixed(2)} ({currentAsset.changePercent.toFixed(2)}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleShare}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono-hud text-xs rounded-xl transition-colors border border-slate-700"
                  >
                    {copied ? (
                      <>
                        <Check size={13} className="text-emerald-400" />
                        <span className="text-emerald-400">Briefing Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 size={13} />
                        <span>Share Quote</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Interactive Chart */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between font-mono-hud text-xs text-slate-400">
                    <span className="font-semibold text-slate-300">INTRADAY PRICE ACTION</span>
                    <span>24H Range: {currentAsset.low} - {currentAsset.high}</span>
                  </div>

                  <div className="h-48 sm:h-56 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={currentAsset.history}>
                        <defs>
                          <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="5%"
                              stopColor={currentAsset.change >= 0 ? '#10b981' : '#ef4444'}
                              stopOpacity={0.4}
                            />
                            <stop
                              offset="95%"
                              stopColor={currentAsset.change >= 0 ? '#10b981' : '#ef4444'}
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="time"
                          stroke="#64748b"
                          fontSize={10}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          stroke="#64748b"
                          fontSize={10}
                          domain={['auto', 'auto']}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(val) => val.toFixed(1)}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '0.75rem',
                            color: '#f8fafc',
                            fontFamily: 'monospace',
                            fontSize: '12px'
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="price"
                          stroke={currentAsset.change >= 0 ? '#10b981' : '#ef4444'}
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#colorPrice)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Strategic Context Assessment */}
                {currentAsset.strategicNote && (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-1.5">
                    <div className="text-[10px] font-mono-hud font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={12} /> GEOPOLITICAL & MACRO ASSESSMENT
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {currentAsset.strategicNote}
                    </p>
                  </div>
                )}
              </>
            ) : null}
          </div>

          {/* Asset Ticker Grid / List (Right Column) */}
          <div className="w-full lg:w-80 flex flex-col bg-slate-950/80 shrink-0 overflow-hidden font-mono-hud text-xs">
            <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                Market Watchlist ({filteredAssets.length})
              </span>
              <span className="text-[10px] text-slate-400">FINNHUB STREAM</span>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
              {filteredAssets.map((asset) => {
                const isActive = asset.symbol === activeSymbol;
                const isPositive = asset.change >= 0;

                return (
                  <div
                    key={asset.symbol}
                    onClick={() => setActiveSymbol(asset.symbol)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      isActive
                        ? 'bg-cyan-950/70 border-cyan-400/80 shadow-md shadow-cyan-950/50'
                        : 'bg-slate-900/60 border-slate-800/80 hover:bg-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-100">{asset.symbol}</span>
                        <span className="text-[10px] text-slate-400">({asset.name})</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Vol: {asset.volume || 'Active'}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-bold text-slate-100">
                        {asset.price.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2
                        })}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          isPositive ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {asset.changePercent.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
