import React, { useState } from 'react';
import { SelectedIntelItem } from '../types';
import {
  X,
  MapPin,
  ExternalLink,
  Copy,
  Check,
  ShieldAlert,
  Radio,
  Crosshair,
  Share2,
  Calendar,
  Layers,
  Sparkles,
  Video
} from 'lucide-react';

interface EventDetailModalProps {
  item: SelectedIntelItem | null;
  onClose: () => void;
  onFlyTo: (coords: [number, number], zoom?: number) => void;
  onShareIntel?: (title: string, text: string, url?: string) => void;
  onOpenWebcamWindow?: (camId?: string) => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({
  item,
  onClose,
  onFlyTo,
  onShareIntel,
  onOpenWebcamWindow
}) => {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  if (!item) return null;

  const [lon, lat] = item.coordinates;

  const handleCopyCoords = () => {
    navigator.clipboard.writeText(`${lat.toFixed(5)}, ${lon.toFixed(5)}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareBriefing = async () => {
    const formattedBriefing = `[MILZ SENTRY INTEL REPORT]\nTarget: ${item.title}\nClassification: ${item.severity || 'INFO'}\nSource: ${item.sourceName}\nCoordinates: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E\nTimestamp: ${item.timestamp ? new Date(item.timestamp).toUTCString() : new Date().toUTCString()}\n${item.details ? `Details: ${item.details}\n` : ''}${item.sourceUrl ? `Source: ${item.sourceUrl}` : ''}`;

    if (onShareIntel) {
      onShareIntel(item.title, formattedBriefing, item.sourceUrl);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Milz Sentry Intel: ${item.title}`,
          text: formattedBriefing,
          url: item.sourceUrl || window.location.href
        });
        setShared(true);
        setTimeout(() => setShared(false), 2000);
        return;
      } catch (e) {
        // Fallback to clipboard
      }
    }

    navigator.clipboard.writeText(formattedBriefing);
    setShared(true);
    setTimeout(() => setShared(false), 2500);
  };

  const getSeverityBadge = () => {
    switch (item.severity) {
      case 'CRITICAL':
        return 'bg-red-950 border-red-500 text-red-300';
      case 'HIGH':
        return 'bg-amber-950 border-amber-500 text-amber-300';
      case 'ELEVATED':
        return 'bg-yellow-950 border-yellow-500 text-yellow-300';
      case 'INFO':
      default:
        return 'bg-cyan-950 border-cyan-500 text-cyan-300';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm pointer-events-auto">
      <div
        className="w-full max-w-lg bg-slate-900/95 border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-950/80 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span
              className={`text-[10px] font-mono-hud font-bold px-2 py-0.5 rounded border uppercase ${getSeverityBadge()}`}
            >
              {item.severity || 'INTELLIGENCE REPORT'}
            </span>
            <span className="text-xs text-slate-400 font-mono-hud uppercase truncate max-w-[200px]">
              {item.sourceName}
            </span>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 flex flex-col gap-4 overflow-y-auto max-h-[75vh]">
          {/* Title & Subtitle */}
          <div>
            <h3 className="text-lg font-bold text-slate-100">{item.title}</h3>
            {item.subtitle && (
              <p className="text-xs text-slate-400 mt-1 font-mono-hud">{item.subtitle}</p>
            )}
          </div>

          {/* Coordinates & Timestamp Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-950/70 border border-slate-800 rounded-xl font-mono-hud text-xs">
            <div className="flex items-center gap-1.5 text-cyan-300">
              <MapPin size={14} />
              <span>
                LAT {lat.toFixed(4)}° • LON {lon.toFixed(4)}°
              </span>
            </div>
            {item.timestamp && (
              <div className="flex items-center gap-1.5 text-slate-400">
                <Calendar size={13} />
                <span>{new Date(item.timestamp).toUTCString()}</span>
              </div>
            )}
          </div>

          {/* Key Metrics Table */}
          {item.metrics && Object.keys(item.metrics).length > 0 && (
            <div className="grid grid-cols-2 gap-2 font-mono-hud">
              {Object.entries(item.metrics).map(([key, val]) => (
                <div
                  key={key}
                  className="p-2.5 bg-slate-950/50 border border-slate-800/80 rounded-xl"
                >
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider">{key}</div>
                  <div className="text-sm font-semibold text-slate-200 mt-0.5 truncate">
                    {String(val)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Detailed Narrative */}
          {item.details && (
            <div className="p-3 bg-slate-950/50 border border-slate-800 rounded-xl text-xs text-slate-300 leading-relaxed">
              <div className="text-[10px] font-mono-hud text-slate-400 uppercase mb-1 font-semibold">
                TACTICAL ASSESSMENT & CONTEXT
              </div>
              <p>{item.details}</p>
            </div>
          )}

          {/* Special Webcam Link Action if item is a webcam */}
          {item.type === 'webcam' && (
            <button
              onClick={() => {
                onOpenWebcamWindow?.(item.id);
                onClose();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 font-mono-hud text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <Video size={15} />
              <span>LAUNCH LIVE STREAM VIEWER & TRAFFIC TELEMETRY</span>
            </button>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="flex flex-wrap items-center justify-between px-5 py-3.5 bg-slate-950/80 border-t border-slate-800 font-mono-hud text-xs gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleShareBriefing}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 rounded-xl transition-colors font-semibold"
            >
              {shared ? <Check size={13} className="text-emerald-400" /> : <Share2 size={13} />}
              <span>{shared ? 'Intel Shared!' : 'Share Intel'}</span>
            </button>

            <button
              onClick={handleCopyCoords}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'GPS'}</span>
            </button>

            {item.sourceUrl && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors"
              >
                <ExternalLink size={13} />
                <span className="hidden sm:inline">Source</span>
              </a>
            )}
          </div>

          <button
            onClick={() => {
              onFlyTo(item.coordinates, 9);
              onClose();
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl shadow-lg shadow-cyan-600/30 transition-all"
          >
            <Crosshair size={14} />
            <span>Center Camera</span>
          </button>
        </div>
      </div>
    </div>
  );
};
