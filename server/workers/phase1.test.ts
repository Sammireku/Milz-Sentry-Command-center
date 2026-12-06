import { describe, it, expect } from 'vitest';
import {
  usgsWorker,
  emscWorker,
  gdacsWorker,
  nasaFirmsEonetWorker,
  nwsAlertsWorker,
  openMeteoWorker,
  rainViewerWorker,
} from './phase1';

describe('Phase 1 Workers normalize() with sample payloads', () => {
  it('normalizes USGS earthquake GeoJSON', () => {
    const sample = {
      features: [
        {
          id: 'us7000abc',
          properties: {
            mag: 6.1,
            place: '50 km E of Sendai, Japan',
            time: 1733500000000,
            updated: 1733500300000,
            url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000abc',
            tsunami: 1,
            alert: 'yellow',
            felt: 150,
            title: 'M 6.1 - 50 km E of Sendai, Japan',
          },
          geometry: { type: 'Point', coordinates: [141.5, 38.2, 18.0] },
        },
      ],
    };
    const events = usgsWorker.normalize(sample);
    expect(events).toHaveLength(1);
    expect(events[0].dedupe_key).toBe('usgs:us7000abc');
    expect(events[0].severity).toBeGreaterThanOrEqual(90);
    expect(events[0].domain).toBe('hazards');
  });

  it('normalizes EMSC earthquake JSON', () => {
    const sample = {
      features: [
        {
          id: '20261206_0001',
          properties: { mag: 4.9, magtype: 'mw', depth: 12, flynn_region: 'AEGEAN SEA', time: '2026-12-06T08:00:00Z' },
          geometry: { coordinates: [26.1, 38.4, -12] },
        },
      ],
    };
    const events = emscWorker.normalize(sample);
    expect(events).toHaveLength(1);
    expect(events[0].dedupe_key).toBe('emsc:20261206_0001');
    expect(events[0].lat).toBe(38.4);
  });

  it('normalizes GDACS disaster feature collection', () => {
    const sample = {
      features: [
        {
          properties: {
            eventid: 100234,
            eventtype: 'TC',
            alertlevel: 'Red',
            name: 'Tropical Cyclone X',
            country: 'Philippines',
            fromdate: '2026-12-06T01:00:00Z',
            url: { report: 'https://www.gdacs.org/report.aspx?eventid=100234' },
          },
          geometry: { coordinates: [125.4, 13.1] },
        },
      ],
    };
    const events = gdacsWorker.normalize(sample);
    expect(events[0].type).toBe('cyclone');
    expect(events[0].severity).toBe(88);
  });

  it('normalizes NASA EONET + FIRMS CSV payload', () => {
    const sample = {
      eonet: {
        events: [
          {
            id: 'EONET_99',
            title: 'Wildfire - Sierra',
            categories: [{ id: 'wildfires', title: 'Wildfires' }],
            geometry: [{ date: '2026-12-06T06:00:00Z', coordinates: [-120.1, 38.9] }],
          },
        ],
      },
      firmsCsv:
        'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight\n34.12,-118.45,345.2,0.4,0.4,2026-12-06,0730,N20,h,2.0NRT,295.1,125.4,D',
    };
    const events = nasaFirmsEonetWorker.normalize(sample);
    expect(events).toHaveLength(2);
    expect(events[1].severity).toBe(80);
  });

  it('normalizes NWS alerts GeoJSON polygons to centroids', () => {
    const sample = {
      features: [
        {
          id: 'urn:oid:nws:1',
          properties: {
            id: 'NWS-1',
            event: 'Tornado Warning',
            headline: 'Tornado Warning issued',
            severity: 'Extreme',
            areaDesc: 'Oklahoma County',
            sent: '2026-12-06T07:00:00Z',
          },
          geometry: {
            type: 'Polygon',
            coordinates: [[[-97.6, 35.4], [-97.4, 35.4], [-97.4, 35.6], [-97.6, 35.6], [-97.6, 35.4]]],
          },
        },
      ],
    };
    const events = nwsAlertsWorker.normalize(sample);
    expect(events[0].severity).toBe(90);
    expect(events[0].lat).toBeCloseTo(35.5, 1);
  });

  it('normalizes Open-Meteo hub batch & RainViewer radar index', () => {
    const meteoEvents = openMeteoWorker.normalize([
      { current: { temperature_2m: 12.5, wind_speed_10m: 82, wind_gusts_10m: 105, precipitation: 25, time: '2026-12-06T08:00' } },
    ]);
    expect(meteoEvents).toHaveLength(1);
    expect(meteoEvents[0].severity).toBeGreaterThanOrEqual(80);

    const rvEvents = rainViewerWorker.normalize({
      host: 'https://tilecache.rainviewer.com',
      radar: { past: [{ time: 1733500000, path: '/v2/radar/1733500000' }] },
    });
    expect(rvEvents[0].raw.tileTemplate).toContain('{z}/{x}/{y}');
  });
});
