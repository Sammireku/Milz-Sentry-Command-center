import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Menu,
  Shield,
  Radio,
  Clock,
  X,
  MapPin,
  Flame,
  Activity,
  CloudLightning,
  Plane,
  Ship,
  Layers,
  Sparkles,
  Newspaper,
  Video,
  BarChart3,
  Building2,
  Navigation
} from 'lucide-react';
import { LayerVisibility } from '../types';

interface TopHeaderProps {
  onSearchSelectLocation: (coords: [number, number], name: string, country?: string, type?: string) => void;
  onOpenTacticalMenu: () => void;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
  totalEventCount: number;
  criticalCount: number;
  onOpenNews: () => void;
  onOpenWebcams: () => void;
  onOpenFinancials: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onSearchSelectLocation,
  onOpenTacticalMenu,
  layers,
  onToggleLayer,
  totalEventCount,
  criticalCount,
  onOpenNews,
  onOpenWebcams,
  onOpenFinancials
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ name: string; lon: number; lat: number; type: string; country?: string }>>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [utcTime, setUtcTime] = useState('');
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchContainerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  // Live UTC Clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getUTCHours()).padStart(2, '0');
      const mins = String(now.getUTCMinutes()).padStart(2, '0');
      const secs = String(now.getUTCSeconds()).padStart(2, '0');
      setUtcTime(`${hours}:${mins}:${secs} UTC`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Location search debounce (triggers at 2-3 characters)
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/geosearch?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
          setShowDropdown(true);
        }
      } catch (err) {
        console.warn('Geosearch error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Handle mobile auto-zoom recovery & blur
  const resetMobileZoomAndFit = () => {
    desktopInputRef.current?.blur();
    mobileInputRef.current?.blur();

    // Reset viewport zoom if mobile browser scaled page
    const metaViewport = document.querySelector('meta[name=viewport]');
    if (metaViewport) {
      metaViewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0');
      setTimeout(() => {
        metaViewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=5.0');
        window.dispatchEvent(new Event('resize'));
      }, 300);
    } else {
      window.dispatchEvent(new Event('resize'));
    }
  };

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node) &&
        mobileSearchContainerRef.current &&
        !mobileSearchContainerRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectResult = (res: { name: string; lon: number; lat: number; country?: string; type?: string }) => {
    onSearchSelectLocation([res.lon, res.lat], res.name, res.country, res.type);
    setSearchQuery(res.name);
    setShowDropdown(false);
    resetMobileZoomAndFit();
  };

  const handleClear = () => {
    setSearchQuery('');
    setSearchResults([]);
    setShowDropdown(false);
    resetMobileZoomAndFit();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (searchResults.length > 0) {
        handleSelectResult(searchResults[0]);
      } else {
        resetMobileZoomAndFit();
      }
    }
  };

  return (
    <header className="absolute top-4 left-4 right-4 z-30 flex flex-col gap-1 pointer-events-none">
      {/* Top Navbar Row */}
      <div className="flex items-center justify-between gap-2.5 pointer-events-auto">
        {/* Left: Milz Sentry Logo Badge */}
        <div className="flex items-center gap-3 bg-slate-900/90 hover:bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 backdrop-blur-xl shadow-2xl transition-all shrink-0">
          <div className="relative flex items-center justify-center">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-blue-500 flex items-center justify-center shadow-lg shadow-cyan-500/30 border border-cyan-300/40">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping"></span>
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-slate-900"></span>
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="font-extrabold tracking-tight text-base sm:text-lg bg-gradient-to-r from-white via-slate-100 to-cyan-200 bg-clip-text text-transparent">
                Milz Sentry
              </span>
              <span className="hidden md:inline-flex items-center gap-1 font-mono-hud text-[10px] bg-cyan-950/80 text-cyan-400 border border-cyan-500/40 px-1.5 py-0.5 rounded uppercase font-semibold">
                <Radio className="w-2.5 h-2.5 animate-pulse" /> LIVE
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono-hud text-slate-400">
              <span className="flex items-center gap-1 text-slate-300">
                <Clock className="w-3 h-3 text-cyan-400" /> {utcTime || '00:00:00 UTC'}
              </span>
              {criticalCount > 0 && (
                <span className="text-red-400 font-bold flex items-center gap-0.5">
                  ● {criticalCount} CRIT
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Aligned Floating Search Bar */}
        <div ref={searchContainerRef} className="relative flex-1 max-w-lg hidden md:block">
          <div className="relative flex items-center bg-slate-900/90 border border-slate-700/80 hover:border-cyan-500/50 focus-within:border-cyan-400 rounded-2xl shadow-2xl backdrop-blur-xl transition-all overflow-hidden px-3.5 py-2">
            <Search className="w-4 h-4 text-cyan-400 mr-2.5 shrink-0" />
            <input
              ref={desktopInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
              onKeyDown={handleKeyDown}
              placeholder="Search address, street, city, hotspot, or coordinates..."
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none font-sans"
            />
            {isSearching && (
              <div className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0"></div>
            )}
            {searchQuery && !isSearching && (
              <button
                onClick={handleClear}
                className="text-slate-400 hover:text-slate-200 p-1 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Desktop Autocomplete Search Dropdown */}
          {showDropdown && searchResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900/95 border border-slate-700 rounded-2xl shadow-2xl backdrop-blur-2xl overflow-hidden z-40 divide-y divide-slate-800 font-sans animate-in fade-in zoom-in-95 duration-150">
              <div className="px-3.5 py-1.5 text-[10px] font-mono-hud uppercase tracking-wider text-slate-400 font-semibold bg-slate-950/80 flex items-center justify-between">
                <span>Location Matches ({searchResults.length})</span>
                <span className="text-cyan-400">Jump To Target</span>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {searchResults.map((res, idx) => {
                  const isAddress = (res.type || '').toLowerCase().includes('address') || (res.type || '').toLowerCase().includes('house');
                  const isStreet = (res.type || '').toLowerCase().includes('street');
                  const isBuilding = (res.type || '').toLowerCase().includes('building');

                  return (
                    <button
                      key={idx}
                      onClick={() => handleSelectResult(res)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-cyan-950/50 hover:border-l-2 hover:border-cyan-400 transition-all flex items-center justify-between group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-2">
                        {isAddress ? (
                          <Building2 className="w-4 h-4 text-emerald-400 shrink-0 group-hover:scale-110 transition-transform" />
                        ) : isStreet ? (
                          <Navigation className="w-4 h-4 text-cyan-400 shrink-0 group-hover:scale-110 transition-transform" />
                        ) : isBuilding ? (
                          <Building2 className="w-4 h-4 text-amber-400 shrink-0 group-hover:scale-110 transition-transform" />
                        ) : (
                          <MapPin className="w-4 h-4 text-cyan-400 shrink-0 group-hover:scale-110 transition-transform" />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-200 group-hover:text-cyan-200 truncate">
                            {res.name}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-hud">
                            LAT {res.lat.toFixed(3)}° • LON {res.lon.toFixed(3)}°
                          </div>
                        </div>
                      </div>
                      <span className={`text-[10px] uppercase font-mono-hud px-2 py-0.5 rounded shrink-0 border ${
                        isAddress
                          ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                          : isStreet
                          ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}>
                        {res.type}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Intelligence Windows Quick Launchers + Menu Trigger */}
        <div className="flex items-center gap-2">
          {/* Quick Launch: News Feed */}
          <button
            onClick={onOpenNews}
            title="Open Global News Wire"
            className="hidden md:flex items-center gap-1.5 bg-slate-900/90 hover:bg-cyan-950/80 border border-slate-700/80 hover:border-cyan-500/50 text-slate-200 hover:text-cyan-300 rounded-2xl px-3 py-2.5 backdrop-blur-xl shadow-2xl transition-all font-mono-hud text-xs"
          >
            <Newspaper size={15} className="text-cyan-400" />
            <span className="hidden sm:inline font-semibold">NEWS</span>
          </button>

          {/* Quick Launch: Webcams */}
          <button
            onClick={onOpenWebcams}
            title="Open Live Webcams & Traffic Cams"
            className="hidden md:flex items-center gap-1.5 bg-slate-900/90 hover:bg-cyan-950/80 border border-slate-700/80 hover:border-cyan-500/50 text-slate-200 hover:text-cyan-300 rounded-2xl px-3 py-2.5 backdrop-blur-xl shadow-2xl transition-all font-mono-hud text-xs"
          >
            <Video size={15} className="text-emerald-400" />
            <span className="hidden sm:inline font-semibold">CAMS</span>
          </button>

          {/* Quick Launch: Financials */}
          <button
            onClick={onOpenFinancials}
            title="Open Finnhub Financial & Commodities Data"
            className="hidden md:flex items-center gap-1.5 bg-slate-900/90 hover:bg-cyan-950/80 border border-slate-700/80 hover:border-cyan-500/50 text-slate-200 hover:text-cyan-300 rounded-2xl px-3 py-2.5 backdrop-blur-xl shadow-2xl transition-all font-mono-hud text-xs"
          >
            <BarChart3 size={15} className="text-amber-400" />
            <span className="hidden sm:inline font-semibold">FINANCE</span>
          </button>

          {/* Menu Trigger */}
          <button
            onClick={onOpenTacticalMenu}
            className="flex items-center gap-2 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/50 text-slate-100 rounded-2xl px-3.5 py-2.5 backdrop-blur-xl shadow-2xl transition-all group font-mono-hud text-xs"
          >
            <div className="relative">
              <Menu className="w-4 h-4 text-cyan-400 group-hover:rotate-90 transition-transform duration-300" />
              {criticalCount > 0 && (
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
              )}
            </div>
            <span className="font-semibold hidden lg:inline">COMMAND</span>
            <span className="bg-cyan-950 border border-cyan-500/40 text-cyan-400 text-[10px] px-1.5 py-0.5 rounded">
              {totalEventCount}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Search Bar Row */}
      <div ref={mobileSearchContainerRef} className="relative block md:hidden pointer-events-auto">
        <div className="relative flex items-center bg-slate-900/90 border border-slate-700 hover:border-cyan-500/50 focus-within:border-cyan-400 rounded-2xl shadow-xl px-3.5 py-2.5 backdrop-blur-xl transition-all">
          <Search className="w-4 h-4 text-cyan-400 mr-2.5 shrink-0" />
          <input
            ref={mobileInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
            onKeyDown={handleKeyDown}
            placeholder="Search address, street, or hotspot..."
            className="w-full bg-transparent text-[16px] text-slate-100 placeholder:text-slate-400 focus:outline-none font-sans"
          />
          {isSearching && (
            <div className="w-3.5 h-3.5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0 mr-1"></div>
          )}
          {searchQuery && !isSearching && (
            <button onClick={handleClear} className="text-slate-400 hover:text-slate-200 p-1 shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Mobile Autocomplete Search Dropdown */}
        {showDropdown && searchResults.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900/98 border border-slate-700/90 rounded-2xl shadow-2xl backdrop-blur-2xl overflow-hidden z-50 divide-y divide-slate-800 font-sans max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3.5 py-1.5 text-[10px] font-mono-hud uppercase tracking-wider text-slate-400 font-semibold bg-slate-950/80 flex items-center justify-between">
              <span>Location Suggestions ({searchResults.length})</span>
              <span className="text-cyan-400">Tap To Target</span>
            </div>
            {searchResults.map((res, idx) => {
              const isAddress = (res.type || '').toLowerCase().includes('address') || (res.type || '').toLowerCase().includes('house');
              const isStreet = (res.type || '').toLowerCase().includes('street');
              const isBuilding = (res.type || '').toLowerCase().includes('building');

              return (
                <button
                  key={idx}
                  onClick={() => handleSelectResult(res)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-cyan-950/60 active:bg-cyan-900/60 transition-all flex items-center justify-between group min-h-[44px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                    {isAddress ? (
                      <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : isStreet ? (
                      <Navigation className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : isBuilding ? (
                      <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-200 truncate">
                        {res.name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-hud">
                        LAT {res.lat.toFixed(3)}° • LON {res.lon.toFixed(3)}°
                      </div>
                    </div>
                  </div>
                  <span className={`text-[9px] uppercase font-mono-hud px-1.5 py-0.5 rounded shrink-0 border ${
                    isAddress
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                      : isStreet
                      ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    {res.type}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Layer Quick Filter Pills (Horizontal Ribbon) */}
      <div className="bg-slate-900/80 backdrop-blur-md border border-slate-700/50 rounded-2xl p-1.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none pointer-events-auto max-w-fit mx-4 font-mono-hud text-xs">
        <button
          onClick={() => onToggleLayer('earthquakes')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.earthquakes
              ? 'bg-cyan-950/80 border-cyan-400/70 text-cyan-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Activity size={12} className={layers.earthquakes ? 'text-cyan-400' : 'text-slate-400'} />
          <span>Quakes</span>
        </button>

        <button
          onClick={() => onToggleLayer('wildfires')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.wildfires
              ? 'bg-red-950/80 border-red-500/70 text-red-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Flame size={12} className={layers.wildfires ? 'text-red-400' : 'text-slate-400'} />
          <span>Fires</span>
        </button>

        <button
          onClick={() => onToggleLayer('severeStorms')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.severeStorms
              ? 'bg-sky-950/80 border-sky-400/70 text-sky-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <CloudLightning size={12} className={layers.severeStorms ? 'text-sky-400' : 'text-slate-400'} />
          <span>Storms</span>
        </button>

        <button
          onClick={() => onToggleLayer('webcams')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.webcams
              ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Video size={12} className={layers.webcams ? 'text-emerald-400' : 'text-slate-400'} />
          <span>Webcams</span>
        </button>

        <button
          onClick={() => onToggleLayer('aviation')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.aviation
              ? 'bg-blue-950/80 border-blue-400/70 text-blue-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Plane size={12} className={layers.aviation ? 'text-blue-400' : 'text-slate-400'} />
          <span>Aviation</span>
        </button>

        <button
          onClick={() => onToggleLayer('maritime')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.maritime
              ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Ship size={12} className={layers.maritime ? 'text-emerald-400' : 'text-slate-400'} />
          <span>Maritime</span>
        </button>

        <button
          onClick={() => onToggleLayer('conflictZones')}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl backdrop-blur-md transition-all border ${
            layers.conflictZones
              ? 'bg-amber-950/80 border-amber-500/70 text-amber-300 font-semibold'
              : 'bg-slate-950/60 border-slate-800 text-slate-400'
          }`}
        >
          <Shield size={12} className={layers.conflictZones ? 'text-amber-400' : 'text-slate-400'} />
          <span>Hotspots</span>
        </button>
      </div>
    </header>
  );
};
