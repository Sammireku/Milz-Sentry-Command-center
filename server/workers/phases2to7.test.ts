import { describe, it, expect } from 'vitest';
import { aviationWorker, maritimeWorker } from './phase2';
import { gdeltWorker, crisisnetWorker, ucdpWorker, sanctionsWorker } from './phase3';
import { coinGeckoWorker, frankfurterFxWorker, fredMacroWorker } from './phase4';
import { whoDonWorker, openFdaWorker, medicalResearchWorker, classifyEvidenceLevel } from './phase5';
import { cisaKevWorker, nvdCveWorker, ransomwareLiveWorker, urlhausWorker } from './phase6';
import { publicCamsWorker, OFFICIAL_PUBLIC_CAMS } from './phase7';

describe('Phases 2–7 Workers normalize() with sample payloads', () => {
  it('Phase 2: normalizes flights and emergency squawk severity + maritime chokepoints', () => {
    const flights = aviationWorker.normalize({
      provider: 'adsb.lol',
      tracks: [
        { icao24: 'abc123', callsign: 'TEST77', country: 'US', lat: 38.9, lng: -77.0, altMeters: 9000, velocityMs: 240, squawk: '7700' },
      ],
    });
    expect(flights[0].severity).toBe(86);

    const vessels = maritimeWorker.normalize({
      vessels: [
        {
          mmsi: 210621000,
          imo: 9449065,
          vessel_name: 'WILLEM VAN ORANJE',
          latitude: 26.5,
          longitude: 56.4,
          sog: 14,
          heading: 120,
          timestamp: '2026-12-06T17:28:09Z',
        },
      ],
    });
    expect(vessels[0].title).toContain('WILLEM VAN ORANJE');
    expect(vessels[0].summary).toContain('VesselAPI AIS');
    expect(vessels[0].severity).toBeGreaterThanOrEqual(45);
  });

  it('Phase 3: normalizes GDELT, GDELT Cloud, ReliefWeb, UCDP, and OFAC sanctions', () => {
    const gdelt = gdeltWorker.normalize({
      features: [{ geometry: { coordinates: [30.5, 50.4] }, properties: { name: 'Kyiv Zone', count: 25 } }],
    });
    expect(gdelt[0].domain).toBe('conflict');

    const gdeltCloud = gdeltWorker.normalize({
      provider: 'gdelt-cloud',
      data: [
        {
          id: 'conflict_1',
          title: 'Plateau Security Incident',
          summary: 'Coordinated attack reported',
          family: 'conflict',
          category: 'Attack',
          geo: { latitude: 9.54, longitude: 8.89, country: 'Nigeria' },
          has_fatalities: true,
          fatalities: 12,
          observed_at: '2026-12-06T02:15:00Z',
          updated_at: '2026-12-06T03:00:00Z',
          url: 'https://gdeltcloud.com/events/conflict_1',
        },
      ],
    });
    expect(gdeltCloud[0].dedupe_key).toBe('gdeltcloud:conflict_1');
    expect(gdeltCloud[0].sensitivity).toBe('sensitive');

    const cn = crisisnetWorker.normalize({
      crisisnetData: {
        data: [
          {
            remoteID: 'cn-42',
            source: 'ushahidi',
            summary: 'Bridge collapse in Khartoum sector',
            geo: { coords: [32.5599, 15.5007] },
            publishedAt: '2026-12-06T01:00:00Z',
          },
        ],
      },
      ifrcJson: {
        results: [
          {
            id: 8801,
            name: 'Sudan: Flood Emergency',
            dtype: { name: 'Flood' },
            countries: [{ name: 'Sudan' }],
            ifrc_severity_level_display: 'Orange',
            disaster_start_date: '2026-12-06T00:00:00Z',
          },
        ],
      },
      reliefWebRss: '<rss><channel><item><title>Iraq: Flash Floods</title><link>https://reliefweb.int/disaster/ff-1</link><pubDate>2026-12-06T02:00:00Z</pubDate></item></channel></rss>',
    });
    expect(cn.find((e) => e.dedupe_key === 'crisisnet:cn-42')?.lat).toBeCloseTo(15.5, 1);
    expect(cn.find((e) => e.dedupe_key === 'ifrc:8801')?.severity).toBe(72);
    expect(cn.find((e) => e.dedupe_key === 'rw-rss:https://reliefweb.int/disaster/ff-1')?.lat).toBeCloseTo(33.22, 1);

    const ucdp = ucdpWorker.normalize({
      Result: [{ id: 9001, conflict_name: 'Sample Conflict', country: 'Testland', latitude: 10.1, longitude: 20.2, best: 15, date_start: '2026-12-01' }],
    });
    expect(ucdp[0].sensitivity).toBe('sensitive');

    const ofac = sanctionsWorker.normalize({
      ofacXml: '<rss><channel><item><title>SDN Update</title><link>https://ofac.treasury.gov/1</link><pubDate>2026-12-06T05:00:00Z</pubDate></item></channel></rss>',
      openSanctions: null,
    });
    expect(ofac[0].type).toBe('sanctions_action');
  });

  it('Phase 4: normalizes CoinGecko, Frankfurter FX, and inverted FRED yield curve', () => {
    const cg = coinGeckoWorker.normalize([
      { id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', current_price: 96000, price_change_percentage_24h: 4.2, market_cap: 1900000000000 },
    ]);
    expect(cg[0].title).toContain('BTC');

    const fx = frankfurterFxWorker.normalize({
      latest: { date: '2026-12-06', rates: { EUR: 0.92 } },
      prev: { rates: { EUR: 0.91 } },
    });
    expect(fx[0].dedupe_key).toBe('fx:USD:EUR');

    const fred = fredMacroWorker.normalize({
      T10Y2Y: { value: -0.35, prev: -0.25, date: '2026-12-06' },
      VIXCLS: { value: 28.4, prev: 21.0, date: '2026-12-06' },
    });
    expect(fred.find((e) => e.dedupe_key === 'fred:T10Y2Y')?.severity).toBeGreaterThanOrEqual(50);
    expect(fred.find((e) => e.dedupe_key === 'fred:VIXCLS')?.severity).toBeGreaterThanOrEqual(60);
  });

  it('Phase 5: normalizes WHO, openFDA, and assigns evidence level badges', () => {
    expect(classifyEvidenceLevel('Double-blind randomized controlled trial of elderberry')).toBe('RCT');
    expect(classifyEvidenceLevel('Retrospective observational cohort study')).toBe('observational');
    expect(classifyEvidenceLevel('In vitro murine preclinical assay')).toBe('preclinical');
    expect(classifyEvidenceLevel('Traditional case anecdote')).toBe('anecdotal');

    const who = whoDonWorker.normalize({ value: [{ Id: 'don-1', Title: 'Avian Influenza', PublicationDate: '2026-12-05T00:00:00Z' }] });
    expect(who[0].severity).toBe(64);

    const fda = openFdaWorker.normalize({ results: [{ recall_number: 'D-001', classification: 'Class I', product_description: 'Drug X', report_date: '20261201' }] });
    expect(fda[0].severity).toBe(82);

    const pm = medicalResearchWorker.normalize({
      pubmed: { result: { uids: ['123'], '123': { title: 'Randomized controlled trial of curcumin', fulljournalname: 'J Med', pubdate: '2026 Dec 01' } } },
      trials: { studies: [] },
    });
    expect(pm[0].raw.evidenceLevel).toBe('RCT');
  });

  it('Phase 6: normalizes CISA KEV, NVD, ransomware.live, and URLhaus', () => {
    const kev = cisaKevWorker.normalize({
      vulnerabilities: [{ cveID: 'CVE-2026-0001', vendorProject: 'Acme', product: 'Gateway', vulnerabilityName: 'RCE', dateAdded: '2026-12-05', knownRansomwareCampaignUse: 'Known' }],
    });
    expect(kev[0].severity).toBeGreaterThanOrEqual(80);

    const nvd = nvdCveWorker.normalize({
      vulnerabilities: [{ cve: { id: 'CVE-2026-9999', descriptions: [{ lang: 'en', value: 'Buffer overflow' }], metrics: { cvssMetricV31: [{ cvssData: { baseScore: 9.8 } }] } } }],
    });
    expect(nvd[0].severity).toBe(83);

    const rw = ransomwareLiveWorker.normalize([{ group: 'LockBit', victim: 'CorpX', country: 'US', discovered: '2026-12-06' }]);
    expect(rw[0].severity).toBe(72);

    const uh = urlhausWorker.normalize({ urls: [{ id: '99', host: 'evil.example', url_status: 'online', threat: 'malware_download' }] });
    expect(uh[0].severity).toBe(62);
  });

  it('Phase 7: normalizes official public cameras without mock private feeds', () => {
    const cams = publicCamsWorker.normalize({ windy: [], caltrans: [], curated: OFFICIAL_PUBLIC_CAMS });
    expect(cams.length).toBe(OFFICIAL_PUBLIC_CAMS.length);
    expect(cams[0].domain).toBe('infrastructure');
  });
});
