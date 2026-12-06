import React, { useState } from 'react';
import { Eye, EyeOff, RefreshCw, ShieldAlert, CloudRain } from 'lucide-react';
import { useSentryStore } from '../../store/useSentryStore';
import { DOMAIN_META, type EventDomain, type TimeWindowHours } from '../../types/v2';
import { apiFetch } from '../../utils/apiClient';

const TIME_WINDOWS: { label: string; value: TimeWindowHours }[] = [
  { label: '1h', value: 1 },
  { label: '6h', value: 6 },
  { label: '24h', value: 24 },
  { label: '7d', value: 168 },
];

export const LeftLayerRail: React.FC = () => {
  const {
    enabledDomains,
    toggleDomain,
    setAllDomains,
    showRadarOverlay,
    setShowRadarOverlay,
    windowHours,
    setWindowHours,
    minSeverity,
    setMinSeverity,
    searchQuery,
    setSearchQuery,
    sensitiveLayerEnabled,
    requestSensitiveToggle,
    latestBrief,
    setLatestBrief,
    events,
  } = useSentryStore();

  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const countsByDomain = events.reduce<Record<string, number>>((acc, e) => {
    acc[e.domain] = (acc[e.domain] || 0) + 1;
    return acc;
  }, {});

  const handleGenerateBrief = async () => {
    setGeneratingBrief(true);
    setBriefError(null);
    try {
      const res = await apiFetch<{ brief: any }>('/api/briefs/generate', { method: 'POST' });
      if (res.brief) setLatestBrief(res.brief);
    } catch (err: any) {
      setBriefError(err?.message || 'Failed to generate daily brief');
    } finally {
      setGeneratingBrief(false);
    }
  };

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-slate-950 border-r border-slate-800 h-full overflow-y-auto p-3 space-y-5">
      {/* Time Window */}
      <section className="space-y-2">
        <div className="flex items-center justify-between text-xs font-medium text-slate-300">
          <span>Time Window</span>
          <span className="text-[11px] font-mono-hud text-slate-400">UTC</span>
        </div>
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
          {TIME_WINDOWS.map((w) => (
            <button
              key={w.value}
              onClick={() => setWindowHours(w.value)}
              className={`py-1 text-xs font-medium rounded transition-colors ${
                windowHours === w.value
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </section>

      {/* Filter & Severity Threshold */}
      <section className="space-y-2.5">
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter events by keyword..."
          className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500"
        />
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Min Severity</span>
            <span className="font-mono-hud tabular-nums text-sky-400">{minSeverity}</span>
          </div>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={minSeverity}
            onChange={(e) => setMinSeverity(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </div>
      </section>

      {/* Map Layers */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">Map Layers</span>
          <div className="flex items-center gap-2 text-[11px]">
            <button onClick={() => setAllDomains(true)} className="text-sky-400 hover:underline">
              All
            </button>
            <span className="text-slate-700">/</span>
            <button onClick={() => setAllDomains(false)} className="text-slate-400 hover:underline">
              None
            </button>
          </div>
        </div>

        <div className="space-y-1">
          {(Object.keys(DOMAIN_META) as EventDomain[]).map((domain) => {
            const meta = DOMAIN_META[domain];
            const active = enabledDomains[domain];
            return (
              <button
                key={domain}
                onClick={() => toggleDomain(domain)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
                  active ? 'bg-slate-900 text-slate-100 border border-slate-800' : 'text-slate-500 hover:bg-slate-900/50'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: active ? meta.colorHex : '#334155' }}
                  />
                  <span className="truncate">{meta.label}</span>
                </span>
                <span className="font-mono-hud tabular-nums text-[11px] text-slate-400">
                  {countsByDomain[domain] || 0}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => setShowRadarOverlay(!showRadarOverlay)}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
              showRadarOverlay ? 'bg-slate-900 text-sky-300 border border-sky-800/60' : 'text-slate-400 hover:bg-slate-900/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <CloudRain size={13} />
              <span>RainViewer Radar</span>
            </span>
            <span className="text-[11px]">{showRadarOverlay ? 'On' : 'Off'}</span>
          </button>
        </div>
      </section>

      {/* Sensitive Layer Gate (Off by Default) */}
      <section className="pt-2 border-t border-slate-800 space-y-2">
        <button
          onClick={() => requestSensitiveToggle(!sensitiveLayerEnabled)}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded border text-xs transition-colors ${
            sensitiveLayerEnabled
              ? 'bg-amber-950/40 border-amber-700/60 text-amber-200'
              : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {sensitiveLayerEnabled ? <Eye size={14} /> : <EyeOff size={14} />}
            <span>Sensitive Layer</span>
          </span>
          <span className="text-[11px] font-medium">{sensitiveLayerEnabled ? 'Unlocked' : 'Hidden'}</span>
        </button>
        <p className="text-[11px] text-slate-500 leading-snug">
          Conflict casualty records and sensitive media stay blurred until explicitly opened.
        </p>
      </section>

      {/* Daily Brief Card */}
      <section className="pt-2 border-t border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <ShieldAlert size={13} className="text-sky-400" />
            <span>Daily Brief (24h)</span>
          </span>
          <button
            onClick={handleGenerateBrief}
            disabled={generatingBrief}
            className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1"
          >
            <RefreshCw size={11} className={generatingBrief ? 'animate-spin' : ''} />
            <span>{generatingBrief ? 'Updating' : 'Refresh'}</span>
          </button>
        </div>
        {briefError && (
          <div className="bg-rose-950/60 border border-rose-800/80 rounded p-2 text-[11px] text-rose-200 leading-snug">
            {briefError}
          </div>
        )}
        {latestBrief ? (
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
            <div className="text-[11px] text-slate-400 flex items-center justify-between">
              <span>{latestBrief.date_key}</span>
              <span>{latestBrief.event_count} events</span>
            </div>
            <div className="text-xs text-slate-200 whitespace-pre-wrap line-clamp-6 leading-relaxed">
              {latestBrief.summary}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Click Refresh to synthesize the latest 24-hour intelligence digest.</p>
        )}
      </section>
    </aside>
  );
};
