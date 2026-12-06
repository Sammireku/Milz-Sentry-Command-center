import React, { useEffect, useState } from 'react';
import { X, ExternalLink, Clock, MapPin, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';
import { useSentryStore } from '../../store/useSentryStore';
import { DOMAIN_META, safeHref, type EventUpdateRecord, type UnifiedEvent } from '../../types/v2';

interface EventDrawerProps {
  eventId: string | null;
  onClose: () => void;
  onFlyTo: (coords: [number, number], zoom?: number) => void;
  onSelectRelated: (ev: UnifiedEvent) => void;
}

export const EventDrawer: React.FC<EventDrawerProps> = ({ eventId, onClose, onFlyTo, onSelectRelated }) => {
  const { sensitiveLayerEnabled, requestSensitiveToggle } = useSentryStore();
  const [loading, setLoading] = useState(false);
  const [event, setEvent] = useState<UnifiedEvent | null>(null);
  const [updates, setUpdates] = useState<EventUpdateRecord[]>([]);
  const [related, setRelated] = useState<UnifiedEvent[]>([]);
  const [mediaRevealed, setMediaRevealed] = useState(false);

  useEffect(() => {
    setMediaRevealed(false);
    if (!eventId) {
      setEvent(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await apiFetch<{ event: UnifiedEvent; updates: EventUpdateRecord[]; related: UnifiedEvent[] }>(
          `/api/events/${encodeURIComponent(eventId)}?includeSensitive=${sensitiveLayerEnabled}`
        );
        if (!cancelled) {
          setEvent(res.event);
          setUpdates(res.updates || []);
          setRelated(res.related || []);
        }
      } catch {
        if (!cancelled) setEvent(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, sensitiveLayerEnabled]);

  if (!eventId) return null;

  const meta = event ? DOMAIN_META[event.domain] : null;
  const mediaUrl = event?.raw?.thumbnailUrl || event?.raw?.urlToImage || event?.raw?.image;
  const isSensitive = event?.sensitivity === 'sensitive';

  return (
    <div className="fixed inset-y-0 right-0 w-full sm:w-[440px] bg-slate-950 border-l border-slate-800 shadow-2xl z-40 flex flex-col">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <div className="text-xs font-medium text-slate-300">
          {meta ? `${meta.label} · ${event?.source}` : 'Event Details'}
        </div>
        <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {loading && <div className="text-xs text-slate-400">Loading event timeline...</div>}

        {!loading && event && (
          <>
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono-hud tabular-nums text-slate-400">
                <span className="text-amber-400 font-semibold">Severity {event.severity}/100</span>
                <span>·</span>
                <span>{event.type}</span>
                <span>·</span>
                <span>{new Date(event.updated_at).toLocaleString()}</span>
              </div>
              <h2 className="text-base font-semibold text-slate-100 leading-snug">{event.title}</h2>
              <p className="text-sm text-slate-300 leading-relaxed">{event.summary}</p>
            </div>

            {/* Alternative Medicine Evidence Level Callout (Phase 5) */}
            {event.raw?.evidenceLevel && (
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs space-y-1">
                <div className="text-slate-400">Research Evidence Grade</div>
                <div className="font-semibold text-violet-300">{String(event.raw.evidenceLevel)}</div>
              </div>
            )}

            {/* Blurred Media for Sensitive Items */}
            {mediaUrl && (
              <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                <img
                  src={safeHref(String(mediaUrl))}
                  referrerPolicy="no-referrer"
                  alt={event.title}
                  className={`w-full h-44 object-cover transition-all ${
                    isSensitive && !mediaRevealed ? 'blur-xl scale-105' : ''
                  }`}
                />
                {isSensitive && !mediaRevealed && (
                  <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center p-4 text-center gap-2">
                    <EyeOff size={18} className="text-amber-400" />
                    <span className="text-xs text-slate-200">Sensitive media blurred by default</span>
                    <button
                      onClick={() => {
                        if (!sensitiveLayerEnabled) requestSensitiveToggle(true);
                        else setMediaRevealed(true);
                      }}
                      className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-100 flex items-center gap-1.5"
                    >
                      <Eye size={13} />
                      <span>Click to Reveal</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {event.lat !== null && event.lng !== null && (
                <button
                  onClick={() => onFlyTo([event.lng!, event.lat!], 8)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
                >
                  <MapPin size={13} />
                  <span>Center on Map</span>
                </button>
              )}
              <a
                href={safeHref(event.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 text-slate-200 text-xs hover:bg-slate-700"
              >
                <ExternalLink size={13} />
                <span>Original Source</span>
              </a>
            </div>

            {/* Timeline of Updates */}
            <section className="space-y-2 pt-3 border-t border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Clock size={13} />
                <span>Timeline of Updates ({updates.length})</span>
              </div>
              <div className="space-y-2">
                {updates.map((u) => (
                  <div key={u.id} className="p-2.5 rounded bg-slate-900 border border-slate-800/80 text-xs space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-hud text-slate-400">
                      <span>{new Date(u.recorded_at).toLocaleString()}</span>
                      <span className="text-amber-400">Sev {u.severity}</span>
                    </div>
                    <div className="text-slate-300">{u.summary}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* Related Events */}
            {related.length > 0 && (
              <section className="space-y-2 pt-3 border-t border-slate-800">
                <div className="text-xs font-medium text-slate-300">Related Domain Events</div>
                <div className="space-y-1.5">
                  {related.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => onSelectRelated(r)}
                      className="w-full text-left p-2 rounded bg-slate-900/60 hover:bg-slate-900 border border-slate-800/70 text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                        <span>{r.source}</span>
                        <span className="font-mono-hud text-amber-400">Sev {r.severity}</span>
                      </div>
                      <div className="text-slate-200 truncate">{r.title}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
