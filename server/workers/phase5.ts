import type { UnifiedEvent, WorkerModule } from '../types';
import { scoreHealth } from '../severity';
import { fetchWithTimeout } from './runner';
import { extractTag, extractXmlItems } from './phase1';

type NewEvent = Omit<UnifiedEvent, 'id' | 'geom' | 'geohash'>;

export type EvidenceLevel = 'RCT' | 'observational' | 'preclinical' | 'anecdotal';

export function classifyEvidenceLevel(text: string): EvidenceLevel {
  const lower = text.toLowerCase();
  if (
    lower.includes('randomized') ||
    lower.includes('randomised') ||
    lower.includes('double-blind') ||
    lower.includes('placebo-controlled') ||
    lower.includes('phase 3') ||
    lower.includes('phase iii')
  ) {
    return 'RCT';
  }
  if (
    lower.includes('cohort') ||
    lower.includes('observational') ||
    lower.includes('retrospective') ||
    lower.includes('epidemiological') ||
    lower.includes('cross-sectional')
  ) {
    return 'observational';
  }
  if (
    lower.includes('in vitro') ||
    lower.includes('murine') ||
    lower.includes('mouse') ||
    lower.includes('animal model') ||
    lower.includes('preclinical')
  ) {
    return 'preclinical';
  }
  return 'anecdotal';
}

function safeIso(input?: string): string {
  if (!input) return new Date().toISOString();
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

// 1. WHO Disease Outbreak News
export const whoDonWorker: WorkerModule<any> = {
  name: 'who-outbreaks',
  domain: 'health',
  phase: 5,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const res = await fetchWithTimeout(
      'https://www.who.int/api/news/diseaseoutbreaknews?$top=20&$orderby=PublicationDate%20desc',
      { headers: { Accept: 'application/json' }, timeoutMs: 12000 }
    );
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const items = Array.isArray(raw?.value) ? raw.value : [];
    return items.map((item: any) => {
      const iso = safeIso(item.PublicationDate);
      const summary = String(item.Overview || item.Summary || 'WHO Disease Outbreak News bulletin')
        .replace(/<[^>]+>/g, '')
        .slice(0, 480);
      return {
        source: 'who-outbreaks',
        domain: 'health',
        type: 'outbreak',
        title: `WHO DON: ${String(item.Title || 'Disease Outbreak').slice(0, 190)}`,
        summary,
        lat: 46.2322,
        lng: 6.1342,
        severity: scoreHealth({ sourceType: 'who' }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: item.UrlName
          ? `https://www.who.int/emergencies/disease-outbreak-news/item/${encodeURIComponent(String(item.UrlName))}`
          : 'https://www.who.int/emergencies/disease-outbreak-news',
        raw: { id: item.Id, title: item.Title, publicationDate: item.PublicationDate },
        dedupe_key: `who:${item.Id || item.UrlName}`,
      };
    });
  },
};

// 2. disease.sh Global Surveillance
export const diseaseShWorker: WorkerModule<any[]> = {
  name: 'disease-sh',
  domain: 'health',
  phase: 5,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const res = await fetchWithTimeout('https://disease.sh/v3/covid-19/countries?sort=active&limit=20');
    const json = await res.json();
    return Array.isArray(json) ? json.slice(0, 20) : [];
  },
  normalize(raw: any[]): NewEvent[] {
    const rows = Array.isArray(raw) ? raw : [];
    return rows
      .filter((r) => Number.isFinite(Number(r.countryInfo?.lat)) && Number.isFinite(Number(r.countryInfo?.long)))
      .map((r) => {
        const iso = safeIso(r.updated ? new Date(r.updated).toISOString() : undefined);
        return {
          source: 'disease-sh',
          domain: 'health',
          type: 'epidemiology',
          title: `${r.country}: ${Number(r.active || 0).toLocaleString()} Active Cases`,
          summary: `Cases per million: ${Number(r.casesPerOneMillion || 0).toLocaleString()} · Critical: ${Number(r.critical || 0).toLocaleString()}`,
          lat: Number(r.countryInfo.lat),
          lng: Number(r.countryInfo.long),
          severity: scoreHealth({ sourceType: 'outbreak' }),
          sensitivity: 'normal',
          started_at: iso,
          updated_at: iso,
          url: 'https://disease.sh/',
          raw: { country: r.country, cases: r.cases, active: r.active, critical: r.critical },
          dedupe_key: `diseasesh:${r.countryInfo?.iso3 || r.country}`,
        };
      });
  },
};

// 3. CDC & ECDC Outbreak RSS Feeds
export const cdcEcdcWorker: WorkerModule<{ cdcXml: string; ecdcXml: string }> = {
  name: 'cdc-ecdc-feeds',
  domain: 'health',
  phase: 5,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const cdcPromise = fetchWithTimeout('https://tools.cdc.gov/api/v2/resources/media?max=10&sort=-dateModified')
      .then((r) => r.text())
      .catch(() => '');
    const ecdcPromise = fetchWithTimeout('https://www.ecdc.europa.eu/en/taxonomy/term/1295/feed')
      .then((r) => r.text())
      .catch(() => '');
    const [cdcXml, ecdcXml] = await Promise.all([cdcPromise, ecdcPromise]);
    if (!cdcXml && !ecdcXml) throw new Error('CDC and ECDC feeds unavailable');
    return { cdcXml, ecdcXml };
  },
  normalize(raw: { cdcXml: string; ecdcXml: string }): NewEvent[] {
    const out: NewEvent[] = [];
    if (raw?.ecdcXml) {
      for (const item of extractXmlItems(raw.ecdcXml, 'item').slice(0, 15)) {
        const title = extractTag(item, 'title');
        const link = extractTag(item, 'link') || 'https://www.ecdc.europa.eu';
        const desc = extractTag(item, 'description').replace(/<[^>]+>/g, '');
        const iso = safeIso(extractTag(item, 'pubDate'));
        if (!title) continue;
        out.push({
          source: 'cdc-ecdc-feeds',
          domain: 'health',
          type: 'public_health_advisory',
          title: `ECDC: ${title}`.slice(0, 220),
          summary: desc.slice(0, 480) || 'European Centre for Disease Prevention and Control alert.',
          lat: 59.3545,
          lng: 18.0176,
          severity: scoreHealth({ sourceType: 'outbreak' }),
          sensitivity: 'normal',
          started_at: iso,
          updated_at: iso,
          url: link,
          raw: { agency: 'ECDC', title, pubDate: iso },
          dedupe_key: `ecdc:${link}`,
        });
      }
    }
    try {
      const parsedCdc = JSON.parse(raw?.cdcXml || '{}');
      for (const r of (parsedCdc?.results || []).slice(0, 10)) {
        const iso = safeIso(r.dateModified || r.datePublished);
        out.push({
          source: 'cdc-ecdc-feeds',
          domain: 'health',
          type: 'public_health_advisory',
          title: `CDC: ${String(r.name || 'CDC Update')}`.slice(0, 220),
          summary: String(r.description || 'CDC public health communication').slice(0, 480),
          lat: 33.799,
          lng: -84.3264,
          severity: scoreHealth({ sourceType: 'outbreak' }),
          sensitivity: 'normal',
          started_at: iso,
          updated_at: iso,
          url: String(r.sourceUrl || 'https://www.cdc.gov'),
          raw: { agency: 'CDC', id: r.id, name: r.name },
          dedupe_key: `cdc:${r.id}`,
        });
      }
    } catch {
      // ignore if CDC returned XML/empty
    }
    return out;
  },
};

// 4. openFDA Drug Enforcement & Recalls
export const openFdaWorker: WorkerModule<any> = {
  name: 'openfda-recalls',
  domain: 'health',
  phase: 5,
  schedule: '30m',
  scheduleMs: 30 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const res = await fetchWithTimeout('https://api.fda.gov/drug/enforcement.json?sort=report_date:desc&limit=15');
    return res.json();
  },
  normalize(raw: any): NewEvent[] {
    const rows = Array.isArray(raw?.results) ? raw.results : [];
    return rows.map((r: any) => {
      const iso = r.report_date
        ? safeIso(`${String(r.report_date).slice(0, 4)}-${String(r.report_date).slice(4, 6)}-${String(r.report_date).slice(6, 8)}`)
        : new Date().toISOString();
      return {
        source: 'openfda-recalls',
        domain: 'health',
        type: 'fda_recall',
        title: `FDA ${r.classification || 'Recall'}: ${String(r.product_description || 'Medical Product').slice(0, 160)}`,
        summary: `${r.recalling_firm || 'Manufacturer'} · Reason: ${String(r.reason_for_recall || '').slice(0, 240)}`,
        lat: 39.0355,
        lng: -77.1055,
        severity: scoreHealth({ sourceType: 'fda', recallClass: r.classification }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: 'https://open.fda.gov/apis/drug/enforcement/',
        raw: { recall_number: r.recall_number, classification: r.classification, firm: r.recalling_firm },
        dedupe_key: `openfda:${r.recall_number || r.event_id}`,
      };
    });
  },
};

// 5. PubMed E-utilities + ClinicalTrials.gov (includes alternative/integrative medicine with mandatory Evidence Level badge)
export const medicalResearchWorker: WorkerModule<{ pubmed: any; trials: any }> = {
  name: 'pubmed-clinicaltrials',
  domain: 'health',
  phase: 5,
  schedule: '60m',
  scheduleMs: 60 * 60 * 1000,
  minIntervalMs: 120 * 1000,
  async fetch() {
    const trialsPromise = fetchWithTimeout(
      'https://clinicaltrials.gov/api/v2/studies?query.term=complementary+OR+integrative+OR+antiviral&pageSize=12&sort=LastUpdatePostDate:desc'
    )
      .then((r) => r.json())
      .catch(() => ({ studies: [] }));

    const pmIdsRes = await fetchWithTimeout(
      'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=(complementary+medicine[Title/Abstract]+OR+herbal[Title/Abstract]+OR+outbreak[Title/Abstract])&retmax=10&sort=pub+date&retmode=json'
    )
      .then((r) => r.json())
      .catch(() => null);

    let pubmed: any = null;
    const ids: string[] = pmIdsRes?.esearchresult?.idlist || [];
    if (ids.length > 0) {
      pubmed = await fetchWithTimeout(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`
      )
        .then((r) => r.json())
        .catch(() => null);
    }

    const trials = await trialsPromise;
    return { pubmed, trials };
  },
  normalize(raw: { pubmed: any; trials: any }): NewEvent[] {
    const out: NewEvent[] = [];

    const pmResult = raw?.pubmed?.result || {};
    const uids: string[] = Array.isArray(pmResult.uids) ? pmResult.uids : [];
    for (const uid of uids) {
      const item = pmResult[uid];
      if (!item?.title) continue;
      const title = String(item.title);
      const evidenceLevel = classifyEvidenceLevel(`${title} ${(item.pubtype || []).join(' ')}`);
      const iso = safeIso(item.pubdate);
      out.push({
        source: 'pubmed-clinicaltrials',
        domain: 'health',
        type: 'alternative_medicine_research',
        title: title.slice(0, 220),
        summary: `PubMed ${item.fulljournalname || 'Medical Journal'} · Evidence Level: ${evidenceLevel}`,
        lat: null,
        lng: null,
        severity: scoreHealth({ sourceType: 'research' }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(uid)}/`,
        raw: { uid, evidenceLevel, isAlternativeMedicine: true, journal: item.fulljournalname, pubtype: item.pubtype },
        dedupe_key: `pubmed:${uid}`,
      });
    }

    const studies = Array.isArray(raw?.trials?.studies) ? raw.trials.studies : [];
    for (const s of studies) {
      const ps = s.protocolSection || {};
      const id = ps.identificationModule?.nctId;
      const title = ps.identificationModule?.briefTitle;
      if (!id || !title) continue;
      const designText = `${title} ${ps.designModule?.studyType || ''} ${JSON.stringify(ps.designModule?.designInfo || {})}`;
      const evidenceLevel: EvidenceLevel =
        ps.designModule?.designInfo?.allocation === 'RANDOMIZED'
          ? 'RCT'
          : ps.designModule?.studyType === 'OBSERVATIONAL'
            ? 'observational'
            : classifyEvidenceLevel(designText);
      const iso = safeIso(ps.statusModule?.lastUpdatePostDateStruct?.date);
      out.push({
        source: 'pubmed-clinicaltrials',
        domain: 'health',
        type: 'clinical_trial',
        title: `${id}: ${String(title).slice(0, 190)}`,
        summary: `ClinicalTrials.gov (${ps.statusModule?.overallStatus || 'Active'}) · Evidence Level: ${evidenceLevel}`,
        lat: null,
        lng: null,
        severity: scoreHealth({ sourceType: 'research' }),
        sensitivity: 'normal',
        started_at: iso,
        updated_at: iso,
        url: `https://clinicaltrials.gov/study/${encodeURIComponent(id)}`,
        raw: { nctId: id, evidenceLevel, isAlternativeMedicine: true, status: ps.statusModule?.overallStatus },
        dedupe_key: `nct:${id}`,
      });
    }

    return out;
  },
};

export const phase5Workers: WorkerModule<any>[] = [
  whoDonWorker,
  diseaseShWorker,
  cdcEcdcWorker,
  openFdaWorker,
  medicalResearchWorker,
];
