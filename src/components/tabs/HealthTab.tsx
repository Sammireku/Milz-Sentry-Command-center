import React, { useState } from 'react';
import { ExternalLink, HeartPulse } from 'lucide-react';
import { useSentryStore } from '../../store/useSentryStore';
import { safeHref, type UnifiedEvent } from '../../types/v2';

export const HealthTab: React.FC<{ onSelectEvent: (ev: UnifiedEvent) => void }> = ({ onSelectEvent }) => {
  const { events } = useSentryStore();
  const [filter, setFilter] = useState<'all' | 'outbreaks' | 'recalls' | 'research'>('all');

  const healthEvents = events.filter((e) => e.domain === 'health');
  const filtered = healthEvents.filter((e) => {
    if (filter === 'all') return true;
    if (filter === 'outbreaks') return e.type === 'outbreak' || e.type === 'epidemiology' || e.type === 'public_health_advisory';
    if (filter === 'recalls') return e.type === 'fda_recall';
    return e.type === 'alternative_medicine_research' || e.type === 'clinical_trial';
  });

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <HeartPulse size={18} className="text-violet-400" />
            <span>Global Health, Biosecurity & Medical Research</span>
          </h2>
          <p className="text-xs text-slate-400">
            WHO DON, disease.sh, CDC/ECDC, openFDA recalls, PubMed, and ClinicalTrials.gov with evidence grading
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'outbreaks', label: 'Outbreaks' },
              { id: 'recalls', label: 'openFDA Recalls' },
              { id: 'research', label: 'Integrative & Trials' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded transition-colors ${
                filter === f.id ? 'bg-slate-800 text-violet-300 font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6 rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
          No health intelligence items match the selected filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((ev) => {
            const evidenceLevel = ev.raw?.evidenceLevel as string | undefined;
            return (
              <div key={ev.id} className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-hud text-slate-400">
                    <span>{ev.source} · {ev.type}</span>
                    <span className="text-amber-400">Sev {ev.severity}</span>
                  </div>
                  <button
                    onClick={() => onSelectEvent(ev)}
                    className="text-sm font-semibold text-slate-100 hover:text-sky-300 text-left"
                  >
                    {ev.title}
                  </button>
                  <p className="text-xs text-slate-400 line-clamp-3">{ev.summary}</p>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                  {evidenceLevel ? (
                    <span className="font-mono-hud text-[11px] text-violet-300">
                      Evidence: {evidenceLevel}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">{new Date(ev.updated_at).toLocaleDateString()}</span>
                  )}
                  <a
                    href={safeHref(ev.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                  >
                    <span>Primary Source</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
