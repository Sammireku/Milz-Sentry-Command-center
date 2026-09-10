import React, { useState } from 'react';
import {
  LocationIntel,
  TargetLocation,
  EarthquakeEvent,
  NasaDisasterEvent,
  ConflictZone
} from '../types';
import {
  X,
  MapPin,
  CloudSun,
  Wind,
  Droplets,
  Gauge,
  CloudRain,
  ShieldAlert,
  Newspaper,
  ExternalLink,
  Share2,
  Check,
  Copy,
  Crosshair,
  Radio,
  Flame,
  CloudLightning,
  AlertTriangle,
  Compass,
  Thermometer
} from 'lucide-react';

interface LocationIntelCardProps {
  location: TargetLocation | null;
  intel: LocationIntel | null;
  isLoading: boolean;
  onClose: () => void;
  onFlyTo: (coords: [number, number], zoom?: number) => void;
  onClearPin: () => void;
  earthquakes?: EarthquakeEvent[];
  nasaEvents?: NasaDisasterEvent[];
  conflictZones?: ConflictZone[];
}

// Calculate Haversine distance in km
function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export const LocationIntelCard: React.FC<LocationIntelCardProps> = ({
  location,
  intel,
  isLoading,
  onClose,
  onFlyTo,
  onClearPin,
  earthquakes = [],
  nasaEvents = [],
  conflictZones = []
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'weather' | 'alerts' | 'news'>('all');
  const [useFahrenheit, setUseFahrenheit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  if (!location) return null;

  const [lon, lat] = location.coords;

  // Calculate nearby hazards in real-time within 750km
  const nearbyEarthquakes = earthquakes
    .map((eq) => ({
      ...eq,
      distanceKm: calculateDistanceKm(lat, lon, eq.coordinates[1], eq.coordinates[0])
    }))
    .filter((eq) => eq.distanceKm <= 750)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 4);

  const nearbyNasaEvents = nasaEvents
    .map((ev) => ({
      ...ev,
      distanceKm: calculateDistanceKm(lat, lon, ev.coordinates[1], ev.coordinates[0])
    }))
    .filter((ev) => ev.distanceKm <= 750)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 4);

  const nearbyConflicts = conflictZones
    .map((cz) => ({
      ...cz,
      distanceKm: calculateDistanceKm(lat, lon, cz.coordinates[1], cz.coordinates[0])
    }))
    .filter((cz) => cz.distanceKm <= 1200)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);

  const totalNearbyAlerts =
    nearbyEarthquakes.length + nearbyNasaEvents.length + nearbyConflicts.length;

  const handleCopyCoords = () => {
    navigator.clipboard.writeText(`${lat.toFixed(5)}, ${lon.toFixed(5)}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    const tempStr = intel?.weather
      ? `${intel.weather.temperature.toFixed(1)}°C (${intel.weather.condition})`
      : 'N/A';
    const briefing = `[MILZ SENTRY TARGET INTEL]\nTarget: ${location.name}\nCoordinates: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E\nAtmospheric Weather: ${tempStr}\nActive Local Alerts: ${totalNearbyAlerts} detected within proximity.\nTop Headline: ${intel?.news?.[0]?.title || 'Standard surveillance coverage'}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Milz Sentry Intel: ${location.name}`,
          text: briefing,
          url: window.location.href
        });
        setShared(true);
        setTimeout(() => setShared(false), 2000);
        return;
      } catch (e) {
        // Fallback to clipboard
      }
    }

    navigator.clipboard.writeText(briefing);
    setShared(true);
    setTimeout(() => setShared(false), 2500);
  };

  const weather = intel?.weather;
  const tempC = weather?.temperature ?? 20;
  const displayTemp = useFahrenheit ? ((tempC * 9) / 5 + 32).toFixed(1) : tempC.toFixed(1);
  const tempUnit = useFahrenheit ? '°F' : '°C';

  return (
    <div
      id="location-intel-modal-backdrop"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md pointer-events-auto"
      onClick={onClose}
    >
      <div
        id="location-intel-card"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[88vh] sm:max-h-[85vh] bg-slate-900/95 border border-cyan-500/40 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans backdrop-blur-2xl animate-in slide-in-from-bottom-6 duration-200"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 bg-slate-950/90 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative flex items-center justify-center shrink-0">
              <div className="w-8 h-8 rounded-xl bg-cyan-950 border border-cyan-400 text-cyan-300 flex items-center justify-center shadow-lg shadow-cyan-500/30">
                <Crosshair className="w-4 h-4 text-cyan-400 animate-spin-slow" />
              </div>
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-cyan-400 rounded-full animate-ping"></span>
            </div>

            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-100 truncate">
                  {location.name}
                </h3>
                {location.country && (
                  <span className="hidden sm:inline-block text-[10px] font-mono-hud uppercase bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700">
                    {location.country}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono-hud text-slate-400">
                <span className="text-cyan-300 flex items-center gap-1">
                  <MapPin size={12} /> {lat.toFixed(4)}°, {lon.toFixed(4)}°
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-emerald-400 uppercase font-semibold">TARGET ACQUIRED</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleCopyCoords}
              title="Copy GPS Coordinates"
              className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 rounded-xl transition-colors"
            >
              {copied ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
            </button>
            <button
              onClick={handleShare}
              title="Share Target Briefing"
              className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 rounded-xl transition-colors"
            >
              {shared ? <Check size={16} className="text-emerald-400" /> : <Share2 size={16} />}
            </button>
            <button
              onClick={onClose}
              title="Close Intel Window"
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-xl transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tactical Navigation Sub-tabs */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-2 bg-slate-950/60 border-b border-slate-800/80 font-mono-hud text-xs">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1 rounded-lg transition-all ${
                activeTab === 'all'
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/50 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              OVERVIEW
            </button>
            <button
              onClick={() => setActiveTab('weather')}
              className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'weather'
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/50 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CloudSun size={13} />
              <span>WEATHER</span>
            </button>
            <button
              onClick={() => setActiveTab('alerts')}
              className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'alerts'
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/50 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert size={13} />
              <span>ALERTS ({totalNearbyAlerts})</span>
            </button>
            <button
              onClick={() => setActiveTab('news')}
              className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'news'
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/50 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Newspaper size={13} />
              <span>NEWS</span>
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-1">
            <button
              onClick={() => setUseFahrenheit(!useFahrenheit)}
              className="text-[11px] font-mono-hud px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
            >
              {useFahrenheit ? '°F' : '°C'}
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 max-h-[60vh] sm:max-h-[62vh]">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-cyan-400">
              <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
              <span className="font-mono-hud text-xs tracking-wider uppercase">
                Acquiring Sector Telemetry & Weather Feeds...
              </span>
            </div>
          ) : (
            <>
              {/* --- 1. Weather Module --- */}
              {(activeTab === 'all' || activeTab === 'weather') && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3 font-sans">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CloudSun className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-mono-hud uppercase text-slate-300 font-bold tracking-wider">
                        Atmospheric & Weather Intelligence
                      </span>
                    </div>
                    <button
                      onClick={() => setUseFahrenheit(!useFahrenheit)}
                      className="sm:hidden text-[10px] font-mono-hud px-2 py-0.5 rounded bg-slate-800 text-cyan-300"
                    >
                      Toggle {useFahrenheit ? '°C' : '°F'}
                    </button>
                  </div>

                  {weather ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {/* Main Temp */}
                      <div className="col-span-2 sm:col-span-2 bg-slate-900/90 border border-cyan-500/20 rounded-xl p-3 flex items-center justify-between">
                        <div className="flex flex-col">
                          <div className="text-2xl sm:text-3xl font-extrabold text-slate-100 font-mono-hud">
                            {displayTemp}
                            <span className="text-cyan-400 text-lg sm:text-xl font-normal ml-1">
                              {tempUnit}
                            </span>
                          </div>
                          <div className="text-xs text-slate-300 font-medium mt-0.5">
                            {weather.condition}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-hud mt-1">
                            Feels like {useFahrenheit ? (((weather.apparentTemperature * 9) / 5 + 32).toFixed(1)) : weather.apparentTemperature.toFixed(1)}{tempUnit}
                          </div>
                        </div>
                        <div className="w-12 h-12 rounded-full bg-cyan-950/80 border border-cyan-400/40 flex items-center justify-center text-cyan-300 text-2xl">
                          {weather.weatherCode >= 95 ? '⚡' : weather.weatherCode >= 61 ? '🌧️' : weather.weatherCode >= 71 ? '❄️' : weather.isDay ? '☀️' : '🌙'}
                        </div>
                      </div>

                      {/* Wind Speed */}
                      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between font-mono-hud">
                        <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase">
                          <span>Wind Telemetry</span>
                          <Wind size={13} className="text-cyan-400" />
                        </div>
                        <div className="text-base font-bold text-slate-200 mt-1">
                          {weather.windSpeed} <span className="text-[10px] text-slate-400 font-normal">km/h</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Bearing {weather.windDirection}°
                        </div>
                      </div>

                      {/* Humidity & Pressure */}
                      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between font-mono-hud">
                        <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase">
                          <span>Humidity / Baro</span>
                          <Droplets size={13} className="text-blue-400" />
                        </div>
                        <div className="text-base font-bold text-slate-200 mt-1">
                          {weather.humidity}%
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {weather.pressure} hPa
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 py-3">Atmospheric data loading...</div>
                  )}
                </div>
              )}

              {/* --- 2. Active Proximity Alerts Module --- */}
              {(activeTab === 'all' || activeTab === 'alerts') && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3 font-sans">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-400" />
                      <span className="text-xs font-mono-hud uppercase text-slate-300 font-bold tracking-wider">
                        Active Proximity Hazards & Threats
                      </span>
                    </div>
                    <span className="text-[10px] font-mono-hud bg-slate-800 px-2 py-0.5 rounded text-slate-300">
                      Within 750 km Radius
                    </span>
                  </div>

                  {totalNearbyAlerts === 0 ? (
                    <div className="p-3.5 bg-emerald-950/30 border border-emerald-500/30 rounded-xl flex items-center gap-3">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></div>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-emerald-300">
                          ALL SECTORS SECURE
                        </span>
                        <span className="text-[11px] text-emerald-400/80">
                          No major earthquakes, thermal wildfires, or active conflict zones in immediate proximity.
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {/* Earthquakes */}
                      {nearbyEarthquakes.map((eq) => (
                        <div
                          key={eq.id}
                          className="p-2.5 bg-slate-900/80 border border-red-500/30 rounded-xl flex items-center justify-between font-mono-hud text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-red-950 border border-red-500 text-red-300 font-bold flex items-center justify-center text-[10px]">
                              M{eq.mag.toFixed(1)}
                            </div>
                            <div>
                              <div className="text-slate-200 font-sans font-medium text-xs">
                                {eq.place}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Depth: {eq.coordinates[2] ? eq.coordinates[2].toFixed(1) : '10'} km • {new Date(eq.time).toLocaleTimeString()}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] text-amber-400 font-semibold bg-slate-950 px-2 py-1 rounded border border-slate-800">
                            {eq.distanceKm} km away
                          </span>
                        </div>
                      ))}

                      {/* NASA Events */}
                      {nearbyNasaEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-2.5 bg-slate-900/80 border border-amber-500/30 rounded-xl flex items-center justify-between font-mono-hud text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="p-1 rounded-lg bg-amber-950 border border-amber-500 text-amber-300">
                              {ev.category === 'wildfires' ? <Flame size={14} /> : <CloudLightning size={14} />}
                            </div>
                            <div>
                              <div className="text-slate-200 font-sans font-medium text-xs">
                                {ev.title}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {ev.categoryTitle} • {new Date(ev.date).toLocaleDateString()}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] text-amber-400 font-semibold bg-slate-950 px-2 py-1 rounded border border-slate-800">
                            {ev.distanceKm} km away
                          </span>
                        </div>
                      ))}

                      {/* Conflict Zones */}
                      {nearbyConflicts.map((cz) => (
                        <div
                          key={cz.id}
                          className="p-2.5 bg-slate-900/80 border border-red-500/40 rounded-xl flex items-center justify-between font-mono-hud text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="p-1 rounded-lg bg-red-950 border border-red-500 text-red-300 font-bold text-[9px]">
                              {cz.severity}
                            </div>
                            <div>
                              <div className="text-slate-200 font-sans font-medium text-xs">
                                {cz.title}
                              </div>
                              <div className="text-[10px] text-slate-400">{cz.type}</div>
                            </div>
                          </div>
                          <span className="text-[10px] text-red-400 font-semibold bg-slate-950 px-2 py-1 rounded border border-slate-800">
                            {cz.distanceKm} km away
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* --- 3. Geopolitical & Local News Wire Module --- */}
              {(activeTab === 'all' || activeTab === 'news') && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3 font-sans">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Newspaper className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-mono-hud uppercase text-slate-300 font-bold tracking-wider">
                        Geopolitical & Regional Intelligence Wire
                      </span>
                    </div>
                    <span className="text-[10px] font-mono-hud text-slate-400">
                      {intel?.news?.length || 0} Reports
                    </span>
                  </div>

                  {intel?.news && intel.news.length > 0 ? (
                    <div className="space-y-2.5">
                      {intel.news.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 bg-slate-900/80 hover:bg-slate-850 border border-slate-800 hover:border-cyan-500/40 rounded-xl transition-all flex flex-col gap-1.5 group"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 transition-colors line-clamp-2"
                            >
                              {item.title}
                            </a>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-500 hover:text-cyan-400 p-0.5 shrink-0"
                            >
                              <ExternalLink size={13} />
                            </a>
                          </div>

                          {item.description && (
                            <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed font-sans">
                              {item.description}
                            </p>
                          )}

                          <div className="flex items-center justify-between text-[10px] font-mono-hud text-slate-500 pt-1 border-t border-slate-800/60">
                            <span className="text-cyan-400 font-medium">
                              {item.source?.name || 'Intelligence Desk'}
                            </span>
                            <span>{new Date(item.publishedAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400 font-mono-hud">
                      No active wire stories filed for this specific sector.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Tactical Action Footer */}
        <div className="px-4 sm:px-5 py-3 bg-slate-950/95 border-t border-slate-800 flex items-center justify-between gap-2">
          <button
            onClick={() => onFlyTo([lon, lat], 10)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/60 text-cyan-300 font-mono-hud text-xs font-semibold shadow-lg shadow-cyan-500/20 transition-all"
          >
            <Crosshair size={14} />
            <span>CENTER RECON</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClearPin}
              className="px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-red-950/60 hover:text-red-300 hover:border-red-500/50 border border-slate-700 text-slate-300 font-mono-hud text-xs transition-all"
            >
              CLEAR PIN
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono-hud text-xs font-semibold transition-all"
            >
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
