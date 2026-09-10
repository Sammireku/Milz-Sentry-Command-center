import React from 'react';
import { LayerVisibility, MapStyleKey } from '../types';
import {
  X,
  Layers,
  Activity,
  Flame,
  CloudLightning,
  Mountain,
  Waves,
  Plane,
  Ship,
  Cable,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Radio,
  Check,
  Shield,
  Video,
  Newspaper,
  BarChart3,
  ExternalLink
} from 'lucide-react';

interface TacticalMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
  onToggleAllLayers: (enable: boolean) => void;
  currentStyle: MapStyleKey;
  onStyleChange: (style: MapStyleKey) => void;
  onRefreshData: () => void;
  isRefreshing: boolean;
  counts: {
    earthquakes: number;
    wildfires: number;
    storms: number;
    volcanoes: number;
    floods: number;
    flights: number;
    vessels: number;
    conflict: number;
    webcams: number;
  };
  onOpenNews?: () => void;
  onOpenWebcams?: () => void;
  onOpenFinancials?: () => void;
}

export const TacticalMenuDrawer: React.FC<TacticalMenuDrawerProps> = ({
  isOpen,
  onClose,
  layers,
  onToggleLayer,
  onToggleAllLayers,
  currentStyle,
  onStyleChange,
  onRefreshData,
  isRefreshing,
  counts,
  onOpenNews,
  onOpenWebcams,
  onOpenFinancials
}) => {
  if (!isOpen) return null;

  const layerItems: Array<{
    key: keyof LayerVisibility;
    label: string;
    icon: React.ReactNode;
    count: number;
    color: string;
    description: string;
  }> = [
    {
      key: 'earthquakes',
      label: 'USGS Earthquakes',
      icon: <Activity className="w-4 h-4 text-amber-400" />,
      count: counts.earthquakes,
      color: 'border-amber-500/40 bg-amber-950/40 text-amber-300',
      description: 'M2.5+ Global Seismic Activity'
    },
    {
      key: 'wildfires',
      label: 'NASA Active Wildfires',
      icon: <Flame className="w-4 h-4 text-red-500" />,
      count: counts.wildfires,
      color: 'border-red-500/40 bg-red-950/40 text-red-300',
      description: 'MODIS/VIIRS Thermal Anomalies'
    },
    {
      key: 'severeStorms',
      label: 'Severe Storms & Cyclones',
      icon: <CloudLightning className="w-4 h-4 text-sky-400" />,
      count: counts.storms,
      color: 'border-sky-500/40 bg-sky-950/40 text-sky-300',
      description: 'Tropical Hurricanes & Storm Tracks'
    },
    {
      key: 'volcanoes',
      label: 'Volcanic Eruptions',
      icon: <Mountain className="w-4 h-4 text-orange-400" />,
      count: counts.volcanoes,
      color: 'border-orange-500/40 bg-orange-950/40 text-orange-300',
      description: 'Active Volcanic Plumes & Fissures'
    },
    {
      key: 'floods',
      label: 'Major Flooding Inundations',
      icon: <Waves className="w-4 h-4 text-blue-400" />,
      count: counts.floods,
      color: 'border-blue-500/40 bg-blue-950/40 text-blue-300',
      description: 'River Basin Extreme Overflow'
    },
    {
      key: 'webcams',
      label: 'Live Webcams & Traffic Cams',
      icon: <Video className="w-4 h-4 text-emerald-400" />,
      count: counts.webcams,
      color: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
      description: 'Global Traffic Density & Chokepoint Optics'
    },
    {
      key: 'aviation',
      label: 'Global Aviation Radar',
      icon: <Plane className="w-4 h-4 text-cyan-400" />,
      count: counts.flights,
      color: 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300',
      description: 'OpenSky Network ADS-B Transponders'
    },
    {
      key: 'maritime',
      label: 'Maritime AIS Vessel Traffic',
      icon: <Ship className="w-4 h-4 text-emerald-400" />,
      count: counts.vessels,
      color: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
      description: 'Supertankers & Container Fleets'
    },
    {
      key: 'infrastructure',
      label: 'Subsea Cables & Pipelines',
      icon: <Cable className="w-4 h-4 text-purple-400" />,
      count: 8,
      color: 'border-purple-500/40 bg-purple-950/40 text-purple-300',
      description: 'Global Internet & Petrochemical Grid'
    },
    {
      key: 'conflictZones',
      label: 'Geopolitical Threat Hotspots',
      icon: <AlertTriangle className="w-4 h-4 text-red-400" />,
      count: counts.conflict,
      color: 'border-red-500/40 bg-red-950/40 text-red-300',
      description: 'Chokepoint Alerts & High-Risk Zones'
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm pointer-events-auto">
      <div
        className="w-full max-w-md h-full bg-slate-900/98 border-l border-slate-700/80 shadow-2xl flex flex-col font-sans backdrop-blur-2xl animate-in slide-in-from-right duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-950 border border-cyan-500/40 text-cyan-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 font-mono-hud uppercase tracking-wider">
                Command & Recon Matrix
              </h2>
              <p className="text-xs text-slate-400 font-mono-hud">
                Sensor Layers, Feeds & Data Windows
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-6">
          {/* Dedicated Intelligence Windows Section */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[11px] font-mono-hud font-bold text-slate-400 uppercase tracking-wider">
              Intelligence Windows
            </span>

            <div className="grid grid-cols-1 gap-2 font-mono-hud">
              {/* News Window Launcher */}
              <button
                onClick={() => {
                  onOpenNews?.();
                  onClose();
                }}
                className="w-full p-3 rounded-xl bg-slate-950/80 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/50 transition-all flex items-center justify-between text-left group"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-cyan-950 border border-cyan-500/40 text-cyan-400">
                    <Newspaper size={16} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-100 group-hover:text-cyan-300">
                      Global News Wire
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Live geopolitical, defense & disaster news
                    </div>
                  </div>
                </div>
                <ExternalLink size={14} className="text-slate-500 group-hover:text-cyan-400" />
              </button>

              {/* Webcams Window Launcher */}
              <button
                onClick={() => {
                  onOpenWebcams?.();
                  onClose();
                }}
                className="w-full p-3 rounded-xl bg-slate-950/80 hover:bg-emerald-950/50 border border-slate-800 hover:border-emerald-500/50 transition-all flex items-center justify-between text-left group"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-950 border border-emerald-500/40 text-emerald-400">
                    <Video size={16} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-100 group-hover:text-emerald-300">
                      Live Traffic & Webcams
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Live optical video feeds & traffic telemetry
                    </div>
                  </div>
                </div>
                <ExternalLink size={14} className="text-slate-500 group-hover:text-emerald-400" />
              </button>

              {/* Financials Window Launcher */}
              <button
                onClick={() => {
                  onOpenFinancials?.();
                  onClose();
                }}
                className="w-full p-3 rounded-xl bg-slate-950/80 hover:bg-amber-950/50 border border-slate-800 hover:border-amber-500/50 transition-all flex items-center justify-between text-left group"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-amber-950 border border-amber-500/40 text-amber-400">
                    <BarChart3 size={16} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-100 group-hover:text-amber-300">
                      Finnhub Market Data
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Oil, Gold, Defense ETF & Crypto indicators
                    </div>
                  </div>
                </div>
                <ExternalLink size={14} className="text-slate-500 group-hover:text-amber-400" />
              </button>
            </div>
          </div>

          {/* Layer Controls Actions */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono-hud font-bold text-slate-400 uppercase tracking-wider">
              Map Layers Matrix
            </span>
            <div className="flex items-center gap-2 font-mono-hud text-xs">
              <button
                onClick={() => onToggleAllLayers(true)}
                className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" /> All On
              </button>
              <span className="text-slate-600">|</span>
              <button
                onClick={() => onToggleAllLayers(false)}
                className="text-slate-400 hover:text-slate-300 flex items-center gap-1"
              >
                <EyeOff className="w-3.5 h-3.5" /> All Off
              </button>
            </div>
          </div>

          {/* Layer List Toggle Cards */}
          <div className="flex flex-col gap-2 font-mono-hud">
            {layerItems.map((item) => {
              const active = layers[item.key];
              return (
                <div
                  key={item.key}
                  onClick={() => onToggleLayer(item.key)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                    active
                      ? `${item.color} shadow-sm`
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-700">
                      {item.icon}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                        <span>{item.label}</span>
                        {item.count > 0 && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 font-mono">
                            {item.count}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {item.description}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all ${
                      active
                        ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                        : 'border-slate-700 bg-slate-900'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Basemap Selection */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-mono-hud font-bold text-slate-400 uppercase tracking-wider">
              Basemap Cartography
            </span>
            <div className="grid grid-cols-2 gap-2 font-mono-hud text-xs">
              {[
                { id: 'dark', name: 'Tactical HUD', icon: '🌌' },
                { id: 'satellite', name: 'Satellite Recon', icon: '🛰️' },
                { id: 'navigation', name: 'Midnight Street', icon: '🗺️' },
                { id: 'terrain', name: 'Topographic', icon: '⛰️' }
              ].map((style) => (
                <button
                  key={style.id}
                  onClick={() => onStyleChange(style.id as MapStyleKey)}
                  className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition-all ${
                    currentStyle === style.id
                      ? 'bg-cyan-950 border-cyan-400 text-cyan-300 font-bold'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  <span>
                    {style.icon} {style.name}
                  </span>
                  {currentStyle === style.id && <span className="text-cyan-400">●</span>}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-4 sm:p-5 bg-slate-950 border-t border-slate-800 flex items-center justify-between font-mono-hud text-xs">
          <button
            onClick={onRefreshData}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl transition-all font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Force Sync Data'}</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl shadow-lg shadow-cyan-600/30 transition-all"
          >
            Apply Matrix
          </button>
        </div>
      </div>
    </div>
  );
};
