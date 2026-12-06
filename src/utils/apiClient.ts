import { auth } from '../firebase';

export async function getAuthToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Not signed in');
  }
  return user.getIdToken();
}

export async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAuthToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export function subscribeEventStream(params: {
  domains?: string[];
  minSeverity?: number;
  includeSensitive?: boolean;
  onIntel: (payload: { action: 'inserted' | 'updated'; event: any }) => void;
  onHealth?: () => void;
  onError?: (err: unknown) => void;
}): () => void {
  const ctrl = new AbortController();

  (async () => {
    try {
      const token = await getAuthToken();
      const qs = new URLSearchParams();
      if (params.domains && params.domains.length > 0) qs.set('domains', params.domains.join(','));
      if (params.minSeverity) qs.set('minSeverity', String(params.minSeverity));
      if (params.includeSensitive) qs.set('includeSensitive', 'true');

      const res = await fetch(`/api/stream?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);

          if (chunk.startsWith(':')) continue;
          const lines = chunk.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          try {
            const parsed = JSON.parse(dataStr);
            if (eventType === 'intel') params.onIntel(parsed);
            else if (eventType === 'health') params.onHealth?.();
          } catch {
            // ignore malformed JSON chunk
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        params.onError?.(err);
      }
    }
  })();

  return () => ctrl.abort();
}
