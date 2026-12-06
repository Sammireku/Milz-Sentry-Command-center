import React, { useState } from 'react';
import { ShieldAlert, ExternalLink } from 'lucide-react';
import { useSentryStore } from '../../store/useSentryStore';
import { safeHref, type UnifiedEvent } from '../../types/v2';

export const CyberTab: React.FC<{ onSelectEvent: (ev: UnifiedEvent) => void }> = ({ onSelectEvent }) => {
  const { events } = useSentryStore();
  const [sourceFilter, setSourceFilter] = useState('all');
  const cyberEvents = events.filter((e) => e.domain === 'cyber');
  const filtered = cyberEvents.filter((e) => sourceFilter === 'all' || e.source === sourceFilter);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <ShieldAlert size={18} className="text-rose-400" />
            <span>Cyber Threat & Vulnerability Intelligence</span>
          </h2>
          <p className="text-xs text-slate-400">
            CISA KEV, NVD CVEs, ransomware.live victims, abuse.ch URLhaus, HIBP breaches, and security advisories
          </p>
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200"
        >
          <option value="all">All Sources ({cyberEvents.length})</option>
          <option value="cisa-kev">CISA KEV</option>
          <option value="nvd-cves">NVD CVEs</option>
          <option value="ransomware-live">ransomware.live</option>
          <option value="urlhaus-abusech">URLhaus</option>
          <option value="cyber-rss-hibp">Security RSS & HIBP</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6 rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
          Synchronizing cyber threat feeds...
        </div>
      ) : (
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800 bg-slate-900">
                <th className="px-4 py-2.5 font-medium">Severity</th>
                <th className="px-4 py-2.5 font-medium">Source / Type</th>
                <th className="px-4 py-2.5 font-medium">Title & Summary</th>
                <th className="px-4 py-2.5 text-right font-medium">Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-900/80">
                  <td className="px-4 py-2.5 font-mono-hud tabular-nums font-semibold text-rose-400 whitespace-nowrap">
                    {ev.severity}
                  </td>
                  <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                    {ev.source} · {ev.type}
                  </td>
                  <td className="px-4 py-2.5 max-w-xl">
                    <button
                      onClick={() => onSelectEvent(ev)}
                      className="font-medium text-slate-100 hover:text-sky-300 text-left block"
                    >
                      {ev.title}
                    </button>
                    <div className="text-slate-400 truncate mt-0.5">{ev.summary}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <a
                      href={safeHref(ev.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                    >
                      <span>Link</span>
                      <ExternalLink size={12} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
