import { EventDomain } from './types';

/**
 * Centralized, tunable severity scoring rules (0–100) for every Milz Sentry domain.
 * Modify thresholds and weights here without touching individual ingestion workers.
 */
export const SEVERITY_CONFIG = {
  clampMin: 0,
  clampMax: 100,

  hazards: {
    earthquake: {
      magBaseMultiplier: 12, // M5.0 => ~60, M7.0 => ~84 before modifiers
      shallowDepthKmThreshold: 30,
      shallowDepthBonus: 8,
      tsunamiBonus: 18,
      pagerAlertBonus: { green: 0, yellow: 10, orange: 18, red: 25 } as Record<string, number>,
      populationProxyFeltThreshold: 100,
      populationProxyBonus: 7,
    },
    gdacs: {
      alertLevelScore: { Green: 30, Orange: 62, Red: 88 } as Record<string, number>,
      fallback: 45,
    },
    firms: {
      highFrpMw: 100,
      mediumFrpMw: 35,
      baseScore: 38,
      highFrpBonus: 32,
      mediumFrpBonus: 18,
      highConfidenceBonus: 10,
    },
    eonetCategoryBase: {
      volcanoes: 64,
      severeStorms: 60,
      wildfires: 52,
      floods: 58,
      seaIce: 30,
      other: 40,
    } as Record<string, number>,
  },

  weather: {
    nwsSeverity: {
      Extreme: 90,
      Severe: 72,
      Moderate: 48,
      Minor: 25,
      Unknown: 30,
    } as Record<string, number>,
    windHighKmh: 75,
    windModerateKmh: 45,
    precipHeavyMm: 20,
  },

  movement: {
    baseFlight: 18,
    emergencySquawks: new Set(['7500', '7600', '7700']),
    emergencySquawkScore: 86,
    chokepointRadiusDeg: 2.0,
    chokepointVesselScore: 46,
    vesselBase: 22,
    highSpeedKnots: 25,
  },

  conflict: {
    fatalitiesWeight: 4, // up to +45
    maxFatalitiesBonus: 45,
    baseEvent: 35,
    typeBonus: {
      'Battles': 22,
      'Explosions/Remote violence': 25,
      'Violence against civilians': 28,
      'Riots': 14,
      'Protests': 8,
      'Strategic developments': 12,
    } as Record<string, number>,
    gdeltNegativeToneThreshold: -5,
    sanctionsScore: 52,
    reliefWebDisasterScore: 62,
  },

  markets: {
    zScoreMultiplier: 18, // |move / vol30d| * 18
    yieldInversionBonus: 25, // 10Y-2Y < 0
    highVixThreshold: 25,
    extremeVixThreshold: 35,
    baseScore: 25,
  },

  health: {
    whoDonBase: 64,
    fdaRecallClass: { 'Class I': 82, 'Class II': 52, 'Class III': 28 } as Record<string, number>,
    outbreakBase: 48,
    researchBase: 24,
  },

  cyber: {
    kevBase: 76,
    cvssMultiplier: 8.5, // CVSS 10 => 85
    ransomwareScore: 72,
    urlhausOnlineScore: 62,
    advisoryBase: 42,
  },

  infrastructure: {
    degradedBonus: 35,
    base: 24,
  },
} as const;

export function clampSeverity(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(SEVERITY_CONFIG.clampMin, Math.min(SEVERITY_CONFIG.clampMax, Math.round(score)));
}

export function scoreEarthquake(params: {
  mag: number;
  depthKm?: number;
  tsunami?: number;
  alert?: string | null;
  felt?: number | null;
}): number {
  const cfg = SEVERITY_CONFIG.hazards.earthquake;
  let score = (params.mag || 0) * cfg.magBaseMultiplier;
  if (typeof params.depthKm === 'number' && params.depthKm <= cfg.shallowDepthKmThreshold) {
    score += cfg.shallowDepthBonus;
  }
  if (params.tsunami === 1) {
    score += cfg.tsunamiBonus;
  }
  if (params.alert) {
    score += cfg.pagerAlertBonus[params.alert.toLowerCase()] ?? 0;
  }
  if (typeof params.felt === 'number' && params.felt >= cfg.populationProxyFeltThreshold) {
    score += cfg.populationProxyBonus;
  }
  return clampSeverity(score);
}

export function scoreNasaFirms(params: { frp?: number; confidence?: string | number }): number {
  const cfg = SEVERITY_CONFIG.hazards.firms;
  let score = cfg.baseScore;
  const frp = Number(params.frp || 0);
  if (frp >= cfg.highFrpMw) score += cfg.highFrpBonus;
  else if (frp >= cfg.mediumFrpMw) score += cfg.mediumFrpBonus;

  const conf = String(params.confidence ?? '').toLowerCase();
  if (conf === 'h' || conf === 'high' || Number(conf) >= 80) {
    score += cfg.highConfidenceBonus;
  }
  return clampSeverity(score);
}

export function scoreWeatherAlert(severityLabel?: string, windKmh?: number, precipMm?: number): number {
  const cfg = SEVERITY_CONFIG.weather;
  if (severityLabel && cfg.nwsSeverity[severityLabel] !== undefined) {
    return clampSeverity(cfg.nwsSeverity[severityLabel]);
  }
  let score = 18;
  if (typeof windKmh === 'number') {
    if (windKmh >= cfg.windHighKmh) score += 45;
    else if (windKmh >= cfg.windModerateKmh) score += 20;
  }
  if (typeof precipMm === 'number' && precipMm >= cfg.precipHeavyMm) {
    score += 22;
  }
  return clampSeverity(score);
}

export function scoreMovement(params: {
  kind: 'flight' | 'vessel';
  squawk?: string | null;
  speed?: number | null;
  nearChokepoint?: boolean;
}): number {
  const cfg = SEVERITY_CONFIG.movement;
  if (params.kind === 'flight') {
    if (params.squawk && cfg.emergencySquawks.has(params.squawk.trim())) {
      return cfg.emergencySquawkScore;
    }
    return cfg.baseFlight;
  }
  let score: number = cfg.vesselBase;
  if (params.nearChokepoint) score = cfg.chokepointVesselScore;
  if (typeof params.speed === 'number' && params.speed >= cfg.highSpeedKnots) score += 12;
  return clampSeverity(score);
}

export function scoreConflict(params: {
  fatalities?: number;
  eventType?: string;
  tone?: number;
  isSanction?: boolean;
  isDisasterRelief?: boolean;
}): number {
  const cfg = SEVERITY_CONFIG.conflict;
  if (params.isSanction) return cfg.sanctionsScore;
  if (params.isDisasterRelief) return cfg.reliefWebDisasterScore;
  let score: number = cfg.baseEvent;
  if (params.eventType && cfg.typeBonus[params.eventType] !== undefined) {
    score += cfg.typeBonus[params.eventType];
  }
  if (typeof params.fatalities === 'number' && params.fatalities > 0) {
    score += Math.min(cfg.maxFatalitiesBonus, params.fatalities * cfg.fatalitiesWeight);
  }
  if (typeof params.tone === 'number' && params.tone <= cfg.gdeltNegativeToneThreshold) {
    score += Math.min(25, Math.abs(params.tone + 4) * 3);
  }
  return clampSeverity(score);
}

export function scoreMarketMove(params: {
  changePct?: number;
  volatility30dPct?: number;
  vix?: number;
  yieldSpread10y2y?: number;
}): number {
  const cfg = SEVERITY_CONFIG.markets;
  let score: number = cfg.baseScore;
  const vol = params.volatility30dPct && params.volatility30dPct > 0 ? params.volatility30dPct : 1.5;
  if (typeof params.changePct === 'number') {
    const ratio = Math.abs(params.changePct) / vol;
    score += Math.min(50, ratio * cfg.zScoreMultiplier);
  }
  if (typeof params.vix === 'number') {
    if (params.vix >= cfg.extremeVixThreshold) score = Math.max(score, 80);
    else if (params.vix >= cfg.highVixThreshold) score = Math.max(score, 60);
  }
  if (typeof params.yieldSpread10y2y === 'number' && params.yieldSpread10y2y < 0) {
    score += cfg.yieldInversionBonus;
  }
  return clampSeverity(score);
}

export function scoreHealth(params: {
  sourceType: 'who' | 'fda' | 'outbreak' | 'research';
  recallClass?: string;
}): number {
  const cfg = SEVERITY_CONFIG.health;
  if (params.sourceType === 'who') return cfg.whoDonBase;
  if (params.sourceType === 'fda') {
    return cfg.fdaRecallClass[params.recallClass || 'Class II'] ?? 45;
  }
  if (params.sourceType === 'research') return cfg.researchBase;
  return cfg.outbreakBase;
}

export function scoreCyber(params: {
  cvss?: number | null;
  isKev?: boolean;
  isRansomware?: boolean;
  isUrlhausOnline?: boolean;
}): number {
  const cfg = SEVERITY_CONFIG.cyber;
  if (params.isKev) {
    return clampSeverity(Math.max(cfg.kevBase, (params.cvss || 7) * cfg.cvssMultiplier));
  }
  if (params.isRansomware) return cfg.ransomwareScore;
  if (params.isUrlhausOnline) return cfg.urlhausOnlineScore;
  if (typeof params.cvss === 'number' && params.cvss > 0) {
    return clampSeverity(params.cvss * cfg.cvssMultiplier);
  }
  return cfg.advisoryBase;
}

export function getSeverityBand(severity: number): 'critical' | 'high' | 'elevated' | 'low' {
  if (severity >= 75) return 'critical';
  if (severity >= 55) return 'high';
  if (severity >= 35) return 'elevated';
  return 'low';
}

export function getDomainDefaultSeverity(domain: EventDomain): number {
  switch (domain) {
    case 'hazards': return 50;
    case 'conflict': return 55;
    case 'cyber': return 50;
    case 'health': return 40;
    case 'weather': return 35;
    case 'markets': return 30;
    case 'movement': return 22;
    case 'infrastructure': return 25;
  }
}
