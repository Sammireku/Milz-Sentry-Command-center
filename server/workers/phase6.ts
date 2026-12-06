import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreCyber } from '../severity';
import { fetchWithTimeout } from './runner';
import { extractTag, extractXmlItems } from './phase1';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

function safeIso(input?: string): string {
  if (!input) return new Date().toISOString();
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

// 1. CISA Known Exploited Vulnerabilities (KEV)
export const cisaKevWorker: WorkerModule<any> = {
  name: 'cisa-kev',
  domain: 'cyber',
  phase: 6,
  schedule: '15m',
  scheduleMs: 15 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json'
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const vulns = Array.isArray(raw?.vulnerabilities) ? raw.vulnerabilities : [];
    const sorted = [...vulns].sort((a, b) => String(b.dateAdded || '').localeCompare(String(a.dateAdded || ''))).slice(0, 25);
    return sorted.map((v) => {
      const iso = safeIso(v.dateAdded);
      return {
        source: 'cisa-kev',
        domain: 'cyber',
        type: 'kev_vulnerability',
        title: `CISA KEV ${v.cveID}: ${v.vendorProject} ${v.product}`.slice(0, 220),
        summary: `${v.vulnerabilityName} · Ransomware use: ${v.knownRansomwareCampaignUse || 'Unknown'} · Due: ${v.dueDate || 'N/A'}`,
        lat: 38.88,
        lng: -77.11,
        severity: scoreCyber({ isKev: true, cvss: v.knownRansomwareCampaignUse === 'Known' ? 9.5 : 8.5 }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(String(v.cveID))}`,
        raw: v,
        dedupe_key: `cisa-kev:${v.cveID}`,
      };
    });
  },
};

// 2. NVD Recent CVEs
export const nvdCveWorker: WorkerModule<any> = {
  name: 'nvd-cves',
  domain: 'cyber',
  phase: 6,
  schedule: '20m',
  scheduleMs: 20 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const apiKey = process.env.NVD_API_KEY || '';
    const headers: Record<string, string> = {};
    if (apiKey) headers.apiKey = apiKey;
    const res = await fetchWithTimeout(
      'https://services.nvd.nist.gov/rest/json/cves/2.0?resultsPerPage=20',
      { headers, timeoutMs: 10000 }
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const vulns = Array.isArray(raw?.vulnerabilities) ? raw.vulnerabilities : [];
    return vulns.map((entry: any) => {
      const cve = entry.cve || {};
      const metrics = cve.metrics?.cvssMetricV31?.[0]?.cvssData || cve.metrics?.cvssMetricV30?.[0]?.cvssData || {};
      const cvss = Number(metrics.baseScore ?? 5.0);
      const desc = cve.descriptions?.find((d: any) => d.lang === 'en')?.value || 'CVE record published in NVD';
      return {
        source: 'nvd-cves',
        domain: 'cyber',
        type: 'cve',
        title: `${cve.id} (CVSS ${cvss.toFixed(1)})`,
        summary: String(desc).slice(0, 480),
        lat: null,
        lng: null,
        severity: scoreCyber({ cvss }),
        sensitivity: 'normal',
        started_at: safeIso(cve.published),
        updated_at: safeIso(cve.lastModified || cve.published),
        url: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(String(cve.id))}`,
        raw: { id: cve.id, cvss, vector: metrics.vectorString },
        dedupe_key: `nvd:${cve.id}`,
      };
    });
  },
};

// 3. Ransomware Leak Tracker (ransomware.ninja + ransomlook.io fallback)
export const ransomwareLiveWorker: WorkerModule<any> = {
  name: 'ransomware-live',
  domain: 'cyber',
  phase: 6,
  schedule: '20m',
  scheduleMs: 20 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    try {
      const res = await fetchWithTimeout('https://ransomware.ninja/api/ransomware/victims', { timeoutMs: 8000 });
      const json = await res.json();
      if (Array.isArray(json?.victims) && json.victims.length > 0) {
        return json.victims.slice(0, 25);
      }
    } catch {
      // fallback to ransomlook.io
    }
    const res = await fetchWithTimeout('https://www.ransomlook.io/api/last', { timeoutMs: 8000 });
    const json = await res.json();
    return Array.isArray(json) ? json.slice(0, 25) : [];
  },
  normalize(raw: any): NewEvent[] {
    const items = Array.isArray(raw) ? raw : Array.isArray(raw?.victims) ? raw.victims : [];
    return items.map((v: any) => {
      const group = String(v.group || v.group_name || 'Actor');
      const victim = String(v.victim || v.post_title || 'Target');
      const sector = String(v.sector || v.activity || v.description || 'Unspecified');
      const country = String(v.country || 'Unknown');
      const iso = safeIso(v.discovered || v.published);
      return {
        source: 'ransomware-live',
        domain: 'cyber',
        type: 'ransomware_claim',
        title: `Ransomware (${group}): ${victim}`.slice(0, 200),
        summary: `Sector: ${sector.slice(0, 120)} · Country: ${country}`,
        lat: null,
        lng: null,
        severity: scoreCyber({ isRansomware: true }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: String(v.claim_url || v.post_url || (v.link ? `https://www.ransomlook.io${v.link}` : 'https://ransomware.ninja')),
        raw: v,
        dedupe_key: `ransomware:${group}:${victim}`,
      };
    });
  },
};

// 4. abuse.ch URLhaus Recent Malware URLs
export const urlhausWorker: WorkerModule<any> = {
  name: 'urlhaus-abusech',
  domain: 'cyber',
  phase: 6,
  schedule: '15m',
  scheduleMs: 15 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const headers: Record<string, string> = {};
    if (process.env.URLHAUS_AUTH_KEY) headers['Auth-Key'] = process.env.URLHAUS_AUTH_KEY;
    const res = await fetchWithTimeout('https://urlhaus-api.abuse.ch/v1/urls/recent/limit/25/', { headers });
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const urls = Array.isArray(raw?.urls) ? raw.urls : [];
    return urls.slice(0, 25).map((u: any) => {
      const iso = safeIso(u.date_added);
      return {
        source: 'urlhaus-abusech',
        domain: 'cyber',
        type: 'malware_url',
        title: `URLhaus (${u.threat || 'malware'}): ${String(u.host || u.url).slice(0, 150)}`,
        summary: `Status: ${u.url_status || 'unknown'} · Tags: ${(u.tags || []).join(', ') || 'none'}`,
        lat: null,
        lng: null,
        severity: scoreCyber({ isUrlhausOnline: u.url_status === 'online' }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: String(u.urlhaus_reference || 'https://urlhaus.abuse.ch/'),
        raw: { id: u.id, host: u.host, threat: u.threat, status: u.url_status, tags: u.tags },
        dedupe_key: `urlhaus:${u.id}`,
      };
    });
  },
};

// 5. Cyber News RSS (BleepingComputer, Krebs on Security, The Record) + HIBP Public Breaches
export const cyberFeedsAndHibpWorker: WorkerModule<{ feeds: { name: string; xml: string }[]; breaches: any[] }> = {
  name: 'cyber-rss-hibp',
  domain: 'cyber',
  phase: 6,
  schedule: '20m',
  scheduleMs: 20 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const feedDefs = [
      { name: 'BleepingComputer', url: 'https://www.bleepingcomputer.com/feed/' },
      { name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/' },
      { name: 'The Record', url: 'https://therecord.media/feed' },
    ];
    const feeds = await Promise.all(
      feedDefs.map(async (f) => ({
        name: f.name,
        xml: await fetchWithTimeout(f.url).then((r) => r.text()).catch(() => ''),
      }))
    );
    const breaches = await fetchWithTimeout('https://haveibeenpwned.com/api/v3/breaches')
      .then((r) => r.json())
      .then((arr) => (Array.isArray(arr) ? arr.slice(-15).reverse() : []))
      .catch(() => []);
    return { feeds, breaches };
  },
  normalize(raw: { feeds: { name: string; xml: string }[]; breaches: any[] }): NewEvent[] {
    const out: NewEvent[] = [];
    for (const f of raw?.feeds || []) {
      if (!f.xml) continue;
      for (const item of extractXmlItems(f.xml, 'item').slice(0, 8)) {
        const title = extractTag(item, 'title');
        const link = extractTag(item, 'link');
        const desc = extractTag(item, 'description').replace(/<[^>]+>/g, '');
        const iso = safeIso(extractTag(item, 'pubDate'));
        if (!title || !link) continue;
        out.push({
          source: 'cyber-rss-hibp',
          domain: 'cyber',
          type: 'threat_advisory',
          title: `${f.name}: ${title}`.slice(0, 220),
          summary: desc.slice(0, 480) || `${f.name} cybersecurity intelligence report.`,
          lat: null,
          lng: null,
          severity: scoreCyber({}),
          sensitivity: 'normal',
          started_at: iso,
          updated_at: iso,
          url: link,
          raw: { outlet: f.name, title },
          dedupe_key: `cyberrss:${link}`,
        });
      }
    }
    for (const b of raw?.breaches || []) {
      const iso = safeIso(b.AddedDate || b.BreachDate);
      out.push({
        source: 'cyber-rss-hibp',
        domain: 'cyber',
        type: 'data_breach',
        title: `HIBP Breach: ${b.Title} (${Number(b.PwnCount || 0).toLocaleString()} accounts)`,
        summary: `Domain: ${b.Domain || 'Unspecified'} · Compromised classes: ${(b.DataClasses || []).slice(0, 5).join(', ')}`,
        lat: null,
        lng: null,
        severity: scoreCyber({ cvss: b.IsVerified ? 7.2 : 5.5 }),
        sensitivity: 'normal',
        started_at: safeIso(b.BreachDate),
        updated_at: iso,
        url: `https://haveibeenpwned.com/PwnedWebsites#${encodeURIComponent(String(b.Name))}`,
        raw: { name: b.Name, domain: b.Domain, pwnCount: b.PwnCount, dataClasses: b.DataClasses },
        dedupe_key: `hibp:${b.Name}`,
      });
    }
    return out;
  },
};

export const phase6Workers: WorkerModule<any>[] = [
  cisaKevWorker,
  nvdCveWorker,
  ransomwareLiveWorker,
  urlhausWorker,
  cyberFeedsAndHibpWorker,
];
