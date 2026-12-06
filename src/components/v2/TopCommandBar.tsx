import React, { useEffect, useState, useRef } from 'react';
import { signOut } from 'firebase/auth';
import { Search, LogOut, Shield, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { apiFetch } from '../../utils/apiClient';
import { useSentryStore } from '../../store/useSentryStore';
import type { DashboardTab } from '../../types/v2';

const TABS: { id: DashboardTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'markets', label: 'Markets' },
  { id: 'conflict', label: 'Security & Conflict' },
  { id: 'health', label: 'Health' },
  { id: 'cyber', label: 'Cyber' },
  { id: 'lookup', label: 'Lookup' },
  { id: 'admin', label: 'Admin' },
];

interface TopCommandBarProps {
  onSelectSearchLocation: (coords: [number, number], name: string, country?: string, type?: string) => void;
}

export const TopCommandBar: React.FC<TopCommandBarProps> = ({ onSelectSearchLocation }) => {
  const { activeTab, setActiveTab, kpis, sessionUser } = useSentryStore();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setDropdownOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const res = await apiFetch<{ results: any[] }>(`/api/geosearch?q=${encodeURIComponent(trimmed)}`);
        setSuggestions(res.results || []);
        setDropdownOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 260);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelectSuggestion = (item: any) => {
    onSelectSearchLocation([item.lon, item.lat], item.name, item.country, item.type);
    setQuery(item.name);
    setDropdownOpen(false);
    inputRef.current?.blur();
  };

  const formatNum = (val: number | null | undefined, digits = 2, prefix = '') => {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    return `${prefix}${val.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
  };

  return (
    <header className="w-full bg-slate-950 border-b border-slate-800 z-30 shrink-0">
      {/* Row 1: Brand + 7 Tabs + Search + Account */}
      <div className="flex items-center justify-between gap-4 px-3 lg:px-4 h-12">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <Shield size={18} className="text-sky-400" />
            <span className="font-semibold text-sm tracking-tight text-slate-100 whitespace-nowrap">
              Milz Sentry
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setActiveTab(t.id);
                  if (t.id === 'admin' && window.location.pathname !== '/admin/health') {
                    window.history.replaceState(null, '', '/admin/health');
                  } else if (t.id !== 'admin' && window.location.pathname === '/admin/health') {
                    window.history.replaceState(null, '', '/');
                  }
                }}
                className={`px-2.5 py-1.5 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-slate-800 text-sky-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Location & Address Autocomplete Search */}
        <div className="relative flex-1 max-w-xs sm:max-w-sm">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 h-8 focus-within:border-sky-500">
            {searching ? <Loader2 size={14} className="text-sky-400 animate-spin shrink-0" /> : <Search size={14} className="text-slate-400 shrink-0" />}
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setDropdownOpen(true);
              }}
              placeholder="Search address, city, or lat, lng..."
              className="w-full bg-transparent text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {query && (
              <button
                onClick={() => {
                  setQuery('');
                  setSuggestions([]);
                  setDropdownOpen(false);
                }}
                className="text-slate-400 hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {dropdownOpen && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl max-h-64 overflow-y-auto z-50">
              {suggestions.map((item, idx) => (
                <button
                  key={`${item.name}-${idx}`}
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full text-left px-3 py-2 hover:bg-slate-800 border-b border-slate-800/70 last:border-b-0"
                >
                  <div className="text-xs font-medium text-slate-100 truncate">{item.name}</div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <span>{item.type}</span>
                    {item.country && (
                      <>
                        <span>·</span>
                        <span>{item.country}</span>
                      </>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Account & Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline text-xs text-slate-400 truncate max-w-[160px]">
            {sessionUser?.email}
          </span>
          <button
            onClick={() => signOut(auth)}
            title="Sign out"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs text-slate-300 whitespace-nowrap shrink-0"
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile Tab Selector Row */}
      <nav className="flex md:hidden items-center gap-1 px-2 py-1.5 border-t border-slate-900 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === t.id ? 'bg-slate-800 text-sky-300' : 'text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Row 2: Top Strip KPIs (VIX, US 10Y, DXY, BTC, M5+ Quakes 24h, Active Conflict) */}
      <div className="flex items-center gap-4 px-3 lg:px-4 h-8 bg-slate-900/60 border-t border-slate-800/80 overflow-x-auto text-[11px] font-mono-hud tabular-nums whitespace-nowrap">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">VIX</span>
          <span className="text-slate-100 font-semibold">{formatNum(kpis?.vix.value, 2)}</span>
        </div>
        <span className="text-slate-700">/</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">US 10Y</span>
          <span className="text-slate-100 font-semibold">{kpis?.us10y.value != null ? `${kpis.us10y.value.toFixed(2)}%` : '—'}</span>
        </div>
        <span className="text-slate-700">/</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">DXY</span>
          <span className="text-slate-100 font-semibold">{formatNum(kpis?.dxy.value, 2)}</span>
        </div>
        <span className="text-slate-700">/</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">BTC</span>
          <span className="text-slate-100 font-semibold">
            {kpis?.btc.value != null ? `$${Math.round(kpis.btc.value).toLocaleString()}` : '—'}
          </span>
          {kpis?.btc.changePct != null && (
            <span className={kpis.btc.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {kpis.btc.changePct >= 0 ? '+' : ''}{kpis.btc.changePct.toFixed(1)}%
            </span>
          )}
        </div>
        <span className="text-slate-700">/</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">M5+ Quakes (24h)</span>
          <span className="text-amber-400 font-semibold">{kpis?.m5Quakes24h ?? 0}</span>
        </div>
        <span className="text-slate-700">/</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">Active Conflict</span>
          <span className="text-rose-400 font-semibold">{kpis?.activeConflictEvents ?? 0}</span>
        </div>
      </div>
    </header>
  );
};
