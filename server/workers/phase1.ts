import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreEarthquake, scoreNasaFirms, scoreWeatherAlert, SEVERITY_CONFIG } from '../severity';
import { fetchWithTimeout } from './runner';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

function safeIso(input: string | number | undefined | null): string {
  if (!input) return new Date().toISOString();
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export function extractTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

export function extractXmlItems(xml: string, itemTag = 'item'): string[] {
  const re = new RegExp(`<${itemTag}[^>]*>[\\s\\S]*?<\\/${itemTag}>`, 'gi');
  return xml.match(re) || [];
}

// 1. USGS Earthquakes GeoJSON
export const usgsWorker: WorkerModule<any> = {
  name: 'usgs-earthquakes',
  domain: 'hazards',
  phase: 1,
  schedule: '2m',
  scheduleMs: 2 * 60 * 1000,
  minIntervalMs: 30 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=2.5&limit=100&orderby=time'
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const features = Array.isArray(raw?.features) ? raw.features : [];
    const results: NewEvent[] = [];
    for (const f of features) {
      const coords = f?.geometry?.coordinates;
      const props = f?.properties || {};
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      const depthKm = Number(coords[2] ?? 0);
      const mag = Number(props.mag ?? 0);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const severity = scoreEarthquake({
        mag,
        depthKm,
        tsunami: Number(props.tsunami || 0),
        alert: props.alert,
        felt: props.felt,
      });

      results.push({
        source: 'usgs-earthquakes',
        domain: 'hazards',
        type: 'earthquake',
        title: String(props.title || `M${mag.toFixed(1)} - ${props.place || 'Unknown'}`).slice(0, 220),
        summary: `Magnitude ${mag.toFixed(1)} at ${depthKm.toFixed(1)}km depth near ${props.place || 'unknown sector'}${props.tsunami ? ' (Tsunami advisory)' : ''}.`,
        lat,
        lng,
        severity,
        sensitivity: 'normal',
        started_at: safeIso(props.time),
        updated_at: safeIso(props.updated || props.time),
        url: String(props.url || 'https://earthquake.usgs.gov'),
        raw: { mag, depthKm, place: props.place, tsunami: props.tsunami, alert: props.alert, felt: props.felt },
        dedupe_key: `usgs:${f.id || `${lat.toFixed(3)}:${lng.toFixed(3)}:${props.time}`}`,
      });
    }
    return results;
  },
};

// 2. EMSC Seismic Portal GeoJSON
export const emscWorker: WorkerModule<any> = {
  name: 'emsc-seismic',
  domain: 'hazards',
  phase: 1,
  schedule: '3m',
  scheduleMs: 3 * 60 * 1000,
  minIntervalMs: 45 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://www.seismicportal.eu/fdsnws/event/1/query?limit=50&format=json&minmag=3.5'
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const features = Array.isArray(raw?.features) ? raw.features : [];
    return features
      .map((f: any): NewEvent | null => {
        const coords = f?.geometry?.coordinates;
        const p = f?.properties || {};
        if (!Array.isArray(coords) || coords.length < 2) return null;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        const depthKm = Math.abs(Number(p.depth ?? coords[2] ?? 10));
        const mag = Number(p.mag ?? 0);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        return {
          source: 'emsc-seismic',
          domain: 'hazards',
          type: 'earthquake',
          title: `EMSC M${mag.toFixed(1)} - ${p.flynn_region || 'Seismic Event'}`,
          summary: `EMSC detected ${p.magtype || 'M'}${mag.toFixed(1)} earthquake (${depthKm.toFixed(1)}km depth) in ${p.flynn_region || 'global sector'}.`,
          lat,
          lng,
          severity: scoreEarthquake({ mag, depthKm }),
          sensitivity: 'normal',
          started_at: safeIso(p.time),
          updated_at: safeIso(p.lastupdate || p.time),
          url: `https://www.emsc-csem.org/Earthquake_information/earthquake.php?id=${encodeURIComponent(String(f.id || p.source_id || ''))}`,
          raw: { mag, depthKm, region: p.flynn_region, auth: p.auth },
          dedupe_key: `emsc:${f.id || p.unid || `${lat.toFixed(2)}:${lng.toFixed(2)}:${p.time}`}`,
        };
      })
      .filter((x: NewEvent | null): x is NewEvent => x !== null);
  },
};

// 3. GDACS Global Disaster Alerts (RSS primary + GeoJSON SEARCH fallback)
export const gdacsWorker: WorkerModule<any> = {
  name: 'gdacs-alerts',
  domain: 'hazards',
  phase: 1,
  schedule: '5m',
  scheduleMs: 5 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  async fetch() {
    try {
      const rssRes = await fetchWithTimeout('https://www.gdacs.org/xml/rss.xml', { timeoutMs: 8000 });
      const rssXml = await rssRes.text();
      if (rssXml.includes('<item>')) {
        return { rssXml };
      }
    } catch {
      // fall through to GDACS SEARCH GeoJSON
    }
    const res = await fetchWithTimeout(
      'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ,TC,FL,VO,WF&alertlevel=Green;Orange;Red',
      { timeoutMs: 12000 }
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const eventTypeMap: Record<string, string> = {
      EQ: 'earthquake',
      TC: 'cyclone',
      FL: 'flood',
      VO: 'volcano',
      WF: 'wildfire',
      DR: 'drought',
    };

    if (typeof raw?.rssXml === 'string') {
      const items = extractXmlItems(raw.rssXml, 'item').slice(0, 60);
      const out: NewEvent[] = [];
      for (const item of items) {
        const title = extractTag(item, 'title');
        if (!title) continue;
        const desc = extractTag(item, 'description').replace(/<[^>]+>/g, '');
        const link = extractTag(item, 'link').replace(/&amp;/g, '&') || 'https://www.gdacs.org';
        const pubDate = safeIso(extractTag(item, 'pubDate'));
        const fromDate = safeIso(extractTag(item, 'gdacs:fromdate') || pubDate);
        const toDate = safeIso(extractTag(item, 'gdacs:todate') || pubDate);
        const lat = Number(extractTag(item, 'geo:lat'));
        const lng = Number(extractTag(item, 'geo:long'));
        const eventTypeCode = extractTag(item, 'gdacs:eventtype') || extractTag(item, 'dc:subject').slice(0, 2) || 'EQ';
        const eventId = extractTag(item, 'gdacs:eventid') || extractTag(item, 'guid') || title;
        const alertLevelRaw = extractTag(item, 'gdacs:alertlevel') || (title.match(/^(Red|Orange|Green)\b/i)?.[1] ?? 'Green');
        const alertLevel = alertLevelRaw.charAt(0).toUpperCase() + alertLevelRaw.slice(1).toLowerCase();
        const country = extractTag(item, 'gdacs:country') || 'International';
        const eventType = eventTypeMap[eventTypeCode] || 'disaster';
        const severity =
          SEVERITY_CONFIG.hazards.gdacs.alertLevelScore[alertLevel] ??
          SEVERITY_CONFIG.hazards.gdacs.fallback;

        out.push({
          source: 'gdacs-alerts',
          domain: 'hazards',
          type: eventType,
          title: title.slice(0, 220),
          summary: `${alertLevel} Alert · ${country} · ${desc || 'Global Disaster Alert'}`.slice(0, 480),
          lat: Number.isFinite(lat) ? lat : null,
          lng: Number.isFinite(lng) ? lng : null,
          severity,
          sensitivity: 'normal',
          started_at: fromDate,
          updated_at: toDate,
          url: link,
          raw: { eventid: eventId, eventtype: eventTypeCode, alertlevel: alertLevel, country },
          dedupe_key: `gdacs:${eventTypeCode}:${eventId}`,
        });
      }
      return out;
    }

    const features = Array.isArray(raw?.features) ? raw.features : [];
    const results: NewEvent[] = [];
    for (const f of features.slice(0, 60)) {
      const p = f?.properties || {};
      const coords = f?.geometry?.coordinates;
      const lng = Array.isArray(coords) ? Number(coords[0]) : null;
      const lat = Array.isArray(coords) ? Number(coords[1]) : null;
      const alertLevel = String(p.alertlevel || 'Green');
      const severity =
        SEVERITY_CONFIG.hazards.gdacs.alertLevelScore[alertLevel] ??
        SEVERITY_CONFIG.hazards.gdacs.fallback;

      const eventType = eventTypeMap[String(p.eventtype || '')] || 'disaster';

      results.push({
        source: 'gdacs-alerts',
        domain: 'hazards',
        type: eventType,
        title: String(p.name || p.htmldescription || `GDACS ${alertLevel} ${eventType}`).replace(/<[^>]+>/g, '').slice(0, 220),
        summary: `${alertLevel} Alert · ${p.country || 'International'} · ${String(p.severitydata?.severitytext || p.description || 'Global Disaster Alert')}`.slice(0, 480),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        severity,
        sensitivity: 'normal',
        started_at: safeIso(p.fromdate),
        updated_at: safeIso(p.todate || p.fromdate),
        url: String(p.url?.report || 'https://www.gdacs.org'),
        raw: { eventid: p.eventid, eventtype: p.eventtype, alertlevel: alertLevel, country: p.country },
        dedupe_key: `gdacs:${p.eventtype || 'EV'}:${p.eventid || p.name}`,
      });
    }
    return results;
  },
};

// 4. NASA EONET + NASA FIRMS Wildfires
export const nasaFirmsEonetWorker: WorkerModule<{ eonet: any; firmsCsv: string | null }> = {
  name: 'nasa-firms-eonet',
  domain: 'hazards',
  phase: 1,
  schedule: '5m',
  scheduleMs: 5 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  async fetch() {
    const eonetPromise = fetchWithTimeout('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=60')
      .then((r) => r.json())
      .catch(() => ({ events: [] }));

    const firmsKey = process.env.NASA_FIRMS_API_KEY || process.env.NASA_MAP_API_KEY || '';
    const firmsPromise = firmsKey
      ? fetchWithTimeout(
          `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(firmsKey)}/VIIRS_NOAA20_NRT/world/1`,
          { timeoutMs: 10000 }
        )
          .then((r) => r.text())
          .catch(() => null)
      : Promise.resolve(null);

    const [eonet, firmsCsv] = await Promise.all([eonetPromise, firmsPromise]);
    return { eonet, firmsCsv };
  },
  normalize(raw: { eonet: any; firmsCsv: string | null }): NewEvent[] {
    const out: NewEvent[] = [];

    // EONET natural events
    const events = Array.isArray(raw?.eonet?.events) ? raw.eonet.events : [];
    for (const ev of events) {
      const geoms = Array.isArray(ev?.geometry) ? ev.geometry : [];
      if (geoms.length === 0) continue;
      const latest = geoms[geoms.length - 1];
      const coords = latest?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const catId = String(ev.categories?.[0]?.id || 'other');
      const baseSeverity = SEVERITY_CONFIG.hazards.eonetCategoryBase[catId] ?? 42;
      const mappedType =
        catId === 'severeStorms'
          ? 'storm'
          : catId === 'wildfires'
            ? 'wildfire'
            : catId === 'volcanoes'
              ? 'volcano'
              : catId === 'floods'
                ? 'flood'
                : 'hazard';

      out.push({
        source: 'nasa-firms-eonet',
        domain: 'hazards',
        type: mappedType,
        title: String(ev.title || 'NASA EONET Anomaly').slice(0, 220),
        summary: String(ev.description || ev.categories?.[0]?.title || 'Active Earth observation anomaly'),
        lat,
        lng,
        severity: baseSeverity,
        sensitivity: 'normal',
        started_at: safeIso(geoms[0]?.date),
        updated_at: safeIso(latest?.date),
        url: String(ev.link || 'https://eonet.gsfc.nasa.gov'),
        raw: { category: catId, eonetId: ev.id },
        dedupe_key: `eonet:${ev.id}`,
      });
    }

    // FIRMS CSV hotspots (take top 40 highest FRP points globally)
    if (raw?.firmsCsv && raw.firmsCsv.includes('latitude,longitude')) {
      const lines = raw.firmsCsv.trim().split('\n');
      const headers = lines[0].split(',').map((h) => h.trim());
      const latIdx = headers.indexOf('latitude');
      const lngIdx = headers.indexOf('longitude');
      const frpIdx = headers.indexOf('frp');
      const confIdx = headers.indexOf('confidence');
      const dateIdx = headers.indexOf('acq_date');
      const timeIdx = headers.indexOf('acq_time');

      const parsedRows = lines
        .slice(1)
        .map((line) => line.split(','))
        .filter((cols) => cols.length >= headers.length && latIdx >= 0 && lngIdx >= 0)
        .map((cols) => ({
          lat: Number(cols[latIdx]),
          lng: Number(cols[lngIdx]),
          frp: frpIdx >= 0 ? Number(cols[frpIdx]) : 0,
          confidence: confIdx >= 0 ? cols[confIdx] : 'n',
          date: dateIdx >= 0 ? cols[dateIdx] : '',
          time: timeIdx >= 0 ? cols[timeIdx] : '0000',
        }))
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng))
        .sort((a, b) => b.frp - a.frp)
        .slice(0, 40);

      for (const r of parsedRows) {
        const hh = r.time.padStart(4, '0').slice(0, 2);
        const mm = r.time.padStart(4, '0').slice(2, 4);
        const iso = r.date ? safeIso(`${r.date}T${hh}:${mm}:00Z`) : new Date().toISOString();
        out.push({
          source: 'nasa-firms-eonet',
          domain: 'hazards',
          type: 'wildfire',
          title: `VIIRS Thermal Hotspot (FRP ${r.frp.toFixed(1)} MW)`,
          summary: `NASA FIRMS VIIRS thermal detection · FRP ${r.frp.toFixed(1)} MW · confidence ${r.confidence}`,
          lat: r.lat,
          lng: r.lng,
          severity: scoreNasaFirms({ frp: r.frp, confidence: r.confidence }),
          sensitivity: 'normal',
          started_at: iso,
          updated_at: iso,
          url: 'https://firms.modaps.eosdis.nasa.gov/map/',
          raw: r,
          dedupe_key: `firms:${r.lat.toFixed(2)}:${r.lng.toFixed(2)}:${r.date}`,
        });
      }
    }

    return out;
  },
};

// 5. NWS Active Weather Alerts (api.weather.gov)
export const nwsAlertsWorker: WorkerModule<any> = {
  name: 'nws-alerts',
  domain: 'weather',
  phase: 1,
  schedule: '4m',
  scheduleMs: 4 * 60 * 1000,
  minIntervalMs: 45 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe',
      {
        headers: {
          Accept: 'application/geo+json',
          'User-Agent': 'MilzSentryCommand/2.0 (ops@milzsentry.local)',
        },
      }
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const features = Array.isArray(raw?.features) ? raw.features : [];
    const results: NewEvent[] = [];

    for (const f of features.slice(0, 60)) {
      const p = f?.properties || {};
      let lat: number | null = null;
      let lng: number | null = null;
      const geom = f?.geometry;
      if (geom?.type === 'Polygon' && Array.isArray(geom.coordinates?.[0]?.[0])) {
        const ring = geom.coordinates[0] as [number, number][];
        lng = ring.reduce((acc, c) => acc + c[0], 0) / ring.length;
        lat = ring.reduce((acc, c) => acc + c[1], 0) / ring.length;
      } else if (geom?.type === 'Point' && Array.isArray(geom.coordinates)) {
        lng = Number(geom.coordinates[0]);
        lat = Number(geom.coordinates[1]);
      }

      results.push({
        source: 'nws-alerts',
        domain: 'weather',
        type: 'weather_alert',
        title: String(p.headline || p.event || 'NWS Weather Alert').slice(0, 220),
        summary: String(p.areaDesc ? `${p.event} · ${p.areaDesc}` : p.description || '').slice(0, 480),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        severity: scoreWeatherAlert(p.severity),
        sensitivity: 'normal',
        started_at: safeIso(p.effective || p.sent),
        updated_at: safeIso(p.sent || p.onset),
        url: String(p['@id'] || 'https://www.weather.gov'),
        raw: { event: p.event, severity: p.severity, certainty: p.certainty, urgency: p.urgency, areaDesc: p.areaDesc },
        dedupe_key: `nws:${p.id || f.id}`,
      });
    }
    return results;
  },
};

// 6. Open-Meteo Global Hub Atmospheric Telemetry
const MONITORED_WEATHER_HUBS = [
  { name: 'Washington D.C.', lat: 38.9072, lng: -77.0369 },
  { name: 'London', lat: 51.5072, lng: -0.1276 },
  { name: 'Kyiv', lat: 50.4501, lng: 30.5234 },
  { name: 'Tokyo', lat: 35.6895, lng: 139.6917 },
  { name: 'Taipei', lat: 25.033, lng: 121.5654 },
  { name: 'Strait of Hormuz', lat: 26.56, lng: 56.45 },
  { name: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { name: 'Reykjavik', lat: 64.1466, lng: -21.9426 },
];

export const openMeteoWorker: WorkerModule<any[]> = {
  name: 'open-meteo',
  domain: 'weather',
  phase: 1,
  schedule: '10m',
  scheduleMs: 10 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  async fetch() {
    const lats = MONITORED_WEATHER_HUBS.map((h) => h.lat).join(',');
    const lngs = MONITORED_WEATHER_HUBS.map((h) => h.lng).join(',');
    const res = await fetchWithTimeout(
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,weather_code&timezone=UTC`
    );
    const json = await res.json();
    return Array.isArray(json) ? json : [json];
  },
  normalize(raw: any[]): NewEvent[] {
    const items = Array.isArray(raw) ? raw : [];
    const results: NewEvent[] = [];
    items.forEach((entry, idx) => {
      const hub = MONITORED_WEATHER_HUBS[idx];
      if (!hub || !entry?.current) return;
      const cur = entry.current;
      const wind = Number(cur.wind_speed_10m ?? 0);
      const gusts = Number(cur.wind_gusts_10m ?? 0);
      const precip = Number(cur.precipitation ?? 0);
      const temp = Number(cur.temperature_2m ?? 0);
      const severity = scoreWeatherAlert(undefined, Math.max(wind, gusts * 0.8), precip);
      const nowIso = safeIso(cur.time);

      results.push({
        source: 'open-meteo',
        domain: 'weather',
        type: 'atmospheric_telemetry',
        title: `${hub.name} Weather (${temp.toFixed(1)}°C · Wind ${wind.toFixed(0)} km/h)`,
        summary: `Temp ${temp.toFixed(1)}°C, wind ${wind.toFixed(1)} km/h (gusts ${gusts.toFixed(1)} km/h), precip ${precip.toFixed(1)} mm.`,
        lat: hub.lat,
        lng: hub.lng,
        severity,
        sensitivity: 'normal',
        started_at: nowIso,
        updated_at: nowIso,
        url: `https://open-meteo.com/`,
        raw: { hub: hub.name, ...cur },
        dedupe_key: `openmeteo:${hub.name.toLowerCase().replace(/\s+/g, '-')}`,
      });
    });
    return results;
  },
};

// 7. RainViewer Radar Tile Index
export const rainViewerWorker: WorkerModule<any> = {
  name: 'rainviewer-radar',
  domain: 'weather',
  phase: 1,
  schedule: '5m',
  scheduleMs: 5 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  async fetch() {
    const res = await fetchWithTimeout('https://api.rainviewer.com/public/weather-maps.json');
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const past = Array.isArray(raw?.radar?.past) ? raw.radar.past : [];
    const latest = past[past.length - 1];
    if (!latest?.path) return [];
    const host = String(raw.host || 'https://tilecache.rainviewer.com');
    const tileTemplate = `${host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
    const ts = safeIso((latest.time || Math.floor(Date.now() / 1000)) * 1000);

    return [
      {
        source: 'rainviewer-radar',
        domain: 'weather',
        type: 'radar_mosaic',
        title: `RainViewer Global Radar Frame (${ts.slice(11, 16)} UTC)`,
        summary: `Active global precipitation radar tile mosaic synchronized at ${ts}.`,
        lat: null,
        lng: null,
        severity: 20,
        sensitivity: 'normal',
        started_at: ts,
        updated_at: ts,
        url: 'https://www.rainviewer.com/weather-radar-map-live.html',
        raw: { tileTemplate, frameTime: latest.time, host },
        dedupe_key: 'rainviewer:latest-frame',
      },
    ];
  },
};

export const phase1Workers: WorkerModule<any>[] = [
  usgsWorker,
  emscWorker,
  gdacsWorker,
  nasaFirmsEonetWorker,
  nwsAlertsWorker,
  openMeteoWorker,
  rainViewerWorker,
];
