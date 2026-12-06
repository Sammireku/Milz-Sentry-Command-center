import React from 'react';
import { DOMAIN_META, type UnifiedEvent } from '../../types/v2';

interface BottomTickerProps {
  events: UnifiedEvent[];
  onSelectEvent: (ev: UnifiedEvent) => void;
}

export const BottomTicker: React.FC<BottomTickerProps> = ({ events, onSelectEvent }) => {
  const headlines = events.filter((e) => e.severity >= 45).slice(0, 12);

  return (
    <footer className="w-full h-8 bg-slate-950 border-t border-slate-800 px-3 flex items-center gap-3 overflow-x-auto text-[11px] shrink-0 z-30">
      <span className="text-rose-400 font-semibold whitespace-nowrap shrink-0">High Severity</span>
      <span className="text-slate-700">|</span>
      {headlines.length === 0 ? (
        <span className="text-slate-500">Synchronizing live high-severity feeds...</span>
      ) : (
        <div className="flex items-center gap-5 whitespace-nowrap">
          {headlines.map((ev) => (
            <button
              key={ev.id}
              onClick={() => onSelectEvent(ev)}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-sky-300 transition-colors"
            >
              <span className="font-mono-hud tabular-nums text-amber-400">[{ev.severity}]</span>
              <span className="text-slate-500">{DOMAIN_META[ev.domain]?.short}</span>
              <span className="max-w-[260px] truncate">{ev.title}</span>
            </button>
          ))}
        </div>
      )}
    </footer>
  );
};
