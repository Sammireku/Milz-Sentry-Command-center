import { describe, it, expect } from 'vitest';
import { EventStore } from './db';
import { scoreEarthquake, scoreConflict, scoreCyber, scoreMarketMove } from './severity';

describe('Severity Scoring Config & Functions', () => {
  it('scores major shallow tsunami earthquake higher than deep moderate quake', () => {
    const major = scoreEarthquake({ mag: 6.5, depthKm: 10, tsunami: 1, alert: 'orange', felt: 250 });
    const minor = scoreEarthquake({ mag: 3.1, depthKm: 120, tsunami: 0, alert: 'green', felt: 2 });
    expect(major).toBeGreaterThan(85);
    expect(minor).toBeLessThan(45);
  });

  it('scores cyber CISA KEV and critical CVSS appropriately', () => {
    expect(scoreCyber({ isKev: true, cvss: 9.8 })).toBeGreaterThanOrEqual(83);
    expect(scoreCyber({ cvss: 4.0 })).toBe(34);
  });

  it('scores conflict fatalities and market yield inversion', () => {
    expect(scoreConflict({ fatalities: 12, eventType: 'Battles' })).toBeGreaterThan(80);
    expect(scoreMarketMove({ changePct: 4.5, volatility30dPct: 1.5, yieldSpread10y2y: -0.45 })).toBeGreaterThan(75);
  });
});

describe('EventStore Unified Events & Source Health Pipeline', () => {
  it('upserts on dedupe_key, preserves started_at, and appends update timeline', () => {
    const store = new EventStore(':memory:');
    const first = store.upsertEvent({
      source: 'usgs',
      domain: 'hazards',
      type: 'earthquake',
      title: 'M5.2 Earthquake',
      summary: 'Initial report',
      lat: 35.68,
      lng: 139.69,
      severity: 62,
      sensitivity: 'normal',
      started_at: '2026-12-06T08:00:00.000Z',
      updated_at: '2026-12-06T08:00:00.000Z',
      url: 'https://earthquake.usgs.gov/test',
      raw: { mag: 5.2 },
      dedupe_key: 'usgs:eq123',
    });

    expect(first.action).toBe('inserted');
    expect(first.event.geohash).toBeTruthy();

    const second = store.upsertEvent({
      source: 'usgs',
      domain: 'hazards',
      type: 'earthquake',
      title: 'M5.5 Earthquake',
      summary: 'Revised magnitude M5.5',
      lat: 35.68,
      lng: 139.69,
      severity: 70,
      sensitivity: 'normal',
      started_at: '2026-12-06T08:05:00.000Z',
      updated_at: '2026-12-06T08:05:00.000Z',
      url: 'https://earthquake.usgs.gov/test',
      raw: { mag: 5.5 },
      dedupe_key: 'usgs:eq123',
    });

    expect(second.action).toBe('updated');
    expect(second.event.id).toBe(first.event.id);
    expect(second.event.started_at).toBe('2026-12-06T08:00:00.000Z');

    const detail = store.getEventWithTimeline(first.event.id);
    expect(detail.updates.length).toBe(2);
    expect(detail.event?.severity).toBe(70);
  });

  it('tracks source_health successes and failures gracefully', () => {
    const store = new EventStore(':memory:');
    store.registerSource('usgs', 'hazards', 1, 120000);
    store.recordSourceSuccess('usgs', 142, 15);
    let list = store.getSourceHealth();
    expect(list[0].status).toBe('ok');
    expect(list[0].items_ingested).toBe(15);

    store.recordSourceFailure('usgs', 300, 'Timeout');
    list = store.getSourceHealth();
    expect(list[0].status).toBe('degraded');
    expect(list[0].consecutive_failures).toBe(1);
  });
});
