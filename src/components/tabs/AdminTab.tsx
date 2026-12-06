import React, { useEffect, useState } from 'react';
import { RefreshCw, UserPlus, Trash2, Activity } from 'lucide-react';
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db, emailToInviteId, handleFirestoreError, OperationType } from '../../firebase';
import { apiFetch } from '../../utils/apiClient';
import { useSentryStore } from '../../store/useSentryStore';

export const AdminTab: React.FC = () => {
  const { sourceHealth, setSourceHealth, sessionUser, latestBrief, setLatestBrief } = useSentryStore();
  const [invites, setInvites] = useState<any[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'analyst' | 'admin'>('analyst');
  const [refreshingSource, setRefreshingSource] = useState<string | null>(null);
  const [sseClients, setSseClients] = useState(0);
  const [uptimeSec, setUptimeSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = sessionUser?.role === 'admin';

  const loadHealth = async () => {
    try {
      const res = await apiFetch<{ sources: any[]; sseClients: number; uptimeSec: number }>('/api/admin/health');
      setSourceHealth(res.sources || []);
      setSseClients(res.sseClients || 0);
      setUptimeSec(res.uptimeSec || 0);
      if (isAdmin) {
        const inv = await apiFetch<{ invites: any[] }>('/api/admin/invites');
        setInvites(inv.invites || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load admin telemetry');
    }
  };

  useEffect(() => {
    loadHealth();
  }, [isAdmin]);

  const handleManualRefresh = async (source: string) => {
    setRefreshingSource(source);
    try {
      await apiFetch(`/api/admin/refresh/${encodeURIComponent(source)}`, { method: 'POST' });
      await loadHealth();
    } catch (err: any) {
      setError(err?.message || 'Refresh failed');
    } finally {
      setRefreshingSource(null);
    }
  };

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !sessionUser) return;
    setError(null);
    try {
      const cleanEmail = newEmail.trim().toLowerCase();
      const res = await apiFetch<{ invites: any[] }>('/api/admin/invites', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, role: newRole, active: true }),
      });
      setInvites(res.invites || []);

      const inviteId = emailToInviteId(cleanEmail);
      try {
        await setDoc(doc(db, 'invites', inviteId), {
          email: cleanEmail,
          role: newRole,
          invitedBy: sessionUser.uid,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.WRITE, `invites/${inviteId}`);
      }
      setNewEmail('');
    } catch (err: any) {
      setError(err?.message || 'Failed to add invite');
    }
  };

  const handleRemoveInvite = async (email: string) => {
    try {
      const res = await apiFetch<{ invites: any[] }>(`/api/admin/invites/${encodeURIComponent(email)}`, {
        method: 'DELETE',
      });
      setInvites(res.invites || []);
      await deleteDoc(doc(db, 'invites', emailToInviteId(email))).catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Failed to remove invite');
    }
  };

  const handleRegenerateBrief = async () => {
    setError(null);
    try {
      const res = await apiFetch<{ brief: any }>('/api/briefs/generate', { method: 'POST' });
      if (res.brief) setLatestBrief(res.brief);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate daily brief');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 p-4 lg:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Activity size={18} className="text-sky-400" />
            <span>Ingestion Health & Team Administration</span>
          </h2>
          <p className="text-xs text-slate-400 font-mono-hud tabular-nums">
            Route: /admin/health · Active SSE Streams: {sseClients} · Server Uptime: {uptimeSec}s
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleRegenerateBrief}
            className="px-3 py-1.5 rounded bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs text-slate-200"
          >
            Generate Daily Brief
          </button>
          <button
            onClick={loadHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
          >
            <RefreshCw size={13} />
            <span>Refresh Health</span>
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded bg-rose-950/60 border border-rose-800 text-xs text-rose-200">{error}</div>}

      {/* Source Health Table */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 text-xs font-semibold text-slate-200">
          Worker Source Health ({sourceHealth.length} feeds)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800 bg-slate-900">
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">Phase / Domain</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Latency</th>
                <th className="px-4 py-2.5 text-right font-medium">Items</th>
                <th className="px-4 py-2.5 font-medium">Last Success / Error</th>
                {isAdmin && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sourceHealth.map((s) => (
                <tr key={s.source} className="hover:bg-slate-900/70">
                  <td className="px-4 py-2 font-mono-hud text-slate-100 whitespace-nowrap">{s.source}</td>
                  <td className="px-4 py-2 text-slate-400 whitespace-nowrap">
                    P{s.phase} · {s.domain}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap font-medium">
                    <span
                      className={
                        s.status === 'ok'
                          ? 'text-emerald-400'
                          : s.status === 'degraded'
                            ? 'text-amber-400'
                            : s.status === 'error'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                      }
                    >
                      {s.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right font-mono-hud tabular-nums text-slate-300">
                    {s.latency_ms != null ? `${s.latency_ms}ms` : '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono-hud tabular-nums text-slate-300">{s.items_ingested}</td>
                  <td className="px-4 py-2 max-w-md truncate">
                    {s.last_error ? (
                      <span className="text-rose-300">{s.last_error}</span>
                    ) : s.last_success_at ? (
                      <span className="text-slate-400">{new Date(s.last_success_at).toLocaleString()}</span>
                    ) : (
                      <span className="text-slate-500">Scheduled</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-2 text-right">
                      <button
                        onClick={() => handleManualRefresh(s.source)}
                        disabled={refreshingSource === s.source}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                      >
                        {refreshingSource === s.source ? 'Syncing...' : 'Sync'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite-Only Team Management (Admin only) */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-medium text-slate-100 flex items-center gap-2">
              <UserPlus size={15} className="text-sky-400" />
              <span>Invite-Only Team Access</span>
            </h3>
            <form onSubmit={handleAddInvite} className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="teammate@domain.com"
                className="flex-1 min-w-[180px] px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as any)}
                className="px-3 py-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="analyst">Analyst</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
              >
                Invite
              </button>
            </form>

            <div className="divide-y divide-slate-800/70">
              {invites.map((inv) => (
                <div key={inv.email} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-slate-200 font-medium">{inv.email}</span>
                    <span className="text-slate-500 ml-2 font-mono-hud">{inv.role}</span>
                  </div>
                  <button
                    onClick={() => handleRemoveInvite(inv.email)}
                    className="text-slate-500 hover:text-rose-400 p-1"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Latest Brief Full Preview */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-medium text-slate-100">Latest 24-Hour Intelligence Brief</h3>
            {latestBrief ? (
              <div className="space-y-2">
                <div className="text-[11px] font-mono-hud text-slate-400">
                  {latestBrief.title} · Model: {latestBrief.model} · {latestBrief.event_count} events
                </div>
                <div className="text-xs text-slate-300 whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed bg-slate-950 p-3 rounded border border-slate-800">
                  {latestBrief.summary}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No daily brief generated yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
