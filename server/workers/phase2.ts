import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreMovement } from '../severity';
import { fetchWithTimeout } from './runner';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

const CHOKEPOINTS = [
  { name: 'Strait of Hormuz', lat: 26.56, lng: 56.45 },
  { name: 'Bab-el-Mandeb', lat: 12.58, lng: 43.35 },
  { name: 'Suez Canal', lat: 30.58, lng: 32.34 },
  { name: 'Malacca Strait', lat: 2.5, lng: 101.5 },
  { name: 'Taiwan Strait', lat: 24.0, lng: 119.5 },
  { name: 'Bosphorus', lat: 41.05, lng: 29.04 },
];

export function isNearChokepoint(lat: number, lng: number): boolean {
  return CHOKEPOINTS.some((cp) => Math.hypot(lat - cp.lat, lng - cp.lng) <= 2.2);
}

// OpenSky Network with adsb.lol / airplanes.live fallback
export const aviationWorker: WorkerModule<{ provider: string; tracks: any[] }> = {
  name: 'aviation-adsb',
  domain: 'movement',
  phase: 2,
  schedule: '2m',
  scheduleMs: 2 * 60 * 1000,
  minIntervalMs: 45 * 1000,
  async fetch() {
    try {
      const res = await fetchWithTimeout('https://opensky-network.org/api/states/all', { timeoutMs: 6000 });
      const data = await res.json();
      if (Array.isArray(data?.states) && data.states.length > 0) {
        return {
          provider: 'opensky',
          tracks: data.states
            .filter((s: any[]) => s[5] != null && s[6] != null && !s[8])
            .slice(0, 80)
            .map((s: any[]) => ({
              icao24: s[0],
              callsign: String(s[1] || 'UNKN').trim(),
              country: s[2] || 'Unknown',
              lng: Number(s[5]),
              lat: Number(s[6]),
              altMeters: Number(s[7] ?? s[13] ?? 0),
              velocityMs: Number(s[9] ?? 0),
              heading: Number(s[10] ?? 0),
              squawk: s[14] ? String(s[14]) : null,
            })),
        };
      }
    } catch {
      // Fall through to adsb.lol / airplanes.live
    }

    const fallbackUrls = [
      { provider: 'adsb.lol', url: 'https://api.adsb.lol/v2/mil' },
      { provider: 'airplanes.live', url: 'https://api.airplanes.live/v2/mil' },
    ];
    for (const fb of fallbackUrls) {
      try {
        const res = await fetchWithTimeout(fb.url, { timeoutMs: 6000 });
        const json = await res.json();
        const acList = Array.isArray(json?.ac) ? json.ac : [];
        if (acList.length > 0) {
          return {
            provider: fb.provider,
            tracks: acList
              .filter((a: any) => Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lon)))
              .slice(0, 80)
              .map((a: any) => ({
                icao24: String(a.hex || a.icao || 'unkn'),
                callsign: String(a.flight || a.r || a.hex || 'AIR').trim(),
                country: String(a.ownOp || a.dbFlags || 'ADSB'),
                lng: Number(a.lon),
                lat: Number(a.lat),
                altMeters: Math.round(Number(a.alt_baro || 0) * 0.3048),
                velocityMs: Math.round(Number(a.gs || 0) * 0.514444),
                heading: Number(a.track || 0),
                squawk: a.squawk ? String(a.squawk) : null,
              })),
          };
        }
      } catch {
        // try next fallback
      }
    }
    throw new Error('All aviation feeds (OpenSky, adsb.lol, airplanes.live) unavailable');
  },
  normalize(raw: { provider: string; tracks: any[] }): NewEvent[] {
    const tracks = Array.isArray(raw?.tracks) ? raw.tracks : [];
    const now = new Date().toISOString();
    return tracks
      .filter((t) => Number.isFinite(t.lat) && Number.isFinite(t.lng))
      .map((t) => {
        const severity = scoreMovement({ kind: 'flight', squawk: t.squawk });
        const sqText = t.squawk ? ` · Squawk ${t.squawk}` : '';
        return {
          source: 'aviation-adsb',
          domain: 'movement',
          type: 'flight',
          title: `${t.callsign || t.icao24} (${t.country})`,
          summary: `Track via ${raw.provider} · Alt ${Math.round(t.altMeters)}m · Speed ${Math.round(t.velocityMs * 1.94384)} kt${sqText}`,
          lat: t.lat,
          lng: t.lng,
          severity,
          sensitivity: 'normal',
          started_at: now,
          updated_at: now,
          url: `https://globe.adsbexchange.com/?icao=${encodeURIComponent(String(t.icao24))}`,
          raw: { ...t, provider: raw.provider },
          dedupe_key: `flight:${t.icao24}`,
        };
      });
  },
};

const VESSEL_BBOXES = [
  { name: 'Strait of Hormuz', latBottom: 25.2, latTop: 27.0, lonLeft: 55.3, lonRight: 57.5 },
  { name: 'Bab-el-Mandeb', latBottom: 11.8, latTop: 14.0, lonLeft: 42.5, lonRight: 44.5 },
  { name: 'Suez Canal', latBottom: 29.8, latTop: 31.5, lonLeft: 32.1, lonRight: 32.8 },
  { name: 'Malacca Strait', latBottom: 1.2, latTop: 4.2, lonLeft: 99.8, lonRight: 104.2 },
  { name: 'Taiwan Strait', latBottom: 22.5, latTop: 25.8, lonLeft: 118.2, lonRight: 121.0 },
  { name: 'Bosphorus', latBottom: 40.9, latTop: 41.3, lonLeft: 28.8, lonRight: 29.3 },
];

// VesselAPI REST Collector (replaces deprecated AISstream) + optional Global Fishing Watch enrichment
export const maritimeWorker: WorkerModule<any> = {
  name: 'maritime-ais',
  domain: 'movement',
  phase: 2,
  schedule: '3m',
  scheduleMs: 3 * 60 * 1000,
  minIntervalMs: 60 * 1000,
  requiresKey: 'VESSELAPI_API_KEY',
  async fetch() {
    const apiKey = (process.env.VESSELAPI_API_KEY || '').trim();
    if (!apiKey) {
      throw new Error('VESSELAPI_API_KEY not configured — set key to track live AIS vessels via VesselAPI');
    }

    const vessels = new Map<string, any>();
    let successCount = 0;
    let lastError = '';

    for (const box of VESSEL_BBOXES) {
      try {
        const params = new URLSearchParams({
          'filter.latBottom': String(box.latBottom),
          'filter.latTop': String(box.latTop),
          'filter.lonLeft': String(box.lonLeft),
          'filter.lonRight': String(box.lonRight),
          'pagination.limit': '12',
        });
        const res = await fetchWithTimeout(
          `https://api.vesselapi.com/v1/location/vessels/bounding-box?${params.toString()}`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/json',
            },
            timeoutMs: 6500,
          }
        );
        const json = await res.json();
        const list = Array.isArray(json?.vessels) ? json.vessels : Array.isArray(json?.data) ? json.data : [];
        successCount++;
        for (const v of list) {
          if (v?.suspected_glitch) continue;
          const mmsi = String(v?.mmsi || '').trim();
          const lat = Number(v?.latitude ?? v?.lat);
          const lng = Number(v?.longitude ?? v?.lng);
          if (mmsi && Number.isFinite(lat) && Number.isFinite(lng)) {
            vessels.set(mmsi, {
              mmsi,
              imo: v?.imo ?? null,
              name: String(v?.vessel_name || v?.name || `MMSI ${mmsi}`).trim(),
              lat,
              lng,
              sog: Number(v?.sog ?? 0),
              cog: Number(v?.cog ?? 0),
              heading: Number(v?.heading ?? v?.cog ?? 0),
              navStatus: v?.nav_status ?? null,
              timeUtc: v?.timestamp || v?.processed_timestamp || null,
              chokepoint: box.name,
            });
          }
        }
      } catch (err: any) {
        lastError = err?.message || 'VesselAPI request failed';
      }
    }

    if (successCount === 0) {
      throw new Error(lastError || 'All VesselAPI chokepoint requests failed');
    }

    // Optional Global Fishing Watch enrichment if key set
    const gfwKey = process.env.GFW_API_KEY || '';
    const vesselList = Array.from(vessels.values()).slice(0, 60);
    if (gfwKey && vesselList.length > 0) {
      try {
        const res = await fetchWithTimeout(
          `https://gateway.api.globalfishingwatch.org/v3/vessels/search?query=${encodeURIComponent(vesselList[0].mmsi)}&datasets[0]=public-global-vessel-identity:latest`,
          { headers: { Authorization: `Bearer ${gfwKey}` }, timeoutMs: 4000 }
        );
        const gfw = await res.json();
        vesselList[0].gfwMatch = gfw?.entries?.[0] || null;
      } catch {
        // Optional enrichment degrades silently
      }
    }

    return { vessels: vesselList };
  },
  normalize(raw: any): NewEvent[] {
    const items = Array.isArray(raw) ? raw : Array.isArray(raw?.vessels) ? raw.vessels : [];
    const now = new Date().toISOString();
    return items
      .map((v: any) => ({
        mmsi: String(v?.mmsi || '').trim(),
        imo: v?.imo ?? null,
        name: String(v?.vessel_name || v?.name || (v?.mmsi ? `MMSI ${v.mmsi}` : 'Vessel')).trim(),
        lat: Number(v?.latitude ?? v?.lat),
        lng: Number(v?.longitude ?? v?.lng),
        sog: Number(v?.sog ?? 0),
        cog: Number(v?.cog ?? 0),
        heading: Number(v?.heading ?? v?.cog ?? 0),
        timeUtc: v?.timestamp || v?.timeUtc || null,
        chokepoint: v?.chokepoint || null,
        rawSource: v,
      }))
      .filter((v) => v.mmsi && Number.isFinite(v.lat) && Number.isFinite(v.lng))
      .map((v) => {
        const nearCp = isNearChokepoint(v.lat, v.lng);
        const cpLabel = v.chokepoint ? ` · ${v.chokepoint}` : nearCp ? ' · Strategic Chokepoint' : '';
        const imoLabel = v.imo ? ` · IMO ${v.imo}` : '';
        return {
          source: 'maritime-ais',
          domain: 'movement',
          type: 'vessel',
          title: `${v.name} (MMSI ${v.mmsi})`,
          summary: `VesselAPI AIS · Speed ${v.sog.toFixed(1)} kt · Heading ${Math.round(v.heading)}°${imoLabel}${cpLabel}`,
          lat: v.lat,
          lng: v.lng,
          severity: scoreMovement({ kind: 'vessel', speed: v.sog, nearChokepoint: nearCp }),
          sensitivity: 'normal',
          started_at: v.timeUtc ? new Date(v.timeUtc).toISOString() : now,
          updated_at: now,
          url: `https://www.marinetraffic.com/en/ais/details/ships/mmsi:${encodeURIComponent(v.mmsi)}`,
          raw: v.rawSource,
          dedupe_key: `ais:${v.mmsi}`,
        };
      });
  },
};

export const phase2Workers: WorkerModule<any>[] = [aviationWorker, maritimeWorker];
