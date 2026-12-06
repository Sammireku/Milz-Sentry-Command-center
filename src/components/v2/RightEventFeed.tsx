import React, { useState } from 'react';
import { ChevronUp, ChevronDown, MapPin, EyeOff } from 'lucide-react';
import { DOMAIN_META, type UnifiedEvent } from '../../types/v2';

interface RightEventFeedProps {
  events: UnifiedEvent[];
  loading: boolean;
  onSelectEvent: (ev: UnifiedEvent) => void;
}

function severityTextColor(sev: number): string {
  if (sev >= 75) return 'text-rose-400';
  if (sev >= 55) return 'text-amber-400';
  if (sev >= 35) return 'text-sky-400';
  return 'text-slate-400';
}

function formatAge(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const h = Math.round(diffMin / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

const FeedList: React.FC<{ events: UnifiedEvent[]; loading: boolean; onSelectEvent: (ev: UnifiedEvent) => void }> = ({
  events,
  loading,
  onSelectEvent,
}) => {
  if (loading && events.length === 0) {
    return <div className="p-4 text-xs text-slate-400">Loading telemetry feed...</div>;
  }
  if (events.length === 0) {
    return (
      <div className="p-4 text-xs text-slate-400">
        No events match the active layers, time window, and severity filters.
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800/80">
      {events.map((ev) => {
        const meta = DOMAIN_META[ev.domain];
        return (
          <button
            key={ev.id}
            onClick={() => onSelectEvent(ev)}
            className="w-full text-left px-3 py-2.5 hover:bg-slate-900/90 transition-colors block"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
              <div className="flex items-center gap-1.5 text-slate-400 truncate">
                <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: meta?.colorHex || '#38bdf8' }} />
                <span>{meta?.short || ev.domain}</span>
                <span>·</span>
                <span className="truncate">{ev.source}</span>
                {ev.sensitivity === 'sensitive' && (
                  <>
                    <span>·</span>
                    <span className="text-amber-400 flex items-center gap-0.5">
                      <EyeOff size={10} />
                      Sensitive
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono-hud tabular-nums">
                <span className={`font-semibold ${severityTextColor(ev.severity)}`}>Sev {ev.severity}</span>
                <span className="text-slate-500">{formatAge(ev.updated_at)}</span>
              </div>
            </div>

            <div className="text-xs font-medium text-slate-100 line-clamp-2 leading-snug">{ev.title}</div>

            {ev.lat !== null && ev.lng !== null && (
              <div className="mt-1 flex items-center gap-1 text-[11px] font-mono-hud text-slate-500">
                <MapPin size={10} />
                <span>
                  {ev.lat.toFixed(2)}, {ev.lng.toFixed(2)}
                </span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
};

export const RightEventFeed: React.FC<RightEventFeedProps> = ({ events, loading, onSelectEvent }) => {
  const [mobileHeight, setMobileHeight] = useState<'collapsed' | 'half' | 'full'>('collapsed');

  const cycleSheet = () => {
    setMobileHeight((cur) => (cur === 'collapsed' ? 'half' : cur === 'half' ? 'full' : 'collapsed'));
  };

  return (
    <>
      {/* Desktop Right Rail */}
      <aside className="hidden lg:flex flex-col w-80 xl:w-96 shrink-0 bg-slate-950 border-l border-slate-800 h-full overflow-hidden">
        <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">Unified Event Feed</span>
          <span className="text-[11px] font-mono-hud tabular-nums text-slate-400">
            {events.length} events
          </span>
        </div>
        <div className="flex-1 overflow-y-auto">
          <FeedList events={events} loading={loading} onSelectEvent={onSelectEvent} />
        </div>
      </aside>

      {/* Mobile Draggable/Expandable Bottom Sheet */}
      <div
        className={`lg:hidden fixed left-0 right-0 bottom-8 z-25 bg-slate-950/95 backdrop-blur-md border-t border-slate-700 rounded-t-xl transition-all duration-200 flex flex-col ${
          mobileHeight === 'collapsed' ? 'h-11' : mobileHeight === 'half' ? 'h-[45vh]' : 'h-[78vh]'
        }`}
      >
        <button
          onClick={cycleSheet}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-slate-200 shrink-0"
        >
          <span>Event Feed ({events.length})</span>
          {mobileHeight === 'full' ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        {mobileHeight !== 'collapsed' && (
          <div className="flex-1 overflow-y-auto border-t border-slate-800">
            <FeedList events={events} loading={loading} onSelectEvent={onSelectEvent} />
          </div>
        )}
      </div>
    </>
  );
};
