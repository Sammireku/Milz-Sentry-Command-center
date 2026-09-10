import React, { useState } from 'react';
import {
  EarthquakeEvent,
  NasaDisasterEvent,
  FlightTrack,
  MaritimeVessel,
  ConflictZone,
  WeatherData,
  SelectedIntelItem
} from '../types';
import {
  Activity,
  Flame,
  CloudLightning,
  Plane,
  Ship,
  ShieldAlert,
  Wind,
  Thermometer,
  Gauge,
  Droplets,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Minimize2,
  ExternalLink,
  MapPin,
  Radio,
  Clock,
  Sparkles,
  AlertTriangle
} from 'lucide-react';

interface BottomCommandDrawerProps {
  earthquakes: EarthquakeEvent[];
  nasaEvents: NasaDisasterEvent[];
  flights: FlightTrack[];
  vessels: MaritimeVessel[];
  conflictZones: ConflictZone[];
  weather: WeatherData | null;
  onSelectIntel: (item: SelectedIntelItem) => void;
  onFlyTo: (coords: [number, number], zoom?: number) => void;
}

type TabType = 'feed' | 'telemetry' | 'weather' | 'traffic';

export const BottomCommandDrawer: React.FC<BottomCommandDrawerProps> = ({
  earthquakes,
  nasaEvents,
  flights,
  vessels,
  conflictZones,
  weather,
  onSelectIntel,
  onFlyTo
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('feed');
  const [drawerHeight, setDrawerHeight] = useState<'collapsed' | 'standard' | 'expanded'>('standard');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Build unified chronological live feed
  const allFeedItems = React.useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      category: string;
      categoryLabel: string;
      severity: 'CRITICAL' | 'HIGH' | 'ELEVATED' | 'INFO';
      time: number;
      coords: [number, number];
      meta: string;
      original: any;
      type: SelectedIntelItem['type'];
    }> = [];

    // Earthquakes
    earthquakes.forEach((eq) => {
      items.push({
        id: `eq-${eq.id}`,
        title: `M ${eq.mag.toFixed(1)} - ${eq.place}`,
        category: 'earthquake',
        categoryLabel: 'USGS Quake',
        severity: eq.mag >= 6.0 ? 'CRITICAL' : eq.mag >= 5.0 ? 'HIGH' : 'ELEVATED',
        time: eq.time,
        coords: [eq.coordinates[0], eq.coordinates[1]],
        meta: `Depth: ${eq.coordinates[2] ? eq.coordinates[2].toFixed(1) : '10'} km • Sig: ${eq.sig}`,
        original: eq,
        type: 'earthquake'
      });
    });

    // NASA Events
    nasaEvents.forEach((ev) => {
      const isFire = ev.category === 'wildfires';
      items.push({
        id: `nasa-${ev.id}`,
        title: ev.title,
        category: ev.category,
        categoryLabel: ev.categoryTitle,
        severity: isFire ? 'HIGH' : 'ELEVATED',
        time: new Date(ev.date).getTime() || Date.now(),
        coords: ev.coordinates,
        meta: ev.description || 'NASA Sensor Observation',
        original: ev,
        type: ev.category as any
      });
    });

    // Conflict Zones
    conflictZones.forEach((cz) => {
      items.push({
        id: `cz-${cz.id}`,
        title: cz.title,
        category: 'conflict',
        categoryLabel: 'Threat Advisory',
        severity: cz.severity,
        time: Date.now() - 1000 * 60 * 60,
        coords: cz.coordinates,
        meta: cz.type,
        original: cz,
        type: 'conflict'
      });
    });

    // Sort newest first
    return items.sort((a, b) => b.time - a.time);
  }, [earthquakes, nasaEvents, conflictZones]);

  // Filtered feed items
  const filteredItems = React.useMemo(() => {
    if (categoryFilter === 'all') return allFeedItems;
    if (categoryFilter === 'critical') return allFeedItems.filter((i) => i.severity === 'CRITICAL');
    return allFeedItems.filter((i) => i.category === categoryFilter);
  }, [allFeedItems, categoryFilter]);

  const handleItemClick = (item: (typeof allFeedItems)[0]) => {
    onFlyTo(item.coords, item.category === 'earthquake' ? 8 : 7);

    if (item.type === 'earthquake') {
      const eq = item.original as EarthquakeEvent;
      onSelectIntel({
        type: 'earthquake',
        id: eq.id,
        title: `M ${eq.mag.toFixed(1)} - ${eq.place}`,
        subtitle: `Depth: ${eq.coordinates[2] ? eq.coordinates[2].toFixed(1) : '10'} km • Felt: ${eq.felt || 0}`,
        severity: item.severity,
        timestamp: eq.time,
        coordinates: [eq.coordinates[0], eq.coordinates[1]],
        metrics: {
          Magnitude: eq.mag.toFixed(1),
          Depth: `${eq.coordinates[2] ? eq.coordinates[2].toFixed(1) : 10} km`,
          Tsunami: eq.tsunami ? 'WARNING ACTIVE' : 'None',
          Alert: (eq.alert || 'green').toUpperCase()
        },
        sourceName: 'USGS Earthquake Hazard Network',
        sourceUrl: eq.url
      });
    } else {
      onSelectIntel({
        type: item.type,
        id: item.id,
        title: item.title,
        subtitle: item.meta,
        severity: item.severity,
        coordinates: item.coords,
        sourceName: 'NASA EONET / Strategic Feed'
      });
    }
  };

  const getHeightClass = () => {
    switch (drawerHeight) {
      case 'collapsed':
        return 'h-12';
      case 'expanded':
        return 'h-96 md:h-[480px]';
      case 'standard':
      default:
        return 'h-56 md:h-64';
    }
  };

  const toggleExpand = () => {
    if (drawerHeight === 'collapsed') setDrawerHeight('standard');
    else if (drawerHeight === 'standard') setDrawerHeight('expanded');
    else setDrawerHeight('standard');
  };

  // Metrics summary
  const m6Count = earthquakes.filter((e) => e.mag >= 6.0).length;
  const fireCount = nasaEvents.filter((e) => e.category === 'wildfires').length;
  const stormCount = nasaEvents.filter((e) => e.category === 'severeStorms').length;

  return (
    <div
      className={`absolute bottom-4 left-4 right-4 z-20 bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl backdrop-blur-2xl transition-all duration-300 flex flex-col overflow-hidden ${getHeightClass()}`}
    >
      {/* Header Bar with Tabs & Height Controls */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-950/80 border-b border-slate-800/90 shrink-0">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            onClick={() => {
              setActiveTab('feed');
              if (drawerHeight === 'collapsed') setDrawerHeight('standard');
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono-hud transition-all ${
              activeTab === 'feed'
                ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio className="w-3 h-3 text-cyan-400 animate-pulse" />
            <span>LIVE FEED</span>
            <span className="bg-slate-800 text-slate-300 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
              {filteredItems.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('telemetry');
              if (drawerHeight === 'collapsed') setDrawerHeight('standard');
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono-hud transition-all ${
              activeTab === 'telemetry'
                ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3 h-3 text-amber-400" />
            <span className="hidden sm:inline">THREAT MATRIX</span>
            <span className="sm:hidden">METRICS</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('weather');
              if (drawerHeight === 'collapsed') setDrawerHeight('standard');
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono-hud transition-all ${
              activeTab === 'weather'
                ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wind className="w-3 h-3 text-sky-400" />
            <span className="hidden sm:inline">ATMOSPHERIC SENSOR</span>
            <span className="sm:hidden">WEATHER</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('traffic');
              if (drawerHeight === 'collapsed') setDrawerHeight('standard');
            }}
            className={`hidden md:flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono-hud transition-all ${
              activeTab === 'traffic'
                ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Plane className="w-3 h-3 text-cyan-400" />
            <span>TRAFFIC RADAR</span>
          </button>
        </div>

        {/* Drawer Window Sizing Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={toggleExpand}
            title={drawerHeight === 'expanded' ? 'Restore standard height' : 'Expand full height'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            {drawerHeight === 'expanded' ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            onClick={() =>
              setDrawerHeight((h) => (h === 'collapsed' ? 'standard' : 'collapsed'))
            }
            title={drawerHeight === 'collapsed' ? 'Open drawer' : 'Minimize drawer'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            {drawerHeight === 'collapsed' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Drawer Body Content */}
      {drawerHeight !== 'collapsed' && (
        <div className="flex-1 overflow-hidden flex flex-col p-3">
          {/* TAB 1: Live Intelligence Stream */}
          {activeTab === 'feed' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Category Sub-filter Ribbon */}
              <div className="flex items-center gap-2 mb-2.5 overflow-x-auto pb-1 text-[11px] font-mono-hud shrink-0 scrollbar-none">
                <button
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                    categoryFilter === 'all'
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  All ({allFeedItems.length})
                </button>
                <button
                  onClick={() => setCategoryFilter('critical')}
                  className={`px-2.5 py-0.5 rounded-lg transition-colors flex items-center gap-1 ${
                    categoryFilter === 'critical'
                      ? 'bg-red-500 text-white font-bold'
                      : 'bg-slate-800 text-red-300 hover:bg-slate-700'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" /> Critical Only
                </button>
                <button
                  onClick={() => setCategoryFilter('earthquake')}
                  className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                    categoryFilter === 'earthquake'
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Quakes ({earthquakes.length})
                </button>
                <button
                  onClick={() => setCategoryFilter('wildfires')}
                  className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                    categoryFilter === 'wildfires'
                      ? 'bg-red-600 text-white font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Fires ({fireCount})
                </button>
                <button
                  onClick={() => setCategoryFilter('severeStorms')}
                  className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                    categoryFilter === 'severeStorms'
                      ? 'bg-sky-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Storms ({stormCount})
                </button>
              </div>

              {/* Feed Items Grid */}
              <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pr-1">
                {filteredItems.map((item) => {
                  const isCrit = item.severity === 'CRITICAL';
                  const isHigh = item.severity === 'HIGH';

                  let badgeColor = 'bg-cyan-950 border-cyan-500/40 text-cyan-300';
                  if (isCrit) badgeColor = 'bg-red-950 border-red-500/60 text-red-300';
                  else if (isHigh) badgeColor = 'bg-amber-950 border-amber-500/60 text-amber-300';

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleItemClick(item)}
                      className="p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 cursor-pointer transition-all flex flex-col justify-between gap-2 group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                          <span
                            className={`text-[9px] font-mono-hud font-bold px-1.5 py-0.5 rounded border uppercase shrink-0 ${badgeColor}`}
                          >
                            {item.categoryLabel}
                          </span>
                          <h4 className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 truncate">
                            {item.title}
                          </h4>
                        </div>
                        <span className="text-[10px] font-mono-hud text-slate-400 shrink-0">
                          {new Date(item.time).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-hud">
                        <span className="truncate">{item.meta}</span>
                        <span className="text-cyan-400 flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          <MapPin size={11} /> Target
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: Threat Matrix & Quantitative Analytics */}
          {activeTab === 'telemetry' && (
            <div className="flex-1 overflow-y-auto grid grid-cols-2 md:grid-cols-4 gap-3 p-1">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400 text-xs font-mono-hud">
                  <span>M6.0+ MAJOR QUAKES</span>
                  <Activity className="w-4 h-4 text-red-400" />
                </div>
                <div className="text-2xl font-bold text-red-400 font-mono-hud my-1">{m6Count}</div>
                <div className="text-[10px] text-slate-400 font-mono-hud">High Hazard Potential</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400 text-xs font-mono-hud">
                  <span>ACTIVE NASA WILDFIRES</span>
                  <Flame className="w-4 h-4 text-orange-400" />
                </div>
                <div className="text-2xl font-bold text-orange-400 font-mono-hud my-1">{fireCount}</div>
                <div className="text-[10px] text-slate-400 font-mono-hud">MODIS/VIIRS Sensor Clusters</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400 text-xs font-mono-hud">
                  <span>SEVERE STORMS & CYCLONES</span>
                  <CloudLightning className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-bold text-sky-400 font-mono-hud my-1">{stormCount}</div>
                <div className="text-[10px] text-slate-400 font-mono-hud">Tracked Tropical & Gale Systems</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400 text-xs font-mono-hud">
                  <span>TOTAL LIVE INTELLIGENCE</span>
                  <ShieldAlert className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-2xl font-bold text-cyan-300 font-mono-hud my-1">
                  {allFeedItems.length}
                </div>
                <div className="text-[10px] text-slate-400 font-mono-hud">Multi-Source Synchronized</div>
              </div>
            </div>
          )}

          {/* TAB 3: Atmospheric & Weather Station */}
          {activeTab === 'weather' && (
            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3 p-1">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
                <Thermometer className="w-6 h-6 text-amber-400 shrink-0" />
                <div>
                  <div className="text-[10px] font-mono-hud text-slate-400">SURFACE TEMP</div>
                  <div className="text-xl font-bold text-slate-100 font-mono-hud">
                    {weather?.current?.temperature_2m ?? '18.5'} °C
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Feels like {weather?.current?.apparent_temperature ?? '17.8'} °C
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
                <Wind className="w-6 h-6 text-sky-400 shrink-0" />
                <div>
                  <div className="text-[10px] font-mono-hud text-slate-400">WIND VELOCITY</div>
                  <div className="text-xl font-bold text-slate-100 font-mono-hud">
                    {weather?.current?.wind_speed_10m ?? '14.2'} km/h
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Gusts up to {weather?.current?.wind_gusts_10m ?? '22.0'} km/h
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
                <Droplets className="w-6 h-6 text-blue-400 shrink-0" />
                <div>
                  <div className="text-[10px] font-mono-hud text-slate-400">HUMIDITY & PRECIP</div>
                  <div className="text-xl font-bold text-slate-100 font-mono-hud">
                    {weather?.current?.relative_humidity_2m ?? '64'} %
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Precipitation: {weather?.current?.precipitation ?? '0.0'} mm
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
                <Gauge className="w-6 h-6 text-purple-400 shrink-0" />
                <div>
                  <div className="text-[10px] font-mono-hud text-slate-400">BAROMETRIC PRESSURE</div>
                  <div className="text-xl font-bold text-slate-100 font-mono-hud">
                    {weather?.current?.surface_pressure ?? '1014.2'} hPa
                  </div>
                  <div className="text-[10px] text-slate-400">Standard Sea Level Equilibrium</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Traffic Radar (Flights & Vessels) */}
          {activeTab === 'traffic' && (
            <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-1">
              {flights.slice(0, 8).map((fl) => (
                <div
                  key={fl.icao24}
                  onClick={() => {
                    onFlyTo([fl.longitude, fl.latitude], 7);
                    onSelectIntel({
                      type: 'flight',
                      id: fl.icao24,
                      title: `Flight ${fl.callsign} (${fl.origin_country})`,
                      subtitle: `Altitude: ${(fl.baro_altitude * 3.28084).toFixed(0)} ft`,
                      coordinates: [fl.longitude, fl.latitude],
                      metrics: {
                        Callsign: fl.callsign,
                        Altitude: `${(fl.baro_altitude * 3.28084).toFixed(0)} ft`,
                        Velocity: `${(fl.velocity * 1.94384).toFixed(0)} kts`
                      },
                      sourceName: 'OpenSky Flight ADS-B'
                    });
                  }}
                  className="p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 cursor-pointer flex items-center justify-between font-mono-hud text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Plane className="w-4 h-4 text-cyan-400" />
                    <div>
                      <div className="font-bold text-slate-200">{fl.callsign}</div>
                      <div className="text-[10px] text-slate-400">{fl.origin_country}</div>
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-cyan-300">
                    <div>{(fl.baro_altitude * 3.28084).toFixed(0)} FT</div>
                    <div className="text-[10px] text-slate-400">{(fl.velocity * 1.94384).toFixed(0)} KTS</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
