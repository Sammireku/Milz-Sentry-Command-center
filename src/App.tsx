/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MapEngine } from './components/MapEngine';
import { TopHeader } from './components/TopHeader';
import { BottomCommandDrawer } from './components/BottomCommandDrawer';
import { EventDetailModal } from './components/EventDetailModal';
import { TacticalMenuDrawer } from './components/TacticalMenuDrawer';
import { NewsWindow } from './components/NewsWindow';
import { WebcamWindow } from './components/WebcamWindow';
import { FinancialsWindow } from './components/FinancialsWindow';
import { AIChatBot } from './components/AIChatBot';
import { LocationIntelCard } from './components/LocationIntelCard';
import {
  EarthquakeEvent,
  NasaDisasterEvent,
  FlightTrack,
  MaritimeVessel,
  ConflictZone,
  Pipeline,
  WebcamItem,
  WeatherData,
  LayerVisibility,
  MapStyleKey,
  SelectedIntelItem,
  CommandWindowType,
  TargetLocation,
  LocationIntel
} from './types';
import { Loader2, Shield, Radio, RefreshCw, CheckCircle2, Share2 } from 'lucide-react';

export default function App() {
  // State for Live Datasets
  const [earthquakes, setEarthquakes] = useState<EarthquakeEvent[]>([]);
  const [nasaEvents, setNasaEvents] = useState<NasaDisasterEvent[]>([]);
  const [flights, setFlights] = useState<FlightTrack[]>([]);
  const [vessels, setVessels] = useState<MaritimeVessel[]>([]);
  const [conflictZones, setConflictZones] = useState<ConflictZone[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [webcams, setWebcams] = useState<WebcamItem[]>([]);
  const [weather, setWeather] = useState<WeatherData | null>(null);

  // Target Location Recon Pin & Card State
  const [targetLocation, setTargetLocation] = useState<TargetLocation | null>(null);
  const [targetLocationIntel, setTargetLocationIntel] = useState<LocationIntel | null>(null);
  const [locationIntelLoading, setLocationIntelLoading] = useState(false);
  const [showLocationCard, setShowLocationCard] = useState(false);

  // Dedicated Intelligence Windows
  const [activeWindow, setActiveWindow] = useState<CommandWindowType>(null);
  const [selectedWebcamId, setSelectedWebcamId] = useState<string | null>(null);

  // UI & Layer States
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tacticalMenuOpen, setTacticalMenuOpen] = useState(false);
  const [selectedIntel, setSelectedIntel] = useState<SelectedIntelItem | null>(null);
  const [currentStyle, setCurrentStyle] = useState<MapStyleKey>('dark');
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({ lat: 20, lng: 0 });
  const [shareToast, setShareToast] = useState<{ visible: boolean; message: string }>({
    visible: false,
    message: ''
  });

  const [layers, setLayers] = useState<LayerVisibility>({
    earthquakes: true,
    wildfires: true,
    severeStorms: true,
    volcanoes: true,
    floods: true,
    aviation: true,
    maritime: true,
    infrastructure: true,
    conflictZones: true,
    webcams: true
  });

  // Share Intel Handler (supports Web Share API + Clipboard Briefing)
  const handleShareIntel = useCallback(async (title: string, text: string, url?: string) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text,
          url: url || window.location.href
        });
        setShareToast({ visible: true, message: 'Intel shared successfully via system dialog' });
        setTimeout(() => setShareToast({ visible: false, message: '' }), 3000);
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setShareToast({ visible: true, message: 'Intel briefing copied to clipboard' });
      setTimeout(() => setShareToast({ visible: false, message: '' }), 3000);
    } catch (e) {
      console.warn('Clipboard write failed:', e);
    }
  }, []);

  // Fetch all intelligence data
  const fetchAllData = useCallback(async () => {
    try {
      setIsRefreshing(true);

      // Parallel data fetching for maximum performance
      const [eqRes, nasaRes, flRes, marRes, infRes, weaRes, camRes] = await Promise.allSettled([
        fetch('/api/earthquakes?minMag=2.5&limit=120').then((r) => r.json()),
        fetch('/api/nasa-events').then((r) => r.json()),
        fetch('/api/aviation').then((r) => r.json()),
        fetch('/api/maritime').then((r) => r.json()),
        fetch('/api/infrastructure').then((r) => r.json()),
        fetch('/api/weather?lat=37.77&lon=-122.42').then((r) => r.json()),
        fetch('/api/webcams').then((r) => r.json())
      ]);

      // Parse USGS Earthquakes
      if (eqRes.status === 'fulfilled' && eqRes.value?.features) {
        const parsedQuakes: EarthquakeEvent[] = eqRes.value.features.map((f: any) => ({
          id: f.id || Math.random().toString(36).substring(7),
          mag: f.properties?.mag || 0,
          place: f.properties?.place || 'Unspecified Location',
          time: f.properties?.time || Date.now(),
          updated: f.properties?.updated,
          url: f.properties?.url || 'https://earthquake.usgs.gov',
          felt: f.properties?.felt || 0,
          alert: f.properties?.alert || 'green',
          status: f.properties?.status || 'automatic',
          tsunami: f.properties?.tsunami || 0,
          sig: f.properties?.sig || 0,
          title: f.properties?.title || `M ${f.properties?.mag} Earthquake`,
          coordinates: f.geometry?.coordinates || [0, 0, 0]
        }));
        setEarthquakes(parsedQuakes);
      }

      // Parse NASA Events (Wildfires, Storms, Volcanoes, Floods)
      if (nasaRes.status === 'fulfilled' && nasaRes.value?.events) {
        const parsedNasa: NasaDisasterEvent[] = nasaRes.value.events
          .filter((ev: any) => ev.geometry && ev.geometry.length > 0)
          .map((ev: any) => {
            const catId = ev.categories?.[0]?.id || 'other';
            const geom = ev.geometry[ev.geometry.length - 1];
            return {
              id: ev.id,
              title: ev.title,
              description: ev.description,
              category: catId as any,
              categoryTitle: ev.categories?.[0]?.title || 'Natural Anomaly',
              date: geom.date || new Date().toISOString(),
              coordinates: [geom.coordinates[0], geom.coordinates[1]]
            };
          });
        setNasaEvents(parsedNasa);
      }

      // Parse Flights
      if (flRes.status === 'fulfilled' && flRes.value?.flights) {
        setFlights(flRes.value.flights);
      }

      // Parse Maritime AIS
      if (marRes.status === 'fulfilled' && marRes.value?.vessels) {
        setVessels(marRes.value.vessels);
      }

      // Parse Infrastructure & Conflict Zones
      if (infRes.status === 'fulfilled' && infRes.value) {
        if (infRes.value.conflictZones) setConflictZones(infRes.value.conflictZones);
        if (infRes.value.pipelines) setPipelines(infRes.value.pipelines);
      }

      // Parse Weather
      if (weaRes.status === 'fulfilled' && weaRes.value) {
        setWeather(weaRes.value);
      }

      // Parse Webcams
      if (camRes.status === 'fulfilled' && camRes.value?.webcams) {
        setWebcams(camRes.value.webcams);
      }
    } catch (err) {
      console.error('Data synchronization error:', err);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Initial load + periodic sync
  useEffect(() => {
    fetchAllData();
    const interval = setInterval(fetchAllData, 35000); // 35s polling
    return () => clearInterval(interval);
  }, [fetchAllData]);

  // Layer toggle handlers
  const handleToggleLayer = (layerKey: keyof LayerVisibility) => {
    setLayers((prev) => ({
      ...prev,
      [layerKey]: !prev[layerKey]
    }));
  };

  const handleToggleAllLayers = (enable: boolean) => {
    setLayers({
      earthquakes: enable,
      wildfires: enable,
      severeStorms: enable,
      volcanoes: enable,
      floods: enable,
      aviation: enable,
      maritime: enable,
      infrastructure: enable,
      conflictZones: enable,
      webcams: enable
    });
  };

  // Fly camera to destination
  const handleFlyTo = (coords: [number, number], zoom: number = 8) => {
    window.dispatchEvent(
      new CustomEvent('milz-sentry-flyto', { detail: { coords, zoom } })
    );
  };

  // Fetch Location Intelligence (Atmospheric Weather + News)
  const fetchLocationIntel = useCallback(async (target: TargetLocation) => {
    try {
      setLocationIntelLoading(true);
      const [lon, lat] = target.coords;
      const res = await fetch(
        `/api/location-intel?lat=${lat}&lon=${lon}&name=${encodeURIComponent(
          target.name
        )}&country=${encodeURIComponent(target.country || '')}`
      );
      if (res.ok) {
        const data = await res.json();
        setTargetLocationIntel(data);
      }
    } catch (err) {
      console.warn('Failed to fetch location intel:', err);
    } finally {
      setLocationIntelLoading(false);
    }
  }, []);

  // Handle Search Result Selection (Pin Drop + Camera Movement + Intel Card)
  const handleSearchSelectLocation = (
    coords: [number, number],
    name: string,
    country?: string,
    type?: string
  ) => {
    const newTarget: TargetLocation = { coords, name, country, type };
    setTargetLocation(newTarget);
    setShowLocationCard(true);

    // Calculate smart zoom level based on target accuracy / category
    let targetZoom = 12;
    const lowerType = (type || '').toLowerCase();
    if (
      lowerType.includes('address') ||
      lowerType.includes('street') ||
      lowerType.includes('house') ||
      lowerType.includes('building') ||
      lowerType.includes('poi') ||
      lowerType.includes('amenity') ||
      lowerType.includes('shop') ||
      lowerType.includes('office')
    ) {
      targetZoom = 16; // Close-up street level view
    } else if (lowerType.includes('coordinates')) {
      targetZoom = 14;
    } else if (lowerType.includes('city') || lowerType.includes('town') || lowerType.includes('district') || lowerType.includes('metropolitan')) {
      targetZoom = 11;
    } else if (lowerType.includes('country')) {
      targetZoom = 5;
    } else if (lowerType.includes('state') || lowerType.includes('region')) {
      targetZoom = 7;
    }

    handleFlyTo(coords, targetZoom);
    fetchLocationIntel(newTarget);
  };

  // Handle User Tapping the Target Pin Marker on the Map
  const handleSelectTargetPin = (target: TargetLocation) => {
    setTargetLocation(target);
    setShowLocationCard(true);
    if (!targetLocationIntel || targetLocationIntel.coordinates[0] !== target.coords[0]) {
      fetchLocationIntel(target);
    }
  };

  // Handle Clearing Target Recon Pin
  const handleClearTargetPin = () => {
    setTargetLocation(null);
    setTargetLocationIntel(null);
    setShowLocationCard(false);
  };

  const criticalCount =
    earthquakes.filter((e) => e.mag >= 6.0).length +
    conflictZones.filter((c) => c.severity === 'CRITICAL').length;

  const totalEventCount =
    earthquakes.length + nasaEvents.length + flights.length + vessels.length + webcams.length;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 font-sans">
      {/* 1. Map Engine Canvas */}
      <MapEngine
        earthquakes={earthquakes}
        nasaEvents={nasaEvents}
        flights={flights}
        vessels={vessels}
        conflictZones={conflictZones}
        pipelines={pipelines}
        webcams={webcams}
        layers={layers}
        currentStyle={currentStyle}
        targetLocation={targetLocation}
        onSelectIntel={(item) => setSelectedIntel(item)}
        onSelectTargetPin={handleSelectTargetPin}
        onStyleChange={(style) => setCurrentStyle(style)}
        onMapMove={(c) => setMapCenter({ lat: c.lat, lng: c.lng })}
      />

      {/* 2. Floating Top Header & Search Bar with Window Launchers */}
      <TopHeader
        onSearchSelectLocation={handleSearchSelectLocation}
        onOpenTacticalMenu={() => setTacticalMenuOpen(true)}
        layers={layers}
        onToggleLayer={handleToggleLayer}
        totalEventCount={totalEventCount}
        criticalCount={criticalCount}
        onOpenNews={() => setActiveWindow('news')}
        onOpenWebcams={() => {
          setSelectedWebcamId(null);
          setActiveWindow('webcams');
        }}
        onOpenFinancials={() => setActiveWindow('financials')}
      />

      {/* 3. Bottom Command Drawer */}
      <BottomCommandDrawer
        earthquakes={earthquakes}
        nasaEvents={nasaEvents}
        flights={flights}
        vessels={vessels}
        conflictZones={conflictZones}
        weather={weather}
        onSelectIntel={(item) => setSelectedIntel(item)}
        onFlyTo={handleFlyTo}
      />

      {/* 4. Tactical Menu Drawer */}
      <TacticalMenuDrawer
        isOpen={tacticalMenuOpen}
        onClose={() => setTacticalMenuOpen(false)}
        layers={layers}
        onToggleLayer={handleToggleLayer}
        onToggleAllLayers={handleToggleAllLayers}
        currentStyle={currentStyle}
        onStyleChange={(style) => setCurrentStyle(style)}
        onRefreshData={fetchAllData}
        isRefreshing={isRefreshing}
        counts={{
          earthquakes: earthquakes.length,
          wildfires: nasaEvents.filter((e) => e.category === 'wildfires').length,
          storms: nasaEvents.filter((e) => e.category === 'severeStorms').length,
          volcanoes: nasaEvents.filter((e) => e.category === 'volcanoes').length,
          floods: nasaEvents.filter((e) => e.category === 'floods').length,
          flights: flights.length,
          vessels: vessels.length,
          conflict: conflictZones.length,
          webcams: webcams.length
        }}
        onOpenNews={() => setActiveWindow('news')}
        onOpenWebcams={() => {
          setSelectedWebcamId(null);
          setActiveWindow('webcams');
        }}
        onOpenFinancials={() => setActiveWindow('financials')}
      />

      {/* 5. Selected Intel Detail Modal */}
      <EventDetailModal
        item={selectedIntel}
        onClose={() => setSelectedIntel(null)}
        onFlyTo={handleFlyTo}
        onShareIntel={handleShareIntel}
        onOpenWebcamWindow={(camId) => {
          setSelectedWebcamId(camId || null);
          setActiveWindow('webcams');
        }}
      />

      {/* 5b. Location Target Recon Intelligence Card (Weather, Alerts, Geopolitical News) */}
      {showLocationCard && targetLocation && (
        <LocationIntelCard
          location={targetLocation}
          intel={targetLocationIntel}
          isLoading={locationIntelLoading}
          onClose={() => setShowLocationCard(false)}
          onFlyTo={handleFlyTo}
          onClearPin={handleClearTargetPin}
          earthquakes={earthquakes}
          nasaEvents={nasaEvents}
          conflictZones={conflictZones}
        />
      )}

      {/* 6. Dedicated Window: Global News Wire */}
      <NewsWindow
        isOpen={activeWindow === 'news'}
        onClose={() => setActiveWindow(null)}
        onShareIntel={handleShareIntel}
      />

      {/* 7. Dedicated Window: Live Webcams & Traffic Telemetry */}
      <WebcamWindow
        isOpen={activeWindow === 'webcams'}
        onClose={() => setActiveWindow(null)}
        webcams={webcams}
        selectedCamId={selectedWebcamId}
        onSelectCam={(id) => setSelectedWebcamId(id)}
        onFlyTo={handleFlyTo}
        onShareIntel={handleShareIntel}
      />

      {/* 8. Dedicated Window: Finnhub Market Data & Commodities */}
      <FinancialsWindow
        isOpen={activeWindow === 'financials'}
        onClose={() => setActiveWindow(null)}
        onShareIntel={handleShareIntel}
      />

      {/* 9. Global Share Intel Toast Notification */}
      {shareToast.visible && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-cyan-950/95 border border-cyan-400/80 text-cyan-200 shadow-2xl backdrop-blur-xl font-mono-hud text-xs animate-in fade-in slide-in-from-bottom-2 duration-200">
          <CheckCircle2 size={16} className="text-emerald-400" />
          <span>{shareToast.message}</span>
        </div>
      )}

      {/* 10. AI Chat Bot */}
      <AIChatBot
        context={{
          earthquakes: earthquakes.slice(0, 5),
          nasaEvents: nasaEvents.slice(0, 5),
          conflictZones,
          weather,
          totalEvents: totalEventCount
        }}
      />

      {/* 11. Initial Boot HUD Overlay */}
      {loading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md font-mono-hud text-slate-200">
          <div className="relative flex items-center justify-center mb-4">
            <div className="w-16 h-16 rounded-2xl bg-cyan-950 border-2 border-cyan-400 flex items-center justify-center shadow-2xl shadow-cyan-500/40">
              <Shield className="w-8 h-8 text-cyan-400 animate-pulse" />
            </div>
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-400 rounded-full animate-ping"></span>
          </div>
          <div className="text-lg font-bold tracking-widest text-cyan-400 mb-1">
            MILZ SENTRY COMMAND CENTER
          </div>
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            SYNCHRONIZING SENSOR NETWORKS & LIVE RADAR...
          </div>
        </div>
      )}
    </main>
  );
}
