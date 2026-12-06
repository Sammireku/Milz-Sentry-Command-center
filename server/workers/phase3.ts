import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreConflict } from '../severity';
import { fetchWithTimeout } from './runner';
import { extractTag, extractXmlItems } from './phase1';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

const COUNTRY_CENTROIDS: Record<string, [number, number]> = {
  Ukraine: [48.3794, 31.1656],
  Sudan: [12.8628, 30.2176],
  'South Sudan': [6.877, 31.307],
  Syria: [34.8021, 38.9968],
  Yemen: [15.5527, 48.5164],
  Myanmar: [21.9162, 95.956],
  Somalia: [5.1521, 46.1996],
  Afghanistan: [33.9391, 67.71],
  Lebanon: [33.8547, 35.8623],
  Israel: [31.0461, 34.8516],
  Palestine: [31.9522, 35.2332],
  Haiti: [18.9712, -72.2852],
  Ethiopia: [9.145, 40.4897],
  'Democratic Republic of the Congo': [-4.0383, 21.7587],
  Congo: [-0.228, 15.8277],
  Nigeria: [9.082, 8.6753],
  Pakistan: [30.3753, 69.3451],
  Philippines: [12.8797, 121.774],
  Iran: [32.4279, 53.688],
  Russia: [61.524, 105.3188],
  Chile: [-35.6751, -71.543],
  Mozambique: [-18.6657, 35.5296],
  Kenya: [-0.0236, 37.9062],
  Iraq: [33.2232, 43.6793],
  Bolivia: [-16.2902, -63.5887],
  Panama: [8.538, -80.7821],
  Pacific: [-17.7134, 178.065],
  Fiji: [-17.7134, 178.065],
  Indonesia: [-0.7893, 113.9213],
  India: [20.5937, 78.9629],
  Bangladesh: [23.685, 90.3563],
  Brazil: [-14.235, -51.9253],
  Mexico: [23.6345, -102.5528],
  Peru: [-9.19, -75.0152],
  Colombia: [4.5709, -74.2973],
  Madagascar: [-18.7669, 46.8691],
  Malawi: [-13.2543, 34.3015],
  Zambia: [-13.1339, 27.8493],
  Zimbabwe: [-19.0154, 29.1549],
  Tanzania: [-6.369, 34.8888],
  Uganda: [1.3733, 32.2903],
  Chad: [15.4542, 18.7322],
  Niger: [17.6078, 8.0817],
  Mali: [17.5707, -3.9962],
  'Burkina Faso': [12.2383, -1.5616],
  Cameroon: [7.3697, 12.3547],
  Turkey: [38.9637, 35.2433],
  Japan: [36.2048, 138.2529],
  Vietnam: [14.0583, 108.2772],
  Thailand: [15.87, 100.9925],
  Nepal: [28.3949, 84.124],
  'Sri Lanka': [7.8731, 80.7718],
  'Papua New Guinea': [-6.315, 143.9555],
  Ecuador: [-1.8312, -78.1834],
  Guatemala: [15.7835, -90.2308],
  Cuba: [21.5218, -77.7812],
  Jamaica: [18.1096, -77.2975],
  Libya: [26.3351, 17.2283],
  Morocco: [31.7917, -7.0926],
};

function resolveCountryCentroid(nameOrTitle: string): [number, number] | null {
  if (!nameOrTitle) return null;
  if (COUNTRY_CENTROIDS[nameOrTitle]) return COUNTRY_CENTROIDS[nameOrTitle];
  const prefix = nameOrTitle.split(':')[0]?.trim();
  if (prefix && COUNTRY_CENTROIDS[prefix]) return COUNTRY_CENTROIDS[prefix];
  const lower = nameOrTitle.toLowerCase();
  for (const [country, coords] of Object.entries(COUNTRY_CENTROIDS)) {
    if (lower.includes(country.toLowerCase())) return coords;
  }
  return null;
}

function safeIso(d?: string): string {
  if (!d) return new Date().toISOString();
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

// 1. GDELT Cloud API (if GDELT_CLOUD_API_KEY set) with GDELT v2 GeoJSON fallback
export const gdeltWorker: WorkerModule<any> = {
  name: 'gdelt-events',
  domain: 'conflict',
  phase: 3,
  schedule: '5m',
  scheduleMs: 5 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  async fetch() {
    const cloudKey = (process.env.GDELT_CLOUD_API_KEY || '').trim();
    if (cloudKey) {
      try {
        const res = await fetchWithTimeout('https://gdeltcloud.com/api/v2/events?limit=50', {
          headers: {
            Authorization: `Bearer ${cloudKey}`,
            Accept: 'application/json',
          },
          timeoutMs: 9000,
        });
        const json = await res.json();
        if (Array.isArray(json?.data) && json.data.length > 0) {
          return { provider: 'gdelt-cloud', data: json.data };
        }
      } catch {
        // Fall back to public GDELT GeoJSON API if GDELT Cloud is unreachable
      }
    }

    const res = await fetchWithTimeout(
      'https://api.gdeltproject.org/api/v2/geo/geo?query=(conflict%20OR%20military%20OR%20airstrike%20OR%20protest%20OR%20sanctions)&mode=PointData&format=GeoJSON&timespan=24h',
      { timeoutMs: 9000 }
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    if (Array.isArray(raw?.data)) {
      return raw.data
        .slice(0, 60)
        .map((item: any): NewEvent | null => {
          const lat = Number(item?.geo?.latitude);
          const lng = Number(item?.geo?.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const fatalities = Number(item?.fatalities ?? 0);
          const tone = typeof item?.metrics?.goldstein_scale === 'number' ? item.metrics.goldstein_scale : -5;
          const startedAt = safeIso(item?.observed_at || item?.event_date);
          const updatedAt = safeIso(item?.updated_at || item?.observed_at);
          const sensitive = Boolean(item?.has_fatalities || item?.civilian_targeting || fatalities > 0);
          return {
            source: 'gdelt-events',
            domain: 'conflict',
            type: String(item?.family || item?.category || 'conflict_event').toLowerCase().replace(/\s+/g, '_'),
            title: String(item?.title || 'GDELT Cloud Event').slice(0, 200),
            summary: String(
              item?.summary ||
                `${item?.category || 'Conflict'}${item?.geo?.country ? ` · ${item.geo.country}` : ''}`
            ).slice(0, 500),
            lat,
            lng,
            severity: scoreConflict({
              fatalities: Number.isFinite(fatalities) ? fatalities : 0,
              eventType: item?.category,
              tone,
            }),
            sensitivity: sensitive ? 'sensitive' : 'normal',
            started_at: startedAt,
            updated_at: updatedAt,
            url: String(item?.url || item?.primary_story_url || 'https://gdeltcloud.com'),
            raw: {
              provider: 'gdelt-cloud',
              id: item?.id,
              family: item?.family,
              category: item?.category,
              country: item?.geo?.country,
              fatalities: item?.fatalities ?? null,
              civilian_targeting: item?.civilian_targeting ?? false,
              metrics: item?.metrics ?? null,
            },
            dedupe_key: `gdeltcloud:${item?.id}`,
          };
        })
        .filter((x: NewEvent | null): x is NewEvent => x !== null);
    }

    const features = Array.isArray(raw?.features) ? raw.features : [];
    const now = new Date().toISOString();
    return features
      .slice(0, 60)
      .map((f: any, idx: number): NewEvent | null => {
        const coords = f?.geometry?.coordinates;
        const p = f?.properties || {};
        if (!Array.isArray(coords) || coords.length < 2) return null;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const name = String(p.name || 'GDELT Event Cluster').replace(/<[^>]+>/g, '');
        const count = Number(p.count || 1);

        return {
          source: 'gdelt-events',
          domain: 'conflict',
          type: 'gdelt_cluster',
          title: `GDELT: ${name.slice(0, 180)}`,
          summary: `Media & GKG signal density: ${count} event mentions detected in past 24h.`,
          lat,
          lng,
          severity: scoreConflict({ tone: count >= 20 ? -8 : -5 }),
          sensitivity: 'normal',
          started_at: now,
          updated_at: now,
          url: String(p.url || 'https://www.gdeltproject.org'),
          raw: { count, name, html: p.html },
          dedupe_key: `gdelt:${lat.toFixed(2)}:${lng.toFixed(2)}:${name.slice(0, 40) || idx}`,
        };
      })
      .filter((x: NewEvent | null): x is NewEvent => x !== null);
  },
};

// 2. CrisisNET (self-hosted github.com/ushahidi/crisisnet) + live IFRC GO v2 & ReliefWeb RSS
export const crisisnetWorker: WorkerModule<any> = {
  name: 'crisisnet-humanitarian',
  domain: 'conflict',
  phase: 3,
  schedule: '15m',
  scheduleMs: 15 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const customBase = (process.env.CRISISNET_API_URL || '').trim().replace(/\/+$/, '');
    const customKey = (process.env.CRISISNET_API_KEY || '').trim();
    let crisisnetData: any = null;

    if (customBase && /^https?:\/\//i.test(customBase)) {
      const qs = new URLSearchParams({ limit: '25' });
      if (customKey) qs.set('apikey', customKey);
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (customKey) headers.Authorization = `Bearer ${customKey}`;
      try {
        const res = await fetchWithTimeout(`${customBase}/item?${qs.toString()}`, {
          headers,
          timeoutMs: 9000,
        });
        crisisnetData = await res.json();
      } catch {
        // Fall through to live public humanitarian feeds if self-hosted CrisisNET is unreachable
      }
    }

    const ifrcPromise = fetchWithTimeout(
      'https://goadmin.ifrc.org/api/v2/event/?limit=25&ordering=-disaster_start_date',
      { headers: { Accept: 'application/json' }, timeoutMs: 9000 }
    )
      .then((r) => r.json())
      .catch(() => null);

    const rwRssPromise = fetchWithTimeout('https://reliefweb.int/disasters/rss.xml', {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      timeoutMs: 9000,
    })
      .then((r) => r.text())
      .catch(() => '');

    const [ifrcJson, reliefWebRss] = await Promise.all([ifrcPromise, rwRssPromise]);
    if (!crisisnetData && !ifrcJson && !reliefWebRss) {
      throw new Error('Humanitarian feeds (IFRC GO / ReliefWeb RSS / CrisisNET) unavailable');
    }

    return { crisisnetData, ifrcJson, reliefWebRss };
  },
  normalize(raw: any): NewEvent[] {
    const out: NewEvent[] = [];

    // a) Ushahidi CrisisNET Item schema (self-hosted github.com/ushahidi/crisisnet)
    const cnItems = Array.isArray(raw?.crisisnetData?.data)
      ? raw.crisisnetData.data
      : Array.isArray(raw?.data)
        ? raw.data
        : [];
    for (const item of cnItems.slice(0, 30)) {
      const coords = Array.isArray(item?.geo?.coords) ? item.geo.coords : null;
      const lng = coords && coords.length >= 2 ? Number(coords[0]) : Number(item?.geo?.longitude);
      const lat = coords && coords.length >= 2 ? Number(coords[1]) : Number(item?.geo?.latitude);
      const fallback = resolveCountryCentroid(
        String(item?.geo?.addressComponents?.formattedAddress || item?.geo?.location || item?.summary || '')
      );
      const finalLat = Number.isFinite(lat) ? lat : fallback?.[0] ?? null;
      const finalLng = Number.isFinite(lng) ? lng : fallback?.[1] ?? null;
      const titleText = String(item?.summary || item?.content || item?.source || 'CrisisNET Event')
        .replace(/<[^>]+>/g, ' ')
        .trim();
      const iso = safeIso(item?.publishedAt || item?.updatedAt || item?.createdAt);
      const remoteKey = String(item?.remoteID || item?.id || titleText.slice(0, 48));
      out.push({
        source: 'crisisnet-humanitarian',
        domain: 'conflict',
        type: 'humanitarian_crisis',
        title: `CrisisNET: ${titleText}`.slice(0, 220),
        summary: String(item?.content || item?.summary || `Source: ${item?.source || 'CrisisNET'}`)
          .replace(/<[^>]+>/g, ' ')
          .trim()
          .slice(0, 480),
        lat: finalLat,
        lng: finalLng,
        severity: scoreConflict({ isDisasterRelief: true }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: safeIso(item?.updatedAt || iso),
        url: String(item?.fromURL || item?.url || 'https://github.com/ushahidi/crisisnet'),
        raw: { provider: 'crisisnet', source: item?.source, tags: item?.tags, remoteID: item?.remoteID },
        dedupe_key: `crisisnet:${remoteKey}`,
      });
    }

    // b) IFRC GO v2 Emergencies
    const ifrcResults = Array.isArray(raw?.ifrcJson?.results) ? raw.ifrcJson.results : [];
    for (const ev of ifrcResults.slice(0, 25)) {
      const countryName = String(ev?.countries?.[0]?.name || '');
      const centroid = resolveCountryCentroid(countryName) || resolveCountryCentroid(String(ev?.name || ''));
      const dtype = String(ev?.dtype?.name || 'Emergency');
      const sevLabel = String(ev?.ifrc_severity_level_display || '').toLowerCase();
      const sevScore =
        sevLabel === 'red' ? 82 : sevLabel === 'orange' ? 72 : scoreConflict({ isDisasterRelief: true });
      const summaryText = String(ev?.summary || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const startedAt = safeIso(ev?.disaster_start_date || ev?.created_at);
      const updatedAt = safeIso(ev?.updated_at || ev?.disaster_start_date);
      out.push({
        source: 'crisisnet-humanitarian',
        domain: 'conflict',
        type: 'humanitarian_crisis',
        title: String(ev?.name || `IFRC: ${dtype} (${countryName || 'Global'})`).slice(0, 220),
        summary:
          summaryText.slice(0, 480) ||
          `IFRC GO ${dtype}${countryName ? ` · ${countryName}` : ''}${ev?.num_affected ? ` · Affected: ${Number(ev.num_affected).toLocaleString()}` : ''}`,
        lat: centroid ? centroid[0] : null,
        lng: centroid ? centroid[1] : null,
        severity: sevScore,
        sensitivity: 'normal',
        started_at: startedAt,
        updated_at: updatedAt,
        url: `https://go.ifrc.org/emergencies/${encodeURIComponent(String(ev?.id || ''))}`,
        raw: {
          provider: 'ifrc-go',
          id: ev?.id,
          dtype,
          country: countryName,
          severity_display: ev?.ifrc_severity_level_display || null,
          num_affected: ev?.num_affected ?? null,
          glide: ev?.glide || null,
        },
        dedupe_key: `ifrc:${ev?.id}`,
      });
    }

    // c) ReliefWeb Public Disasters RSS (no API appname required)
    if (typeof raw?.reliefWebRss === 'string' && raw.reliefWebRss) {
      const rssItems = extractXmlItems(raw.reliefWebRss, 'item').slice(0, 20);
      for (const item of rssItems) {
        const title = extractTag(item, 'title');
        const link = extractTag(item, 'link') || 'https://reliefweb.int/disasters';
        const desc = extractTag(item, 'description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const pubDate = safeIso(extractTag(item, 'pubDate'));
        if (!title) continue;
        const centroid = resolveCountryCentroid(title);
        out.push({
          source: 'crisisnet-humanitarian',
          domain: 'conflict',
          type: 'humanitarian_crisis',
          title: `ReliefWeb: ${title}`.slice(0, 220),
          summary: desc.slice(0, 480) || `UN OCHA Humanitarian Disaster Alert · ${title}`,
          lat: centroid ? centroid[0] : null,
          lng: centroid ? centroid[1] : null,
          severity: scoreConflict({ isDisasterRelief: true }),
          sensitivity: 'normal',
          started_at: pubDate,
          updated_at: pubDate,
          url: link,
          raw: { provider: 'reliefweb-rss', title, pubDate },
          dedupe_key: `rw-rss:${link}`,
        });
      }
    }

    return out;
  },
};

// 3. UCDP Georeferenced Event Dataset (requires UCDP_API_TOKEN)
export const ucdpWorker: WorkerModule<any> = {
  name: 'ucdp-events',
  domain: 'conflict',
  phase: 3,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  requiresKey: 'UCDP_API_TOKEN',
  async fetch() {
    const token = (process.env.UCDP_API_TOKEN || '').trim();
    if (!token) {
      throw new Error('UCDP_API_TOKEN not configured (UCDP API requires x-ucdp-access-token)');
    }
    const res = await fetchWithTimeout('https://ucdpapi.pcr.uu.se/api/gedevents/24.1?pagesize=30', {
      headers: { 'x-ucdp-access-token': token },
    });
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const rows = Array.isArray(raw?.Result) ? raw.Result : [];
    return rows
      .filter((r: any) => Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)))
      .map((r: any) => {
        const fatalities = Number(r.best || r.high || 0);
        const iso = safeIso(r.date_end || r.date_start);
        return {
          source: 'ucdp-events',
          domain: 'conflict',
          type: 'armed_conflict',
          title: `${r.conflict_name || r.dyad_name || 'UCDP Event'} (${r.country || ''})`.slice(0, 220),
          summary: `UCDP recorded conflict event in ${r.where_coordinates || r.country || 'sector'} · Estimated fatalities: ${fatalities}`,
          lat: Number(r.latitude),
          lng: Number(r.longitude),
          severity: scoreConflict({ fatalities, eventType: 'Battles' }),
          sensitivity: fatalities > 0 ? 'sensitive' : 'normal',
          started_at: safeIso(r.date_start),
          updated_at: iso,
          url: 'https://ucdp.uu.se/',
          raw: { id: r.id, conflict_name: r.conflict_name, fatalities, country: r.country },
          dedupe_key: `ucdp:${r.id}`,
        };
      });
  },
};

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

// 4. Sanctions Watch (OpenSanctions US OFAC SDN public feed + optional API enrichment)
export const sanctionsWorker: WorkerModule<{ ofacXml?: string; ofacCsv?: string; openSanctions: any }> = {
  name: 'ofac-opensanctions',
  domain: 'conflict',
  phase: 3,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const csvPromise = fetchWithTimeout('https://data.opensanctions.org/datasets/latest/us_ofac_sdn/targets.simple.csv', {
      headers: { Range: 'bytes=0-18000' },
      timeoutMs: 9000,
    })
      .then((r) => r.text())
      .catch(() => '');

    const osKey = (process.env.OPENSANCTIONS_API_KEY || '').trim();
    const osPromise = osKey
      ? fetchWithTimeout('https://api.opensanctions.org/search/default?q=sanctions&limit=10', {
          headers: { Authorization: `ApiKey ${osKey}` },
        })
          .then((r) => r.json())
          .catch(() => null)
      : Promise.resolve(null);

    const [ofacCsv, openSanctions] = await Promise.all([csvPromise, osPromise]);
    if (!ofacCsv && !openSanctions) {
      throw new Error('OFAC SDN dataset and OpenSanctions endpoints unavailable');
    }
    return { ofacCsv, openSanctions };
  },
  normalize(raw: { ofacXml?: string; ofacCsv?: string; openSanctions: any }): NewEvent[] {
    const out: NewEvent[] = [];

    if (raw?.ofacCsv) {
      const lines = raw.ofacCsv.split(/\r?\n/).filter(Boolean);
      // Drop final possibly truncated line from HTTP Range fetch
      const completeLines = lines.length > 2 ? lines.slice(0, -1) : lines;
      const headers = parseCsvLine(completeLines[0] || '').map((h) => h.trim());
      const idx = (name: string) => headers.indexOf(name);
      for (const line of completeLines.slice(1, 25)) {
        const cols = parseCsvLine(line);
        const id = cols[idx('id')];
        const schema = cols[idx('schema')] || 'Entity';
        const name = cols[idx('name')];
        const countries = cols[idx('countries')] || '';
        const programIds = cols[idx('program_ids')] || '';
        const sanctions = cols[idx('sanctions')] || '';
        const firstSeen = safeIso(cols[idx('first_seen')]);
        const lastSeen = safeIso(cols[idx('last_seen')] || cols[idx('last_change')]);
        if (!id || !name) continue;
        out.push({
          source: 'ofac-opensanctions',
          domain: 'conflict',
          type: 'sanctions_action',
          title: `OFAC SDN: ${name}`.slice(0, 220),
          summary: `${schema}${countries ? ` (${countries.toUpperCase()})` : ''} · ${sanctions || programIds || 'US Treasury OFAC SDN List'}`.slice(0, 480),
          lat: 38.8977,
          lng: -77.0335,
          severity: scoreConflict({ isSanction: true }),
          sensitivity: 'normal',
          started_at: firstSeen,
          updated_at: lastSeen,
          url: `https://www.opensanctions.org/entities/${encodeURIComponent(id)}/`,
          raw: { source: 'OFAC SDN', id, schema, countries, programIds },
          dedupe_key: `ofac-sdn:${id}`,
        });
      }
    }

    if (raw?.ofacXml) {
      const items = extractXmlItems(raw.ofacXml, 'item').slice(0, 20);
      for (const item of items) {
        const title = extractTag(item, 'title');
        const link = extractTag(item, 'link') || 'https://ofac.treasury.gov/recent-actions';
        const desc = extractTag(item, 'description').replace(/<[^>]+>/g, '');
        const pubDate = safeIso(extractTag(item, 'pubDate'));
        if (!title) continue;
        out.push({
          source: 'ofac-opensanctions',
          domain: 'conflict',
          type: 'sanctions_action',
          title: `OFAC: ${title}`.slice(0, 220),
          summary: desc.slice(0, 480) || 'US Treasury OFAC sanctions designation or update.',
          lat: 38.8977,
          lng: -77.0335,
          severity: scoreConflict({ isSanction: true }),
          sensitivity: 'normal',
          started_at: pubDate,
          updated_at: pubDate,
          url: link,
          raw: { source: 'OFAC', title, pubDate },
          dedupe_key: `ofac:${link}`,
        });
      }
    }

    const osResults = Array.isArray(raw?.openSanctions?.results) ? raw.openSanctions.results : [];
    for (const r of osResults) {
      out.push({
        source: 'ofac-opensanctions',
        domain: 'conflict',
        type: 'sanctions_entity',
        title: `OpenSanctions: ${r.caption || r.id}`,
        summary: `Schema: ${r.schema} · Datasets: ${(r.datasets || []).slice(0, 3).join(', ')}`,
        lat: null,
        lng: null,
        severity: scoreConflict({ isSanction: true }),
        sensitivity: 'normal',
        started_at: safeIso(r.first_seen),
        updated_at: safeIso(r.last_seen),
        url: `https://www.opensanctions.org/entities/${encodeURIComponent(String(r.id))}/`,
        raw: r,
        dedupe_key: `opensanctions:${r.id}`,
      });
    }
    return out;
  },
};

export const phase3Workers: WorkerModule<any>[] = [
  gdeltWorker,
  crisisnetWorker,
  ucdpWorker,
  sanctionsWorker,
];
