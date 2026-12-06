import React, { useState } from 'react';
import { Search, ShieldCheck, Video, ExternalLink, Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';
import { useSentryStore } from '../../store/useSentryStore';
import { safeHref } from '../../types/v2';

export const LookupTab: React.FC = () => {
  const { events, sessionUser } = useSentryStore();
  const [kind, setKind] = useState<'ip' | 'domain' | 'url' | 'phone_validate'>('domain');
  const [target, setTarget] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [footprintTarget, setFootprintTarget] = useState(sessionUser?.email || '');
  const [footprintLoading, setFootprintLoading] = useState(false);
  const [footprintResult, setFootprintResult] = useState<any>(null);
  const [footprintError, setFootprintError] = useState<string | null>(null);

  const camEvents = events.filter((e) => e.domain === 'infrastructure' && e.type === 'webcam');

  const handleInfraLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await apiFetch('/api/lookup/infra', {
        method: 'POST',
        body: JSON.stringify({ kind, target: target.trim() }),
      });
      setLookupResult(res);
    } catch (err: any) {
      setLookupError(err?.message || 'Lookup failed');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleFootprintCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!footprintTarget.trim()) return;
    setFootprintLoading(true);
    setFootprintError(null);
    setFootprintResult(null);
    try {
      const res = await apiFetch('/api/lookup/footprint', {
        method: 'POST',
        body: JSON.stringify({ target: footprintTarget.trim() }),
      });
      setFootprintResult(res);
    } catch (err: any) {
      setFootprintError(err?.message || 'Footprint check failed');
    } finally {
      setFootprintLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-6">
      <div className="border-b border-slate-800 pb-3">
        <h2 className="text-lg font-semibold text-slate-100">Infrastructure Lookup, Footprint Check & Public Cams</h2>
        <p className="text-xs text-slate-400">
          Technical infrastructure & reverse reconnaissance only (OsintCat, Reverse DNS PTR, RDAP, crt.sh, Shodan InternetDB, urlscan.io, VirusTotal). Person-identity lookups are strictly disabled.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Infrastructure Lookup */}
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-4">
          <h3 className="text-sm font-medium text-slate-100 flex items-center gap-2">
            <Search size={15} className="text-sky-400" />
            <span>Infrastructure Intelligence</span>
          </h3>

          <form onSubmit={handleInfraLookup} className="space-y-3">
            <div className="flex items-center gap-2">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as any)}
                className="px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="domain">Domain (OsintCat DNS / RDAP / crt.sh / urlscan)</option>
                <option value="ip">IP Reverse Lookup (OsintCat IP / PTR / Shodan / RDAP)</option>
                <option value="url">URL Scan (OsintCat DNS / urlscan / VirusTotal)</option>
                <option value="phone_validate">Phone Line Validation (Carrier / Type Only)</option>
              </select>
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={kind === 'ip' ? '8.8.8.8' : kind === 'phone_validate' ? '+14155550100' : 'example.org'}
                className="flex-1 px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs font-mono-hud text-slate-100"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="px-4 py-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {lookupLoading && <Loader2 size={13} className="animate-spin" />}
                <span>Inspect</span>
              </button>
            </div>
          </form>

          {lookupError && <div className="p-3 rounded bg-rose-950/60 border border-rose-800 text-xs text-rose-200">{lookupError}</div>}
          {lookupResult && (
            <pre className="p-3 rounded bg-slate-950 border border-slate-800 text-[11px] font-mono-hud text-slate-300 max-h-72 overflow-auto">
              {JSON.stringify(lookupResult, null, 2)}
            </pre>
          )}
        </div>

        {/* Team Footprint Breach Check */}
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-4">
          <h3 className="text-sm font-medium text-slate-100 flex items-center gap-2">
            <ShieldCheck size={15} className="text-emerald-400" />
            <span>Own Email & Team Domain Breach Check (OsintCat / HIBP)</span>
          </h3>
          <p className="text-xs text-slate-400">
            Restricted to your signed-in address (<code className="text-slate-300">{sessionUser?.email}</code>) or configured <code className="text-slate-300">TEAM_DOMAIN</code>.
          </p>

          <form onSubmit={handleFootprintCheck} className="flex items-center gap-2">
            <input
              value={footprintTarget}
              onChange={(e) => setFootprintTarget(e.target.value)}
              placeholder="Your email or team domain"
              className="flex-1 px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs font-mono-hud text-slate-100"
            />
            <button
              type="submit"
              disabled={footprintLoading}
              className="px-4 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {footprintLoading && <Loader2 size={13} className="animate-spin" />}
              <span>Check</span>
            </button>
          </form>

          {footprintError && <div className="p-3 rounded bg-rose-950/60 border border-rose-800 text-xs text-rose-200">{footprintError}</div>}
          {footprintResult && (
            <div className="space-y-2">
              {footprintResult.note && <div className="text-xs text-amber-300">{footprintResult.note}</div>}
              <div className="text-xs text-slate-300">
                Breaches matched: <span className="font-mono-hud font-semibold">{footprintResult.breaches?.length ?? 0}</span>
              </div>
              {footprintResult.breaches?.length > 0 && (
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {footprintResult.breaches.map((b: any) => (
                    <div key={b.Name} className="p-2.5 rounded bg-slate-950 border border-slate-800 text-xs">
                      <div className="font-medium text-slate-100">{b.Title} ({b.BreachDate})</div>
                      <div className="text-slate-400 text-[11px]">{(b.DataClasses || []).join(', ')}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Official Public Cams */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-slate-100 flex items-center gap-2">
            <Video size={15} className="text-sky-400" />
            <span>Official Public Cameras (Windy / State DOT 511 / Explore.org / USGS)</span>
          </h3>
          <span className="text-xs text-slate-400 font-mono-hud">{camEvents.length} feeds</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {camEvents.map((cam) => {
            const embedUrl = cam.raw?.embedUrl as string | undefined;
            const thumb = cam.raw?.thumbnailUrl as string | undefined;
            return (
              <div key={cam.id} className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div className="h-44 bg-slate-950 flex items-center justify-center relative">
                  {embedUrl && embedUrl.includes('youtube-nocookie.com/embed') ? (
                    <iframe
                      src={safeHref(embedUrl)}
                      title={cam.title}
                      className="w-full h-full border-0"
                      allow="autoplay; encrypted-media"
                    />
                  ) : thumb ? (
                    <img
                      src={safeHref(thumb)}
                      referrerPolicy="no-referrer"
                      alt={cam.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-xs text-slate-500 p-4 text-center">{cam.raw?.provider || 'Official Public Feed'}</div>
                  )}
                </div>
                <div className="p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">{cam.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">{cam.summary}</div>
                  </div>
                  <a
                    href={safeHref(cam.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
                  >
                    <ExternalLink size={13} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
