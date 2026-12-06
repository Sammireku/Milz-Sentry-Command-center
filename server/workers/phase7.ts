import type { UnifiedEvent, WorkerModule } from '../types';
import { SEVERITY_CONFIG } from '../severity';
import { fetchWithTimeout } from './runner';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

export interface OfficialCamRecord {
  id: string;
  title: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  category: 'storm' | 'volcano' | 'wildfire' | 'traffic' | 'river' | 'harbor';
  provider: string;
  embedUrl: string;
  thumbnailUrl?: string;
  sourceUrl: string;
}

// Curated official public live embeds (USGS, Explore.org, State DOT / Traffic, Official Public Streams)
export const OFFICIAL_PUBLIC_CAMS: OfficialCamRecord[] = [
  {
    id: 'explore-katmai-river',
    title: 'Explore.org Brooks Falls River Telemetry Cam',
    city: 'Katmai',
    country: 'United States',
    lat: 58.5542,
    lng: -155.7897,
    category: 'river',
    provider: 'Explore.org',
    embedUrl: 'https://www.youtube-nocookie.com/embed/73-EekdRyU8?autoplay=0&mute=1',
    sourceUrl: 'https://explore.org/livecams/brown-bears/brown-bear-salmon-cam-brooks-falls',
  },
  {
    id: 'usgs-kilauea-volcano',
    title: 'USGS Hawaiian Volcano Observatory — Kilauea Summit',
    city: 'Hawaii Island',
    country: 'United States',
    lat: 19.4069,
    lng: -155.2834,
    category: 'volcano',
    provider: 'USGS HVO / YouTube Official',
    embedUrl: 'https://www.youtube-nocookie.com/embed/live_stream?channel=UC7xV4Q1h7a0m1S5kF4D0s8A',
    sourceUrl: 'https://www.usgs.gov/volcanoes/kilauea/webcams',
  },
  {
    id: 'caltrans-bay-area',
    title: 'Caltrans District 4 Bay Bridge Corridor',
    city: 'San Francisco',
    country: 'United States',
    lat: 37.7983,
    lng: -122.3778,
    category: 'traffic',
    provider: 'Caltrans DOT 511',
    embedUrl: 'https://cwwp2.dot.ca.gov/vm/iframemap.htm',
    sourceUrl: 'https://cwwp2.dot.ca.gov/',
  },
  {
    id: 'shibuya-crossing-public',
    title: 'Tokyo Shibuya Arterial Public Feed',
    city: 'Tokyo',
    country: 'Japan',
    lat: 35.6595,
    lng: 139.7005,
    category: 'traffic',
    provider: 'Public YouTube Live',
    embedUrl: 'https://www.youtube-nocookie.com/embed/HpdO5Kq3o7Y?autoplay=0&mute=1',
    sourceUrl: 'https://www.youtube.com/watch?v=HpdO5Kq3o7Y',
  },
  {
    id: 'earthcam-times-square-public',
    title: 'Midtown Manhattan Public Corridor Feed',
    city: 'New York',
    country: 'United States',
    lat: 40.758,
    lng: -73.9855,
    category: 'traffic',
    provider: 'Public Live Feed',
    embedUrl: 'https://www.youtube-nocookie.com/embed/1-iS7LArMPA?autoplay=0&mute=1',
    sourceUrl: 'https://www.youtube.com/watch?v=1-iS7LArMPA',
  },
];

// Official Public Cams Worker (Windy Webcams v3 + Caltrans 511 + Official Public Streams)
export const publicCamsWorker: WorkerModule<{ windy: any[]; caltrans: any[]; curated: OfficialCamRecord[] }> = {
  name: 'official-public-cams',
  domain: 'infrastructure',
  phase: 7,
  schedule: '20m',
  scheduleMs: 20 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const windyKey = process.env.WEBCAM_API_KEY || '';
    const windyPromise = windyKey
      ? fetchWithTimeout(
          'https://api.windy.com/webcams/api/v3/webcams?limit=20&include=images,location,player,urls',
          { headers: { 'x-windy-api-key': windyKey } }
        )
          .then((r) => r.json())
          .then((d) => (Array.isArray(d?.webcams) ? d.webcams : []))
          .catch(() => [])
      : Promise.resolve([]);

    // Caltrans public District 4 CCTV JSON feed
    const caltransPromise = fetchWithTimeout('https://cwwp2.dot.ca.gov/data/d4/cctv/cctvStatusD04.json', {
      timeoutMs: 6000,
    })
      .then((r) => r.json())
      .then((d) => (Array.isArray(d?.data) ? d.data.slice(0, 12) : []))
      .catch(() => []);

    const [windy, caltrans] = await Promise.all([windyPromise, caltransPromise]);
    return { windy, caltrans, curated: OFFICIAL_PUBLIC_CAMS };
  },
  normalize(raw: { windy: any[]; caltrans: any[]; curated: OfficialCamRecord[] }): NewEvent[] {
    const now = new Date().toISOString();
    const out: NewEvent[] = [];

    for (const c of raw?.curated || []) {
      out.push({
        source: 'official-public-cams',
        domain: 'infrastructure',
        type: 'webcam',
        title: c.title,
        summary: `${c.provider} · ${c.city}, ${c.country} (${c.category})`,
        lat: c.lat,
        lng: c.lng,
        severity: SEVERITY_CONFIG.infrastructure.base,
        sensitivity: 'normal',
        started_at: now,
        updated_at: now,
        url: c.sourceUrl,
        raw: { ...c },
        dedupe_key: `cam:${c.id}`,
      });
    }

    for (const w of raw?.windy || []) {
      const lat = Number(w.location?.latitude);
      const lng = Number(w.location?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      out.push({
        source: 'official-public-cams',
        domain: 'infrastructure',
        type: 'webcam',
        title: String(w.title || 'Windy Public Webcam').slice(0, 220),
        summary: `Windy Webcams · ${w.location?.city || 'Metro'}, ${w.location?.country || ''}`,
        lat,
        lng,
        severity: SEVERITY_CONFIG.infrastructure.base,
        sensitivity: 'normal',
        started_at: now,
        updated_at: now,
        url: String(w.urls?.detail || 'https://www.windy.com/webcams'),
        raw: {
          id: `windy-${w.webcamId || w.id}`,
          provider: 'Windy Webcams',
          category: 'weather',
          embedUrl: w.player?.live?.embed || w.player?.day?.embed || '',
          thumbnailUrl: w.images?.current?.preview || '',
          city: w.location?.city,
          country: w.location?.country,
        },
        dedupe_key: `cam:windy:${w.webcamId || w.id}`,
      });
    }

    for (const ct of raw?.caltrans || []) {
      const loc = ct?.cctv?.location || {};
      const img = ct?.cctv?.imageData?.static || {};
      const lat = Number(loc.latitude);
      const lng = Number(loc.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      out.push({
        source: 'official-public-cams',
        domain: 'infrastructure',
        type: 'webcam',
        title: `DOT 511: ${loc.locationName || 'Highway Camera'}`,
        summary: `Caltrans District 4 · ${loc.nearbyPlace || 'Bay Area'} · ${loc.county || 'CA'}`,
        lat,
        lng,
        severity: SEVERITY_CONFIG.infrastructure.base,
        sensitivity: 'normal',
        started_at: now,
        updated_at: now,
        url: 'https://cwwp2.dot.ca.gov/',
        raw: {
          id: `dot-${ct.cctv?.index}`,
          provider: 'Caltrans DOT 511',
          category: 'traffic',
          thumbnailUrl: img.currentImageURL || '',
          city: loc.nearbyPlace || 'Bay Area',
          country: 'United States',
        },
        dedupe_key: `cam:caltrans:${ct.cctv?.index}`,
      });
    }

    return out;
  },
};

export const phase7Workers: WorkerModule<any>[] = [publicCamsWorker];
