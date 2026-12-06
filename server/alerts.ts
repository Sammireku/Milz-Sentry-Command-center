import crypto from 'node:crypto';
import type { EventStore } from './db';
import type { UnifiedEvent, WatchlistRule } from './types';
import { fetchWithTimeout } from './workers/runner';

export interface AlertNotifier {
  channel: 'telegram' | 'webhook' | 'in_app';
  send: (target: string, text: string) => Promise<{ ok: boolean; detail?: string }>;
}

export class TelegramNotifier implements AlertNotifier {
  public readonly channel = 'telegram' as const;

  async send(chatId: string, text: string): Promise<{ ok: boolean; detail?: string }> {
    const botToken = process.env.TELEGRAM_BOT_TOKEN || '';
    const resolvedChatId = chatId || process.env.TELEGRAM_DEFAULT_CHAT_ID || '';
    if (!botToken || !resolvedChatId) {
      return { ok: false, detail: 'TELEGRAM_BOT_TOKEN or chat ID not configured' };
    }
    try {
      const res = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: resolvedChatId,
          text,
          disable_web_page_preview: true,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        return { ok: false, detail: json.description || 'Telegram API error' };
      }
      return { ok: true, detail: `Delivered to Telegram chat ${resolvedChatId}` };
    } catch (err: any) {
      return { ok: false, detail: err?.message || 'Telegram delivery failed' };
    }
  }
}

// WhatsApp Notifier via open-wa/wa-automate-nodejs (WhatsApp Web multi-device)
export class WhatsAppNotifier implements AlertNotifier {
  public readonly channel = 'webhook' as const;
  private clientPromise: Promise<any> | null = null;

  private async getClient() {
    if (!this.clientPromise) {
      try {
        const wa = await import('@open-wa/wa-automate');
        this.clientPromise = wa.create({
          sessionId: process.env.WHATSAPP_SESSION_ID || 'milz-sentry',
          multiDevice: true,
          authTimeout: 60,
          qrTimeout: 0,
          headless: true,
          useChrome: true,
          cacheEnabled: false,
        });
      } catch (err) {
        this.clientPromise = null;
        throw err;
      }
    }
    return this.clientPromise;
  }

  async send(chatId: string, text: string): Promise<{ ok: boolean; detail?: string }> {
    const defaultTarget = process.env.WHATSAPP_DEFAULT_CHAT_ID || '';
    const target = (chatId || defaultTarget).trim();
    if (!target) {
      return { ok: false, detail: 'WHATSAPP_DEFAULT_CHAT_ID or target phone/group chat ID not configured' };
    }
    const recipient = target.includes('@') ? target : `${target.replace(/[^\d]/g, '')}@c.us`;
    try {
      const client = await this.getClient();
      await client.sendText(recipient, text);
      return { ok: true, detail: `Delivered to WhatsApp chat ${recipient}` };
    } catch (err: any) {
      return { ok: false, detail: err?.message || 'WhatsApp message delivery failed' };
    }
  }
}

export function eventMatchesWatchlist(event: UnifiedEvent, rule: WatchlistRule): boolean {
  if (!rule.enabled) return false;
  if (event.severity < rule.min_severity) return false;

  if (rule.domains.length > 0 && !rule.domains.includes(event.domain)) {
    return false;
  }

  if (rule.bbox && rule.bbox.length === 4) {
    if (event.lat === null || event.lng === null) return false;
    const [west, south, east, north] = rule.bbox;
    if (event.lng < west || event.lng > east || event.lat < south || event.lat > north) {
      return false;
    }
  }

  const haystack = `${event.title} ${event.summary} ${event.type} ${event.source}`.toLowerCase();
  if (rule.keywords.length > 0) {
    const matchedKw = rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
    if (!matchedKw) return false;
  }

  if (rule.tickers.length > 0) {
    const matchedTicker = rule.tickers.some((tk) => haystack.includes(tk.toLowerCase()));
    if (!matchedTicker) return false;
  }

  return true;
}

export async function evaluateEventWatchlists(
  store: EventStore,
  event: UnifiedEvent,
  notifier: AlertNotifier = new WhatsAppNotifier()
) {
  const rules = store.listWatchlists();
  for (const rule of rules) {
    if (!eventMatchesWatchlist(event, rule)) continue;
    const channel = rule.telegram_chat_id || process.env.WHATSAPP_DEFAULT_CHAT_ID ? notifier.channel : 'in_app';
    if (store.hasAlertBeenSent(rule.id, event.id, channel)) continue;

    const message = `[MILZ SENTRY · SEV ${event.severity}] ${event.domain.toUpperCase()}\n${event.title}\n${event.summary}\nSource: ${event.url}`;

    let status: 'sent' | 'failed' | 'skipped' = 'sent';
    let detail = 'Recorded in alert feed';

    if (channel === 'webhook') {
      const target = rule.telegram_chat_id || process.env.WHATSAPP_DEFAULT_CHAT_ID || '';
      const res = await notifier.send(target, message);
      status = res.ok ? 'sent' : process.env.WHATSAPP_DEFAULT_CHAT_ID ? 'failed' : 'skipped';
      detail = res.detail || detail;
    }

    store.insertAlertLog({
      id: crypto.randomUUID(),
      watchlist_id: rule.id,
      owner_id: rule.owner_id,
      event_id: event.id,
      event_title: event.title.slice(0, 240),
      domain: event.domain,
      severity: event.severity,
      channel,
      status,
      detail,
      created_at: new Date().toISOString(),
    });
  }
}
