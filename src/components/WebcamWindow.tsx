import React, { useState, useEffect } from 'react';
import { WebcamItem } from '../types';
import {
  Video,
  X,
  Radio,
  MapPin,
  Share2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Gauge,
  Eye,
  Activity,
  Car,
  Wind,
  Check,
  ExternalLink,
  Shield,
  Layers,
  Crosshair
} from 'lucide-react';

interface WebcamWindowProps {
  isOpen: boolean;
  onClose: () => void;
  webcams: WebcamItem[];
  selectedCamId?: string | null;
  onSelectCam?: (id: string) => void;
  onFlyTo: (coords: [number, number], zoom?: number) => void;
  onShareIntel: (title: string, text: string, url?: string) => void;
}

export const WebcamWindow: React.FC<WebcamWindowProps> = ({
  isOpen,
  onClose,
  webcams,
  selectedCamId,
  onSelectCam,
  onFlyTo,
  onShareIntel
}) => {
  const [activeCamId, setActiveCamId] = useState<string>('');
  const [isMaximized, setIsMaximized] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<number>(Date.now());
  const [imageTick, setImageTick] = useState(0);

  useEffect(() => {
    if (selectedCamId) {
      setActiveCamId(selectedCamId);
    } else if (webcams.length > 0 && !activeCamId) {
      setActiveCamId(webcams[0].id);
    }
  }, [selectedCamId, webcams]);

  // Auto-refresh snapshot every 15s to simulate live camera streaming frames
  useEffect(() => {
    const interval = setInterval(() => {
      setImageTick((t) => t + 1);
      setLastRefreshed(Date.now());
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  if (!isOpen) return null;

  const currentCam =
    webcams.find((w) => w.id === activeCamId) || webcams[0];

  const handleShare = () => {
    if (!currentCam) return;
    const text = `[MILZ SENTRY RECON] Live Camera Feed: ${currentCam.title} (${currentCam.city}, ${currentCam.country})\nCoordinates: ${currentCam.coordinates[1].toFixed(4)}°N, ${currentCam.coordinates[0].toFixed(4)}°E\nTraffic Status: ${currentCam.trafficMetrics?.congestion || 'Active'} • Flow: ${currentCam.trafficMetrics?.flowRate || 40} veh/min`;
    onShareIntel(currentCam.title, text, currentCam.playerUrl || window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLocateOnMap = () => {
    if (currentCam) {
      onFlyTo(currentCam.coordinates, 12);
      onClose();
    }
  };

  const getCongestionColor = (c?: string) => {
    switch (c) {
      case 'Gridlock':
      case 'Heavy':
        return 'text-red-400 bg-red-950 border-red-500/50';
      case 'Moderate':
        return 'text-amber-400 bg-amber-950 border-amber-500/50';
      case 'Low':
      default:
        return 'text-emerald-400 bg-emerald-950 border-emerald-500/50';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-sm pointer-events-auto">
      <div
        className={`bg-slate-900/95 border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans backdrop-blur-2xl transition-all duration-200 ${
          isMaximized ? 'w-full h-full max-w-none' : 'w-full max-w-5xl h-[88vh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950/90 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-950 border border-cyan-500/40 text-cyan-400">
              <Video size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-100 font-mono-hud uppercase tracking-wider">
                  Traffic & Strategic Surveillance Webcams
                </h3>
                <span className="flex items-center gap-1 text-[10px] font-mono-hud bg-emerald-950 text-emerald-400 border border-emerald-500/40 px-1.5 py-0.2 rounded font-bold">
                  <Radio size={10} className="animate-pulse" /> FEED CONNECTED
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono-hud">
                Global High-Precision Traffic Density & Chokepoint Optics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setImageTick((t) => t + 1)}
              title="Refresh Stream Snapshot"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <RefreshCw size={15} />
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

        {/* Window Main Layout: Left Stream + Metrics, Right Camera List */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Main Stream Player & Telemetry Viewport (Left) */}
          <div className="flex-1 flex flex-col overflow-y-auto p-4 gap-4 bg-slate-950/40 border-b lg:border-b-0 lg:border-r border-slate-800/90">
            {currentCam ? (
              <>
                {/* Live Stream / Camera Viewport */}
                <div className="relative aspect-video w-full rounded-2xl bg-black overflow-hidden border border-slate-700/80 shadow-2xl group">
                  {/* Live Video Embed or High-Res Stream View */}
                  <img
                    src={`${currentCam.thumbnail}?v=${imageTick}`}
                    alt={currentCam.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-500"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        'https://images.unsplash.com/photo-1506521781263-d8422e82f27a?w=800&auto=format&fit=crop&q=80';
                    }}
                  />

                  {/* Optical HUD Overlay */}
                  <div className="absolute inset-0 pointer-events-none border border-cyan-500/20 m-2 rounded-xl flex flex-col justify-between p-3">
                    {/* Top Overlay Bar */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 bg-slate-950/80 backdrop-blur-md border border-slate-700/80 px-2.5 py-1 rounded-lg font-mono-hud text-[11px]">
                        <span className="w-2 h-2 rounded-full bg-red-500 animate-ping"></span>
                        <span className="text-red-400 font-bold">REC ● LIVE</span>
                        <span className="text-slate-400">|</span>
                        <span className="text-slate-200">{currentCam.city.toUpperCase()}</span>
                      </div>

                      <div className="bg-slate-950/80 backdrop-blur-md border border-slate-700/80 px-2.5 py-1 rounded-lg font-mono-hud text-[10px] text-slate-300">
                        FEED ID: {currentCam.id.toUpperCase()}
                      </div>
                    </div>

                    {/* Reticle in center */}
                    <div className="self-center flex items-center justify-center opacity-30">
                      <div className="w-10 h-10 border border-cyan-400 rounded-full flex items-center justify-center">
                        <div className="w-2 h-2 bg-cyan-400 rounded-full"></div>
                      </div>
                    </div>

                    {/* Bottom Overlay Bar */}
                    <div className="flex items-center justify-between font-mono-hud text-[10px] bg-slate-950/80 backdrop-blur-md border border-slate-700/80 px-3 py-1 rounded-lg text-slate-300">
                      <div className="flex items-center gap-2">
                        <MapPin size={11} className="text-cyan-400" />
                        <span>
                          LAT {currentCam.coordinates[1].toFixed(4)}° • LON{' '}
                          {currentCam.coordinates[0].toFixed(4)}°
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400">
                        <Eye size={11} className="text-cyan-400" />
                        <span>{(currentCam.viewCount || 2400).toLocaleString()} SPECTATORS</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Camera Title & Action Controls */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-950/80 border border-slate-800 p-3.5 rounded-xl">
                  <div>
                    <h4 className="text-base font-bold text-slate-100 flex items-center gap-2">
                      <span>{currentCam.title}</span>
                      <span className="text-xs font-mono-hud text-slate-400 font-normal">
                        ({currentCam.city}, {currentCam.country})
                      </span>
                    </h4>
                    <p className="text-xs text-slate-400 font-mono-hud mt-0.5">
                      Optical surveillance sensor • Auto-sync cycle: 15s
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto font-mono-hud text-xs">
                    <button
                      onClick={handleShare}
                      className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check size={13} className="text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Share2 size={13} />
                          <span>Share Feed</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={handleLocateOnMap}
                      className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl shadow-lg shadow-cyan-600/30 transition-all"
                    >
                      <Crosshair size={14} />
                      <span>Locate on Map</span>
                    </button>
                  </div>
                </div>

                {/* Live Traffic & Environmental Telemetry Matrix */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-hud">
                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col justify-between">
                    <div className="flex items-center justify-between text-slate-400 text-[10px]">
                      <span>TRAFFIC CONGESTION</span>
                      <Car size={13} className="text-amber-400" />
                    </div>
                    <div className="mt-1">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded border uppercase ${getCongestionColor(
                          currentCam.trafficMetrics?.congestion
                        )}`}
                      >
                        {currentCam.trafficMetrics?.congestion || 'Moderate'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      Lanes: {currentCam.trafficMetrics?.laneCount || 4} Total
                    </div>
                  </div>

                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col justify-between">
                    <div className="flex items-center justify-between text-slate-400 text-[10px]">
                      <span>VEHICLE FLOW RATE</span>
                      <Activity size={13} className="text-cyan-400" />
                    </div>
                    <div className="text-lg font-bold text-cyan-300 mt-0.5">
                      {currentCam.trafficMetrics?.flowRate || 42}{' '}
                      <span className="text-xs font-normal text-slate-400">veh/min</span>
                    </div>
                    <div className="text-[10px] text-slate-400">Throughput Density</div>
                  </div>

                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col justify-between">
                    <div className="flex items-center justify-between text-slate-400 text-[10px]">
                      <span>AVERAGE SPEED</span>
                      <Gauge size={13} className="text-emerald-400" />
                    </div>
                    <div className="text-lg font-bold text-emerald-300 mt-0.5">
                      {currentCam.trafficMetrics?.avgSpeedKmh || 45}{' '}
                      <span className="text-xs font-normal text-slate-400">km/h</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      ≈ {((currentCam.trafficMetrics?.avgSpeedKmh || 45) * 0.621371).toFixed(0)} mph
                    </div>
                  </div>

                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col justify-between">
                    <div className="flex items-center justify-between text-slate-400 text-[10px]">
                      <span>SITE VISIBILITY</span>
                      <Wind size={13} className="text-sky-400" />
                    </div>
                    <div className="text-lg font-bold text-sky-300 mt-0.5">
                      {currentCam.trafficMetrics?.visibilityKm || 12.0}{' '}
                      <span className="text-xs font-normal text-slate-400">km</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {currentCam.trafficMetrics?.surfaceCondition || 'Optimal Surface'}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 font-mono-hud">
                <Video className="w-8 h-8 text-slate-600 mb-2 animate-pulse" />
                <span>SELECT A CAMERA FEED FROM THE GRID</span>
              </div>
            )}
          </div>

          {/* Strategic Camera Selector List (Right Column) */}
          <div className="w-full lg:w-80 flex flex-col bg-slate-950/80 shrink-0 overflow-hidden font-mono-hud text-xs">
            <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                Live Camera Grid ({webcams.length})
              </span>
              <span className="text-[10px] text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-500/30">
                ACTIVE
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
              {webcams.map((cam) => {
                const isActive = cam.id === activeCamId;
                return (
                  <div
                    key={cam.id}
                    onClick={() => {
                      setActiveCamId(cam.id);
                      onSelectCam?.(cam.id);
                    }}
                    className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                      isActive
                        ? 'bg-cyan-950/70 border-cyan-400/80 shadow-md shadow-cyan-950/50'
                        : 'bg-slate-900/60 border-slate-800/80 hover:bg-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className="relative w-16 h-12 rounded-lg bg-slate-800 overflow-hidden shrink-0">
                      <img
                        src={cam.thumbnail}
                        alt={cam.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src =
                            'https://images.unsplash.com/photo-1506521781263-d8422e82f27a?w=400&auto=format&fit=crop&q=80';
                        }}
                      />
                      <span className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    </div>

                    {/* Metadata */}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">{cam.title}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {cam.city}, {cam.country}
                      </div>
                      <div className="text-[9px] text-cyan-400 flex items-center gap-1 mt-0.5">
                        <span>{cam.trafficMetrics?.congestion || 'Active'}</span>
                        <span>•</span>
                        <span>{cam.trafficMetrics?.flowRate || 40} v/m</span>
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
