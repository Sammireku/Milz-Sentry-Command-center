import dns from 'node:dns/promises';
import net from 'node:net';
import { fetchWithTimeout } from './workers/runner';

export type LookupKind = 'ip' | 'domain' | 'url' | 'phone_validate';

const FORBIDDEN_PERSON_HINTS = /\b(ssn|social security|home address|resident|background check|reverse phone owner|dox|passport)\b/i;

function withDnsTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => setTimeout(() => reject(new Error('DNS lookup timeout')), ms)),
  ]);
}

async function resolveReversePtr(ip: string): Promise<string[]> {
  try {
    const hosts = await withDnsTimeout(dns.reverse(ip));
    return Array.isArray(hosts) ? hosts.slice(0, 15) : [];
  } catch {
    return [];
  }
}

async function resolveDomainIps(domain: string): Promise<string[]> {
  try {
    const ips = await withDnsTimeout(dns.resolve4(domain));
    return Array.isArray(ips) ? ips.filter((ip) => !isPrivateIpOrHost(ip)).slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function sanitizeOsintCatPhoneResponse(raw: any) {
  const summaryArr = Array.isArray(raw?.summary) ? raw.summary : [];
  const findFact = (labelPart: string): string | null => {
    const hit = summaryArr.find((s: any) =>
      String(s?.label || '')
        .toLowerCase()
        .includes(labelPart.toLowerCase())
    );
    return hit?.value != null ? String(hit.value) : null;
  };

  // Strict Phase 7 guardrail: carrier, line type, validity, country, and risk signal only.
  // Never surface linked online accounts, owner names, or personal profiles.
  const validStr = (findFact('valid') || '').toLowerCase();
  return {
    provider: 'osintcat',
    valid: validStr ? validStr === 'yes' || validStr === 'true' : Boolean(raw?.found),
    carrierName: findFact('carrier') || null,
    lineType: findFact('line type') || null,
    countryName: findFact('country') || null,
    risk: raw?.risk
      ? {
          score: typeof raw.risk.score === 'number' ? raw.risk.score : null,
          level: raw.risk.level ? String(raw.risk.level) : null,
        }
      : null,
  };
}

export function sanitizeOsintCatBreachResponse(raw: any) {
  const records = Array.isArray(raw?.breach_data) ? raw.breach_data : [];
  const sourceMap = new Map<string, { count: number; fields: Set<string>; latestDate?: string }>();

  for (const rec of records.slice(0, 100)) {
    const srcName = String(rec?.source_db || rec?.source || rec?.database || 'OsintCat Indexed Breach');
    if (!sourceMap.has(srcName)) {
      sourceMap.set(srcName, { count: 0, fields: new Set<string>() });
    }
    const entry = sourceMap.get(srcName)!;
    entry.count++;
    if (rec?.email) entry.fields.add('Email');
    if (rec?.username) entry.fields.add('Username');
    if (rec?.password || rec?.hash) entry.fields.add('Password/Hash (redacted)');
    if (rec?.ip) entry.fields.add('IP Address');
    if (rec?.date && !entry.latestDate) entry.latestDate = String(rec.date);
  }

  return Array.from(sourceMap.entries()).map(([name, info]) => ({
    Name: name,
    Title: `${name} (${info.count} record${info.count === 1 ? '' : 's'})`,
    BreachDate: info.latestDate || String(raw?.timestamp || 'Indexed'),
    DataClasses: Array.from(info.fields),
  }));
}

export function isPrivateIpOrHost(host: string): boolean {
  const lower = host.trim().toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) return true;
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export function normalizeLookupTarget(kind: LookupKind, rawTarget: string): { valid: boolean; target: string; error?: string } {
  const target = String(rawTarget || '').trim();
  if (!target || target.length > 253) {
    return { valid: false, target: '', error: 'Provide a valid non-empty target (max 253 chars).' };
  }
  if (FORBIDDEN_PERSON_HINTS.test(target)) {
    return { valid: false, target: '', error: 'Person-identity lookups are disabled. Infrastructure lookups only.' };
  }

  if (kind === 'ip') {
    if (!net.isIP(target)) return { valid: false, target: '', error: 'Invalid IPv4 or IPv6 address.' };
    if (isPrivateIpOrHost(target)) {
      return { valid: false, target: '', error: 'Private, loopback, and link-local IP addresses are blocked.' };
    }
    return { valid: true, target };
  }

  if (kind === 'domain') {
    const clean = target.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
    if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(clean)) {
      return { valid: false, target: '', error: 'Invalid public domain name.' };
    }
    if (isPrivateIpOrHost(clean)) return { valid: false, target: '', error: 'Local/internal hostnames are blocked.' };
    return { valid: true, target: clean };
  }

  if (kind === 'url') {
    try {
      const parsed = new URL(target.startsWith('http') ? target : `https://${target}`);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, target: '', error: 'Only HTTP/HTTPS URLs are supported.' };
      }
      if (isPrivateIpOrHost(parsed.hostname)) {
        return { valid: false, target: '', error: 'Private or loopback URL targets are blocked.' };
      }
      return { valid: true, target: parsed.toString() };
    } catch {
      return { valid: false, target: '', error: 'Invalid URL syntax.' };
    }
  }

  if (kind === 'phone_validate') {
    const digits = target.replace(/[^\d+]/g, '');
    if (!/^\+?[1-9]\d{6,14}$/.test(digits)) {
      return { valid: false, target: '', error: 'Provide a valid E.164 phone number (e.g. +14155550100).' };
    }
    return { valid: true, target: digits };
  }

  return { valid: false, target: '', error: 'Unsupported lookup type.' };
}

export async function runInfrastructureLookup(kind: LookupKind, rawTarget: string) {
  const checked = normalizeLookupTarget(kind, rawTarget);
  if (!checked.valid) {
    return { ok: false, error: checked.error };
  }

  const target = checked.target;
  const osintCatKey = (process.env.OSINTCAT_API_KEY || '').trim();

  if (kind === 'ip') {
    const [internetDb, rdap, ptrHosts, osintCatIp, vt] = await Promise.allSettled([
      fetchWithTimeout(`https://internetdb.shodan.io/${encodeURIComponent(target)}`).then((r) => r.json()),
      fetchWithTimeout(`https://rdap.org/ip/${encodeURIComponent(target)}`).then((r) => r.json()),
      resolveReversePtr(target),
      osintCatKey
        ? fetchWithTimeout(`https://www.osintcat.net/api/ip?query=${encodeURIComponent(target)}`, {
            headers: { 'X-API-KEY': osintCatKey },
            timeoutMs: 9000,
          }).then((r) => r.json())
        : Promise.resolve(null),
      process.env.VIRUSTOTAL_API_KEY
        ? fetchWithTimeout(`https://www.virustotal.com/api/v3/ip_addresses/${encodeURIComponent(target)}`, {
            headers: { 'x-apikey': process.env.VIRUSTOTAL_API_KEY },
          }).then((r) => r.json())
        : Promise.resolve(null),
    ]);

    const ocRaw = osintCatIp.status === 'fulfilled' ? osintCatIp.value : null;
    const ocHostnames = Array.isArray(ocRaw?.ipleaks?.hostnames) ? ocRaw.ipleaks.hostnames : [];
    const ptrList = ptrHosts.status === 'fulfilled' ? ptrHosts.value : [];
    const mergedHostnames = Array.from(new Set([...ptrList, ...ocHostnames]));

    return {
      ok: true,
      kind,
      target,
      reverseDns: {
        hostnames: mergedHostnames,
      },
      osintCat: ocRaw
        ? {
            ipleaks: ocRaw.ipleaks || null,
            ipinfo: ocRaw.ipinfo || null,
          }
        : {
            note: osintCatKey
              ? 'OsintCat IP lookup unavailable or key rejected'
              : 'OSINTCAT_API_KEY not set (add key from osintcat.net for ports/services/geolocation)',
          },
      shodanInternetDb: internetDb.status === 'fulfilled' ? internetDb.value : { error: 'Not indexed or unavailable' },
      rdap:
        rdap.status === 'fulfilled'
          ? {
              handle: rdap.value.handle,
              name: rdap.value.name,
              country: rdap.value.country,
              startAddress: rdap.value.startAddress,
              endAddress: rdap.value.endAddress,
              type: rdap.value.type,
            }
          : { error: 'RDAP unavailable' },
      virusTotal:
        vt.status === 'fulfilled' && vt.value?.data?.attributes
          ? {
              reputation: vt.value.data.attributes.reputation,
              lastAnalysisStats: vt.value.data.attributes.last_analysis_stats,
              asn: vt.value.data.attributes.asn,
              asOwner: vt.value.data.attributes.as_owner,
            }
          : { note: process.env.VIRUSTOTAL_API_KEY ? 'Lookup unavailable' : 'VIRUSTOTAL_API_KEY not set (optional)' },
    };
  }

  if (kind === 'domain') {
    const [rdap, crt, urlscan, resolvedIps, osintCatDns, vt] = await Promise.allSettled([
      fetchWithTimeout(`https://rdap.org/domain/${encodeURIComponent(target)}`).then((r) => r.json()),
      fetchWithTimeout(`https://crt.sh/?q=${encodeURIComponent(target)}&output=json`, { timeoutMs: 8000 }).then((r) =>
        r.json()
      ),
      fetchWithTimeout(`https://urlscan.io/api/v1/search/?q=domain:${encodeURIComponent(target)}&size=5`).then((r) =>
        r.json()
      ),
      resolveDomainIps(target),
      osintCatKey
        ? fetchWithTimeout(`https://www.osintcat.net/api/dns-resolver?query=${encodeURIComponent(target)}`, {
            headers: { 'X-API-KEY': osintCatKey },
            timeoutMs: 9000,
          }).then((r) => r.json())
        : Promise.resolve(null),
      process.env.VIRUSTOTAL_API_KEY
        ? fetchWithTimeout(`https://www.virustotal.com/api/v3/domains/${encodeURIComponent(target)}`, {
            headers: { 'x-apikey': process.env.VIRUSTOTAL_API_KEY },
          }).then((r) => r.json())
        : Promise.resolve(null),
    ]);

    const ocResolved =
      osintCatDns.status === 'fulfilled' && osintCatDns.value?.[target] ? String(osintCatDns.value[target]) : null;
    const localIps = resolvedIps.status === 'fulfilled' ? resolvedIps.value : [];
    const primaryIp = ocResolved && !isPrivateIpOrHost(ocResolved) ? ocResolved : localIps[0] || null;
    const reversePtr = primaryIp ? await resolveReversePtr(primaryIp) : [];

    const crtEntries = crt.status === 'fulfilled' && Array.isArray(crt.value) ? crt.value : [];
    const uniqueSubdomains = Array.from(
      new Set(
        crtEntries
          .flatMap((c: any) => String(c.name_value || '').split('\n'))
          .map((s: string) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    ).slice(0, 25);

    return {
      ok: true,
      kind,
      target,
      dnsResolution: {
        resolvedIp: primaryIp,
        allIpv4: Array.from(new Set([...(ocResolved ? [ocResolved] : []), ...localIps])),
        reversePtr,
        osintCatDns:
          osintCatDns.status === 'fulfilled' && osintCatDns.value
            ? osintCatDns.value
            : osintCatKey
              ? { error: 'OsintCat DNS unavailable' }
              : { note: 'OSINTCAT_API_KEY not set (using system DNS fallback)' },
      },
      rdap:
        rdap.status === 'fulfilled'
          ? {
              ldhName: rdap.value.ldhName,
              status: rdap.value.status,
              events: rdap.value.events,
              nameservers: (rdap.value.nameservers || []).map((n: any) => n.ldhName),
            }
          : { error: 'RDAP unavailable' },
      crtSh: {
        certCount: crtEntries.length,
        subdomains: uniqueSubdomains,
      },
      urlscan:
        urlscan.status === 'fulfilled'
          ? {
              total: urlscan.value?.total ?? 0,
              recentScans: (urlscan.value?.results || []).slice(0, 5).map((r: any) => ({
                time: r.task?.time,
                url: r.task?.url,
                ip: r.page?.ip,
                country: r.page?.country,
                report: r.result,
              })),
            }
          : { error: 'urlscan.io unavailable' },
      virusTotal:
        vt.status === 'fulfilled' && vt.value?.data?.attributes
          ? {
              reputation: vt.value.data.attributes.reputation,
              lastAnalysisStats: vt.value.data.attributes.last_analysis_stats,
              categories: vt.value.data.attributes.categories,
            }
          : { note: process.env.VIRUSTOTAL_API_KEY ? 'Unavailable' : 'VIRUSTOTAL_API_KEY not set (optional)' },
    };
  }

  if (kind === 'url') {
    const parsed = new URL(target);
    const [urlscan, osintCatDns, vt] = await Promise.allSettled([
      fetchWithTimeout(`https://urlscan.io/api/v1/search/?q=page.domain:${encodeURIComponent(parsed.hostname)}&size=5`).then(
        (r) => r.json()
      ),
      osintCatKey
        ? fetchWithTimeout(`https://www.osintcat.net/api/dns-resolver?query=${encodeURIComponent(parsed.hostname)}`, {
            headers: { 'X-API-KEY': osintCatKey },
            timeoutMs: 9000,
          }).then((r) => r.json())
        : Promise.resolve(null),
      process.env.VIRUSTOTAL_API_KEY
        ? fetchWithTimeout(
            `https://www.virustotal.com/api/v3/urls/${Buffer.from(target).toString('base64url')}`,
            { headers: { 'x-apikey': process.env.VIRUSTOTAL_API_KEY } }
          ).then((r) => r.json())
        : Promise.resolve(null),
    ]);
    return {
      ok: true,
      kind,
      target,
      hostname: parsed.hostname,
      osintCatDns:
        osintCatDns.status === 'fulfilled' && osintCatDns.value
          ? osintCatDns.value
          : { note: osintCatKey ? 'Unavailable' : 'OSINTCAT_API_KEY not set (optional)' },
      urlscan:
        urlscan.status === 'fulfilled'
          ? {
              total: urlscan.value?.total ?? 0,
              recentScans: (urlscan.value?.results || []).slice(0, 5).map((r: any) => ({
                time: r.task?.time,
                url: r.task?.url,
                ip: r.page?.ip,
                report: r.result,
              })),
            }
          : { error: 'urlscan.io unavailable' },
      virusTotal:
        vt.status === 'fulfilled' && vt.value?.data?.attributes
          ? {
              lastAnalysisStats: vt.value.data.attributes.last_analysis_stats,
            }
          : { note: process.env.VIRUSTOTAL_API_KEY ? 'Unavailable' : 'VIRUSTOTAL_API_KEY not set (optional)' },
    };
  }

  // Phone validation ONLY (carrier, line type, country, risk — no person identity or social account resolution)
  if (osintCatKey) {
    try {
      const res = await fetchWithTimeout(
        `https://www.osintcat.net/api/phone-osint?query=${encodeURIComponent(target)}`,
        { headers: { 'X-API-KEY': osintCatKey }, timeoutMs: 9000 }
      );
      const data = await res.json();
      return {
        ok: true,
        kind,
        target,
        ...sanitizeOsintCatPhoneResponse(data),
      };
    } catch {
      // Fall through to Numverify if configured
    }
  }

  const numverifyKey = process.env.NUMVERIFY_API_KEY || '';
  if (numverifyKey) {
    const res = await fetchWithTimeout(
      `https://apilayer.net/api/validate?access_key=${encodeURIComponent(numverifyKey)}&number=${encodeURIComponent(target)}`
    );
    const data = await res.json();
    return {
      ok: true,
      kind,
      target,
      provider: 'numverify',
      valid: data.valid,
      countryCode: data.country_code,
      countryName: data.country_name,
      carrierName: data.carrier,
      lineType: data.line_type,
    };
  }

  return {
    ok: false,
    error: 'Phone validation requires OSINTCAT_API_KEY or NUMVERIFY_API_KEY (carrier/line-type only).',
  };
}

export async function runFootprintBreachCheck(params: {
  requesterEmail: string;
  queryTarget: string;
}): Promise<{ ok: boolean; status?: number; target?: string; provider?: string; breaches?: any[]; error?: string; note?: string }> {
  const requester = params.requesterEmail.trim().toLowerCase();
  const target = params.queryTarget.trim().toLowerCase();
  const teamDomain = (process.env.TEAM_DOMAIN || '').trim().toLowerCase();

  if (!target) {
    return { ok: false, status: 400, error: 'Target email or team domain is required.' };
  }

  const isEmail = target.includes('@');
  if (isEmail) {
    const domainPart = target.split('@')[1] || '';
    const allowedByTeam = Boolean(teamDomain && domainPart === teamDomain);
    if (target !== requester && !allowedByTeam) {
      return {
        ok: false,
        status: 403,
        error: 'Footprint check is restricted to your signed-in email address or configured TEAM_DOMAIN.',
      };
    }

    const osintCatKey = (process.env.OSINTCAT_API_KEY || '').trim();
    if (osintCatKey) {
      try {
        const res = await fetchWithTimeout(
          `https://www.osintcat.net/api/breach?query=${encodeURIComponent(target)}&type=email`,
          { headers: { 'X-API-KEY': osintCatKey }, timeoutMs: 12000 }
        );
        const data = await res.json();
        return {
          ok: true,
          target,
          provider: 'osintcat',
          breaches: sanitizeOsintCatBreachResponse(data),
        };
      } catch {
        // Fallback to HIBP below if OsintCat breach lookup fails
      }
    }

    const hibpKey = process.env.HIBP_API_KEY || '';
    if (!hibpKey) {
      return {
        ok: true,
        target,
        provider: 'none',
        breaches: [],
        note: 'Set OSINTCAT_API_KEY or HIBP_API_KEY to query email-level breach exposure (domain catalog check works free).',
      };
    }

    const res = await fetchWithTimeout(
      `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(target)}?truncateResponse=false`,
      { headers: { 'hibp-api-key': hibpKey, 'user-agent': 'MilzSentryCommand/2.0' } }
    );
    const breaches = await res.json();
    return { ok: true, target, provider: 'hibp', breaches: Array.isArray(breaches) ? breaches : [] };
  }

  // Domain check: must match TEAM_DOMAIN or requester's email domain
  const requesterDomain = requester.split('@')[1] || '';
  if (target !== teamDomain && target !== requesterDomain) {
    return {
      ok: false,
      status: 403,
      error: 'Domain breach lookup is restricted to your configured TEAM_DOMAIN or own email domain.',
    };
  }

  const osintCatKey = (process.env.OSINTCAT_API_KEY || '').trim();
  if (osintCatKey) {
    try {
      const res = await fetchWithTimeout(
        `https://www.osintcat.net/api/breach?query=${encodeURIComponent(target)}&type=domain`,
        { headers: { 'X-API-KEY': osintCatKey }, timeoutMs: 12000 }
      );
      const data = await res.json();
      return {
        ok: true,
        target,
        provider: 'osintcat',
        breaches: sanitizeOsintCatBreachResponse(data),
      };
    } catch {
      // Fallback to public HIBP catalog below
    }
  }

  // Public HIBP breach list supports filtering by domain with zero key!
  const allBreaches = await fetchWithTimeout('https://haveibeenpwned.com/api/v3/breaches').then((r) => r.json());
  const matched = (Array.isArray(allBreaches) ? allBreaches : []).filter(
    (b: any) => String(b.Domain || '').toLowerCase() === target
  );

  return { ok: true, target, provider: 'hibp-public', breaches: matched };
}
