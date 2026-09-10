export interface EarthquakeEvent {
  id: string;
  mag: number;
  place: string;
  time: number;
  updated?: number;
  url: string;
  felt?: number;
  alert?: string;
  status: string;
  tsunami: number;
  sig: number;
  title: string;
  coordinates: [number, number, number]; // [lon, lat, depth]
}

export interface NasaDisasterEvent {
  id: string;
  title: string;
  description?: string;
  category: 'wildfires' | 'severeStorms' | 'volcanoes' | 'floods' | 'seaIce' | 'other';
  categoryTitle: string;
  date: string;
  coordinates: [number, number]; // [lon, lat]
}

export interface FlightTrack {
  icao24: string;
  callsign: string;
  origin_country: string;
  longitude: number;
  latitude: number;
  baro_altitude: number;
  velocity: number;
  true_track: number;
}

export interface MaritimeVessel {
  id: string;
  name: string;
  type: string;
  flag: string;
  coordinates: [number, number];
  speed: number;
  heading: number;
  status: string;
  dest: string;
}

export interface SubmarineCable {
  id: string;
  name: string;
  length: string;
  capacity: string;
  status: string;
  path: [number, number][];
}

export interface Pipeline {
  id: string;
  name: string;
  status: string;
  origin: string;
  destination: string;
  coordinates: [number, number];
}

export interface ConflictZone {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'ELEVATED' | 'LOW';
  type: string;
  coordinates: [number, number];
  details: string;
}

export interface WeatherData {
  current?: {
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    weather_code: number;
    surface_pressure: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    wind_gusts_10m: number;
  };
}

export interface NewsArticle {
  id: string;
  title: string;
  description: string;
  content?: string;
  url: string;
  urlToImage?: string;
  publishedAt: string;
  source: {
    name: string;
    id?: string | null;
  };
  author?: string;
  category?: 'geopolitics' | 'defense' | 'disaster' | 'energy' | 'markets' | 'general';
}

export interface WebcamItem {
  id: string;
  title: string;
  city: string;
  country: string;
  coordinates: [number, number]; // [lon, lat]
  status: 'active' | 'maintenance' | 'offline';
  thumbnail: string;
  playerUrl?: string;
  liveStreamUrl?: string;
  type: 'traffic' | 'harbor' | 'landmark' | 'border' | 'weather';
  trafficMetrics?: {
    congestion: 'Low' | 'Moderate' | 'Heavy' | 'Gridlock';
    flowRate: number; // vehicles/min
    avgSpeedKmh: number;
    visibilityKm: number;
    surfaceCondition: string;
    laneCount?: number;
  };
  updatedAt: string;
  viewCount?: number;
}

export interface FinancialAsset {
  symbol: string;
  name: string;
  category: 'commodity' | 'index' | 'forex' | 'crypto' | 'defense';
  price: number;
  change: number;
  changePercent: number;
  high: number;
  low: number;
  volume?: string;
  currency: string;
  history: Array<{ time: string; price: number }>;
  status: 'bullish' | 'bearish' | 'neutral';
  strategicNote?: string;
}

export interface LayerVisibility {
  earthquakes: boolean;
  wildfires: boolean;
  severeStorms: boolean;
  volcanoes: boolean;
  floods: boolean;
  aviation: boolean;
  maritime: boolean;
  infrastructure: boolean;
  conflictZones: boolean;
  webcams: boolean;
}

export type MapStyleKey = 'dark' | 'satellite' | 'navigation' | 'terrain';

export type CommandWindowType = 'news' | 'webcams' | 'financials' | null;

export interface TargetLocation {
  coords: [number, number]; // [lon, lat]
  name: string;
  country?: string;
  type?: string;
}

export interface LocationIntel {
  name: string;
  country?: string;
  type?: string;
  coordinates: [number, number]; // [lon, lat]
  weather?: {
    temperature: number;
    apparentTemperature: number;
    condition: string;
    weatherCode: number;
    humidity: number;
    windSpeed: number;
    windDirection: number;
    pressure: number;
    precipitation: number;
    isDay: boolean;
  };
  alerts: Array<{
    id: string;
    type: 'earthquake' | 'wildfire' | 'severeStorm' | 'volcano' | 'flood' | 'conflict';
    title: string;
    severity: 'CRITICAL' | 'HIGH' | 'ELEVATED' | 'INFO';
    distanceKm: number;
    details?: string;
  }>;
  news: NewsArticle[];
  isLoading?: boolean;
}

export interface SelectedIntelItem {
  type: 'earthquake' | 'wildfire' | 'severeStorm' | 'volcano' | 'flood' | 'flight' | 'vessel' | 'pipeline' | 'cable' | 'conflict' | 'webcam' | 'news' | 'other';
  id: string;
  title: string;
  subtitle?: string;
  severity?: 'CRITICAL' | 'HIGH' | 'ELEVATED' | 'LOW' | 'INFO';
  timestamp?: string | number;
  coordinates: [number, number];
  metrics?: Record<string, string | number>;
  details?: string;
  sourceUrl?: string;
  sourceName: string;
  mediaUrl?: string;
}
