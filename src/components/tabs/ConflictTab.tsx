import React, { useState } from 'react';
import { Bell, Plus, Trash2, MapPin, ExternalLink } from 'lucide-react';
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { apiFetch } from '../../utils/apiClient';
import { useSentryStore } from '../../store/useSentryStore';
import { safeHref, type EventDomain, type UnifiedEvent, type WatchlistRule, type AlertLogRecord } from '../../types/v2';

export const ConflictTab: React.FC<{ onSelectEvent: (ev: UnifiedEvent) => void }> = ({ onSelectEvent }) => {
  const { events, watchlists, setWatchlists, alerts, sessionUser } = useSentryStore();
  const conflictEvents = events.filter((e) => e.domain === 'conflict');

  const [name, setName] = useState('');
  const [keywords, setKeywords] = useState('');
  const [minSeverity, setMinSeverity] = useState(65);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCreateWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sessionUser) return;
    setSaving(true);
    try {
      const kwList = keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 20);
      const res = await apiFetch<{ watchlist: WatchlistRule }>('/api/watchlists', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          domains: ['conflict', 'hazards'] as EventDomain[],
          keywords: kwList,
          tickers: [],
          minSeverity,
          telegramChatId: telegramChatId.trim() || undefined,
        }),
      });

      // Mirror rule to Firestore scoped to owner
      const wl = res.watchlist;
      try {
        await setDoc(doc(db, 'watchlists', wl.id), {
          ownerId: sessionUser.uid,
          name: wl.name,
          domains: wl.domains,
          keywords: wl.keywords,
          tickers: wl.tickers,
          minSeverity: wl.min_severity,
          telegramChatId: wl.telegram_chat_id || '',
          enabled: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.WRITE, `watchlists/${wl.id}`);
      }

      setWatchlists([wl, ...watchlists]);
      setName('');
      setKeywords('');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWatchlist = async (id: string) => {
    await apiFetch(`/api/watchlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
    try {
      await deleteDoc(doc(db, 'watchlists', id));
    } catch {
      // ignore if only in sqlite
    }
    setWatchlists(watchlists.filter((w) => w.id !== id));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-6">
      <div className="border-b border-slate-800 pb-3">
        <h2 className="text-lg font-semibold text-slate-100">Security, Conflict & Sanctions Watch</h2>
        <p className="text-xs text-slate-400">
          GDELT, UCDP, ReliefWeb, OFAC, and OpenSanctions unified feed with automated Telegram watchlist alerts
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Conflict & Sanctions Stream */}
        <div className="lg:col-span-2 bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs font-medium text-slate-200">
            <span>Active Security & Sanctions Events</span>
            <span className="font-mono-hud tabular-nums text-slate-400">{conflictEvents.length} items</span>
          </div>
          {conflictEvents.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">No conflict or sanctions events in the selected time window.</div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[620px] overflow-y-auto">
              {conflictEvents.map((ev) => (
                <div key={ev.id} className="p-3.5 hover:bg-slate-900 flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono-hud">
                      <span className="text-rose-400 font-semibold">Sev {ev.severity}</span>
                      <span>·</span>
                      <span>{ev.source}</span>
                      <span>·</span>
                      <span>{new Date(ev.updated_at).toLocaleString()}</span>
                    </div>
                    <button
                      onClick={() => onSelectEvent(ev)}
                      className="text-sm font-medium text-slate-100 hover:text-sky-300 text-left block"
                    >
                      {ev.title}
                    </button>
                    <p className="text-xs text-slate-400 line-clamp-2">{ev.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.lat !== null && ev.lng !== null && (
                      <button
                        onClick={() => onSelectEvent(ev)}
                        title="Inspect & Locate"
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                      >
                        <MapPin size={13} />
                      </button>
                    )}
                    <a
                      href={safeHref(ev.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Watchlists & Telegram Alert Rules */}
        <div className="space-y-4">
          <form onSubmit={handleCreateWatchlist} className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
              <Bell size={15} className="text-sky-400" />
              <span>Create Watchlist Alert Rule</span>
            </div>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rule name (e.g. Red Sea Chokepoint)"
              required
              className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100"
            />
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Keywords (comma-separated)"
              className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Min Severity</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minSeverity}
                  onChange={(e) => setMinSeverity(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs font-mono-hud text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Telegram Chat ID</label>
                <input
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs font-mono-hud text-slate-100"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
            >
              <Plus size={14} />
              <span>{saving ? 'Saving...' : 'Save Watchlist Rule'}</span>
            </button>
          </form>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-200">Active Watchlists ({watchlists.length})</h3>
            {watchlists.length === 0 ? (
              <p className="text-xs text-slate-500">No watchlist rules configured yet.</p>
            ) : (
              <div className="space-y-2">
                {watchlists.map((w) => (
                  <div key={w.id} className="p-2.5 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-200 truncate">{w.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono-hud truncate">
                        Sev ≥ {w.min_severity} {w.keywords.length > 0 ? `· ${w.keywords.join(', ')}` : ''}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteWatchlist(w.id)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Recent Triggered Alerts ({alerts.length})</h3>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No alerts fired yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {alerts.slice(0, 12).map((a: AlertLogRecord) => (
                  <div key={a.id} className="text-[11px] text-slate-300 border-b border-slate-800/60 pb-1.5">
                    <div className="flex justify-between font-mono-hud text-slate-400">
                      <span>{a.channel} · {a.status}</span>
                      <span>Sev {a.severity}</span>
                    </div>
                    <div className="truncate text-slate-200">{a.event_title}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
