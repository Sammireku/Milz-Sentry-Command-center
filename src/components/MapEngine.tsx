import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  EarthquakeEvent,
  NasaDisasterEvent,
  FlightTrack,
  MaritimeVessel,
  ConflictZone,
  Pipeline,
  WebcamItem,
  LayerVisibility,
  MapStyleKey,
  SelectedIntelItem,
  TargetLocation
} from '../types';
import { MAP_STYLES } from '../utils/mapStyles';
import {
  Crosshair,
  Plus,
  Minus,
  RotateCcw,
  Compass,
  Layers,
  MapPin,
  Video
} from 'lucide-react';

interface MapEngineProps {
  earthquakes: EarthquakeEvent[];
  nasaEvents: NasaDisasterEvent[];
  flights: FlightTrack[];
  vessels: MaritimeVessel[];
  conflictZones: ConflictZone[];
  pipelines: Pipeline[];
  webcams: WebcamItem[];
  layers: LayerVisibility;
  currentStyle: MapStyleKey;
  targetLocation?: TargetLocation | null;
  onSelectIntel: (item: SelectedIntelItem) => void;
  onSelectTargetPin?: (target: TargetLocation) => void;
  onMapMove?: (coords: { lat: number; lng: number; zoom: number }) => void;
  onMapLoaded?: () => void;
  onStyleChange?: (style: MapStyleKey) => void;
}

export const MapEngine: React.FC<MapEngineProps> = ({
  earthquakes,
  nasaEvents,
  flights,
  vessels,
  conflictZones,
  pipelines,
  webcams,
  layers,
  currentStyle,
  targetLocation,
  onSelectIntel,
  onSelectTargetPin,
  onMapMove,
  onMapLoaded,
  onStyleChange
}) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(2.2);
  const [centerCoords, setCenterCoords] = useState<{ lat: number; lng: number }>({ lat: 20, lng: 0 });
  const [userLocating, setUserLocating] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const isInitialMount = useRef(true);

  // Marker storage refs to cleanly add/remove markers
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const targetPinMarkerRef = useRef<maplibregl.Marker | null>(null);

  // 1. Initialize MapLibre Map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    try {
      const initialStyle = MAP_STYLES[currentStyle] || MAP_STYLES.dark;

      const mapInstance = new maplibregl.Map({
        container: mapContainer.current,
        style: initialStyle,
        center: [0, 20],
        zoom: 2.2,
        attributionControl: false,
        renderWorldCopies: true,
        pitchWithRotate: true,
        maxPitch: 75
      });

      mapInstance.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

      mapInstance.on('load', () => {
        setMapReady(true);
        onMapLoaded?.();
        mapInstance.resize();
      });

      mapInstance.on('move', () => {
        const center = mapInstance.getCenter();
        const zoom = mapInstance.getZoom();
        setCurrentZoom(zoom);
        setCenterCoords({ lat: center.lat, lng: center.lng });
        onMapMove?.({ lat: center.lat, lng: center.lng, zoom });
      });

      map.current = mapInstance;

      // Handle window resize dynamically
      const handleResize = () => {
        if (map.current) {
          map.current.resize();
        }
      };
      window.addEventListener('resize', handleResize);

      // Handle custom fly-to dispatch events
      const handleFlyToEvent = (e: any) => {
        const { coords, zoom } = e.detail || {};
        if (map.current && coords && Array.isArray(coords) && coords.length >= 2) {
          map.current.flyTo({
            center: [coords[0], coords[1]],
            zoom: zoom || 8,
            essential: true,
            duration: 2000
          });
        }
      };
      window.addEventListener('milz-sentry-flyto', handleFlyToEvent);

      return () => {
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('milz-sentry-flyto', handleFlyToEvent);
        if (map.current) {
          map.current.remove();
          map.current = null;
        }
      };
    } catch (err) {
      console.error('Error creating map instance:', err);
    }
  }, []);

  // 2. Handle Basemap Style Changes safely
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    if (!map.current || !mapReady) return;

    try {
      const nextStyle = MAP_STYLES[currentStyle] || MAP_STYLES.dark;
      map.current.setStyle(nextStyle);
    } catch (e) {
      console.warn('Style update caught:', e);
    }
  }, [currentStyle, mapReady]);

  // 3. Render Custom Map Markers
  useEffect(() => {
    if (!map.current || !mapReady) return;

    // Clear previous markers safely
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const mapInst = map.current;

    // --- Earthquakes ---
    if (layers.earthquakes) {
      earthquakes.forEach((eq) => {
        const [lon, lat, depth] = eq.coordinates;
        const el = document.createElement('div');
        el.className = 'cursor-pointer group relative flex items-center justify-center';
        
        let size = 22;
        let color = '#38bdf8';
        let pulseColor = 'bg-cyan-500/30';

        if (eq.mag >= 6.5) {
          size = 36;
          color = '#ef4444';
          pulseColor = 'bg-red-500/40';
        } else if (eq.mag >= 5.0) {
          size = 28;
          color = '#f97316';
          pulseColor = 'bg-orange-500/30';
        } else if (eq.mag >= 4.0) {
          size = 24;
          color = '#eab308';
          pulseColor = 'bg-yellow-500/20';
        }

        el.innerHTML = `
          <div class="relative flex items-center justify-center" style="width: ${size}px; height: ${size}px;">
            <div class="absolute inset-0 rounded-full ${pulseColor} marker-pulse-ring pointer-events-none"></div>
            <div class="w-full h-full rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-lg transition-transform duration-200 group-hover:scale-125 border border-white/70" style="background-color: ${color};">
              ${eq.mag.toFixed(1)}
            </div>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'earthquake',
            id: eq.id,
            title: `M ${eq.mag.toFixed(1)} - ${eq.place}`,
            subtitle: `Depth: ${depth ? depth.toFixed(1) : '10.0'} km • Felt reports: ${eq.felt || 0}`,
            severity: eq.mag >= 6.0 ? 'CRITICAL' : eq.mag >= 5.0 ? 'HIGH' : 'ELEVATED',
            timestamp: eq.time,
            coordinates: [lon, lat],
            metrics: {
              Magnitude: eq.mag.toFixed(1),
              'Depth (km)': depth ? depth.toFixed(1) : 10,
              Tsunami: eq.tsunami ? 'WARNING ISSUED' : 'None',
              Status: eq.status.toUpperCase()
            },
            sourceName: 'USGS Earthquake Hazards',
            sourceUrl: eq.url
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

    // --- NASA Disaster Events ---
    nasaEvents.forEach((ev) => {
      const isVisible =
        (ev.category === 'wildfires' && layers.wildfires) ||
        (ev.category === 'severeStorms' && layers.severeStorms) ||
        (ev.category === 'volcanoes' && layers.volcanoes) ||
        (ev.category === 'floods' && layers.floods);

      if (!isVisible) return;

      const [lon, lat] = ev.coordinates;
      const el = document.createElement('div');
      el.className = 'cursor-pointer group flex items-center justify-center';

      let iconHtml = '';
      let bgStyle = 'bg-amber-500';

      if (ev.category === 'wildfires') {
        bgStyle = 'bg-red-600 shadow-red-500/50';
        iconHtml = `<svg class="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M12 23c-4.97 0-9-4.03-9-9 0-3.93 2.5-7.3 6.07-8.52.41-.14.85.12.92.55.03.22-.05.44-.22.58-1.57 1.34-2.48 3.28-2.48 5.39 0 3.7 2.87 6.74 6.53 6.98.44.03.78.4.75.84-.03.42-.38.74-.8.74-.26 0-.52-.08-.77-.18zm6.53-12.02c-.37-.23-.85-.11-1.08.26-.64 1.05-1.59 1.86-2.73 2.33-.4.17-.6.62-.43 1.02.17.4.62.6 1.02.43 1.48-.61 2.71-1.67 3.54-3.03.23-.37.11-.85-.26-1.08z"/></svg>`;
      } else if (ev.category === 'severeStorms') {
        bgStyle = 'bg-sky-500 shadow-sky-500/50';
        iconHtml = `<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
      } else if (ev.category === 'volcanoes') {
        bgStyle = 'bg-orange-600 shadow-orange-500/50';
        iconHtml = `<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>`;
      } else {
        bgStyle = 'bg-blue-600 shadow-blue-500/50';
        iconHtml = `<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M2 12c.6 0 1.2-.4 1.4-1 .6-1.8 2.2-3 4.1-3 1.9 0 3.5 1.2 4.1 3 .4 1.2 1.6 2 2.9 2s2.5-.8 2.9-2c.6-1.8 2.2-3 4.1-3 1.9 0 3.5 1.2 4.1 3 .2.6.8 1 1.4 1"/></svg>`;
      }

      el.innerHTML = `
        <div class="p-1.5 rounded-full ${bgStyle} shadow-lg border border-white/70 hover:scale-125 transition-transform duration-200">
          ${iconHtml}
        </div>
      `;

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectIntel({
          type: ev.category as any,
          id: ev.id,
          title: ev.title,
          subtitle: ev.description || `${ev.categoryTitle} Observation`,
          severity: ev.category === 'wildfires' || ev.category === 'volcanoes' ? 'HIGH' : 'ELEVATED',
          timestamp: ev.date,
          coordinates: [lon, lat],
          metrics: {
            Category: ev.categoryTitle,
            Date: new Date(ev.date).toLocaleDateString(),
            Latitude: lat.toFixed(3),
            Longitude: lon.toFixed(3)
          },
          sourceName: 'NASA EONET / EOSDIS Earthdata',
          sourceUrl: 'https://eonet.gsfc.nasa.gov'
        });
      });

      const marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(mapInst);
      markersRef.current.push(marker);
    });

    // --- Live Aviation Flights ---
    if (layers.aviation) {
      flights.forEach((fl) => {
        const el = document.createElement('div');
        el.className = 'cursor-pointer group flex items-center justify-center';
        
        el.innerHTML = `
          <div class="relative flex items-center justify-center">
            <div class="p-1 rounded-full bg-cyan-900/90 border border-cyan-400/70 shadow-cyan-500/40 shadow-sm transform transition-transform duration-200 group-hover:scale-125" style="transform: rotate(${fl.true_track}deg);">
              <svg class="w-3.5 h-3.5 text-cyan-300" viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>
            </div>
            <div class="absolute -bottom-4 bg-slate-900/90 text-[9px] font-mono text-cyan-300 px-1 rounded border border-cyan-500/30 whitespace-nowrap opacity-80 group-hover:opacity-100">
              ${fl.callsign}
            </div>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'flight',
            id: fl.icao24,
            title: `Flight ${fl.callsign} (${fl.origin_country})`,
            subtitle: `Altitude: ${(fl.baro_altitude * 3.28084).toFixed(0)} ft • Speed: ${(fl.velocity * 1.94384).toFixed(0)} kts`,
            severity: 'INFO',
            coordinates: [fl.longitude, fl.latitude],
            metrics: {
              Callsign: fl.callsign,
              ICAO24: fl.icao24.toUpperCase(),
              Country: fl.origin_country,
              Altitude: `${(fl.baro_altitude * 3.28084).toFixed(0)} ft`,
              Speed: `${(fl.velocity * 1.94384).toFixed(0)} kts`,
              Heading: `${fl.true_track.toFixed(0)}°`
            },
            sourceName: 'Flight Radar Telemetry / OpenSky',
            sourceUrl: 'https://opensky-network.org'
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat([fl.longitude, fl.latitude]).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

    // --- Maritime Vessels ---
    if (layers.maritime) {
      vessels.forEach((v) => {
        const el = document.createElement('div');
        el.className = 'cursor-pointer group flex items-center justify-center';

        el.innerHTML = `
          <div class="relative flex items-center justify-center">
            <div class="p-1 rounded bg-emerald-950/90 border border-emerald-400/80 shadow-emerald-500/40 shadow-sm transform transition-transform group-hover:scale-125">
              <svg class="w-3.5 h-3.5 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.23M12 10V4M8 6h8"/></svg>
            </div>
            <div class="absolute -bottom-4 bg-slate-900/90 text-[8.5px] font-mono text-emerald-300 px-1 rounded border border-emerald-500/30 whitespace-nowrap opacity-80 group-hover:opacity-100">
              ${v.name}
            </div>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'vessel',
            id: v.id,
            title: `Vessel: ${v.name} (${v.flag})`,
            subtitle: `${v.type} • Destination: ${v.dest}`,
            severity: 'INFO',
            coordinates: v.coordinates,
            metrics: {
              Type: v.type,
              Speed: `${v.speed} kts`,
              Heading: `${v.heading}°`,
              Status: v.status,
              Flag: v.flag,
              Destination: v.dest
            },
            sourceName: 'AIS Marine Traffic Tracker',
            sourceUrl: 'https://www.marinetraffic.com'
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat(v.coordinates).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

    // --- Webcam & Live Traffic Camera Markers ---
    if (layers.webcams) {
      webcams.forEach((cam) => {
        const el = document.createElement('div');
        el.className = 'cursor-pointer group flex items-center justify-center';

        el.innerHTML = `
          <div class="relative flex items-center justify-center">
            <div class="absolute w-6 h-6 rounded-full bg-cyan-400/30 marker-pulse-ring pointer-events-none"></div>
            <div class="p-1.5 rounded-xl bg-slate-950 border-2 border-cyan-400 text-cyan-300 shadow-lg shadow-cyan-500/30 group-hover:scale-125 transition-transform duration-200 flex items-center justify-center">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/></svg>
            </div>
            <div class="absolute -bottom-4 bg-slate-950/95 text-[9px] font-mono text-cyan-200 px-1.5 py-0.2 rounded border border-cyan-500/40 whitespace-nowrap opacity-90 group-hover:opacity-100 shadow-md">
              📹 ${cam.city}
            </div>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'webcam',
            id: cam.id,
            title: `Live Cam: ${cam.title}`,
            subtitle: `${cam.city}, ${cam.country} • ${cam.type.toUpperCase()}`,
            severity: 'INFO',
            coordinates: cam.coordinates,
            metrics: {
              City: cam.city,
              Country: cam.country,
              Congestion: cam.trafficMetrics?.congestion || 'Moderate',
              'Flow Rate': `${cam.trafficMetrics?.flowRate || 40} veh/min`,
              'Avg Speed': `${cam.trafficMetrics?.avgSpeedKmh || 45} km/h`,
              Visibility: `${cam.trafficMetrics?.visibilityKm || 12} km`
            },
            details: `Real-time optical surveillance node capturing vehicular and perimeter flow in ${cam.city}.`,
            sourceName: 'Windy Webcams & Traffic Recon Grid',
            sourceUrl: cam.playerUrl
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat(cam.coordinates).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

    // --- Conflict & Strategic Threat Zones ---
    if (layers.conflictZones) {
      conflictZones.forEach((cz) => {
        const el = document.createElement('div');
        el.className = 'cursor-pointer group flex items-center justify-center';

        const isCrit = cz.severity === 'CRITICAL';

        el.innerHTML = `
          <div class="relative flex items-center justify-center">
            <div class="absolute w-8 h-8 rounded-full ${isCrit ? 'bg-red-500/30' : 'bg-amber-500/30'} marker-pulse-ring pointer-events-none"></div>
            <div class="p-1.5 rounded-lg ${isCrit ? 'bg-red-950 border-red-500 text-red-300' : 'bg-amber-950 border-amber-500 text-amber-300'} border shadow-lg flex items-center gap-1">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
              <span class="text-[9px] font-mono font-bold tracking-tight">${cz.severity}</span>
            </div>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'conflict',
            id: cz.id,
            title: cz.title,
            subtitle: cz.type,
            severity: cz.severity,
            coordinates: cz.coordinates,
            details: cz.details,
            metrics: {
              Severity: cz.severity,
              Classification: cz.type,
              Status: 'ACTIVE RECON WATCH'
            },
            sourceName: 'Geopolitical Risk & Chokepoint Advisory',
            sourceUrl: 'https://acleddata.com'
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat(cz.coordinates).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

    // --- Critical Infrastructure Pipelines ---
    if (layers.infrastructure) {
      pipelines.forEach((pl) => {
        const el = document.createElement('div');
        el.className = 'cursor-pointer group flex items-center justify-center';

        el.innerHTML = `
          <div class="p-1 rounded bg-slate-900 border border-purple-400 text-purple-300 shadow-md hover:scale-110 transition-transform">
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M12 12v9M8 17l4 4 4-4"/></svg>
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectIntel({
            type: 'pipeline',
            id: pl.id,
            title: pl.name,
            subtitle: `Origin: ${pl.origin} → Destination: ${pl.destination}`,
            severity: pl.status.includes('Restricted') || pl.status.includes('Damaged') ? 'HIGH' : 'INFO',
            coordinates: pl.coordinates,
            metrics: {
              Status: pl.status,
              Origin: pl.origin,
              Destination: pl.destination
            },
            sourceName: 'Global Energy Infrastructure Monitor'
          });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat(pl.coordinates).addTo(mapInst);
        markersRef.current.push(marker);
      });
    }

  }, [
    mapReady,
    earthquakes,
    nasaEvents,
    flights,
    vessels,
    conflictZones,
    pipelines,
    webcams,
    layers,
    onSelectIntel
  ]);

  // 4. Render Target Recon Pin for Search / Focused Location
  useEffect(() => {
    if (!map.current || !mapReady) return;

    if (targetPinMarkerRef.current) {
      targetPinMarkerRef.current.remove();
      targetPinMarkerRef.current = null;
    }

    if (!targetLocation) return;

    const [lon, lat] = targetLocation.coords;
    const el = document.createElement('div');
    el.className = 'cursor-pointer group relative flex flex-col items-center justify-center -translate-y-4';
    el.title = `Target: ${targetLocation.name} (Tap for Weather, Alerts & News)`;

    el.innerHTML = `
      <div class="relative flex items-center justify-center">
        <!-- Multi-layer glowing tactical radar pulse ring -->
        <div class="absolute w-12 h-12 rounded-full bg-cyan-400/40 marker-pulse-ring pointer-events-none"></div>
        <div class="absolute w-7 h-7 rounded-full bg-emerald-400/30 marker-pulse-ring pointer-events-none" style="animation-delay: 0.5s;"></div>
        
        <!-- Target Pin Head -->
        <div class="relative w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-600 via-cyan-500 to-emerald-400 border-2 border-white shadow-xl shadow-cyan-500/60 flex items-center justify-center transform group-hover:scale-125 transition-transform duration-200">
          <svg class="w-4 h-4 text-slate-950 font-bold" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>
      </div>

      <!-- Target Location Pill Badge -->
      <div class="mt-1 bg-slate-950/95 border border-cyan-400/80 text-cyan-200 text-[10px] font-mono-hud font-bold px-2 py-0.5 rounded-full shadow-2xl shadow-black whitespace-nowrap group-hover:scale-110 transition-transform flex items-center gap-1">
        <span class="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping"></span>
        <span class="max-w-[130px] sm:max-w-[180px] truncate">${targetLocation.name.split(',')[0]}</span>
      </div>
    `;

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectTargetPin?.(targetLocation);
    });

    targetPinMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([lon, lat])
      .addTo(map.current);

    return () => {
      if (targetPinMarkerRef.current) {
        targetPinMarkerRef.current.remove();
        targetPinMarkerRef.current = null;
      }
    };
  }, [targetLocation, mapReady, onSelectTargetPin]);

  // Geolocation trigger
  const handleLocateUser = useCallback(() => {
    if (!map.current) return;
    setUserLocating(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { longitude, latitude } = pos.coords;
        map.current?.flyTo({
          center: [longitude, latitude],
          zoom: 9,
          pitch: 35,
          essential: true,
          duration: 2500
        });

        if (userMarkerRef.current) {
          userMarkerRef.current.setLngLat([longitude, latitude]);
        } else if (map.current) {
          const userEl = document.createElement('div');
          userEl.className = 'relative flex items-center justify-center';
          userEl.innerHTML = `
            <div class="absolute w-8 h-8 rounded-full bg-blue-500/30 marker-pulse-ring pointer-events-none"></div>
            <div class="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg shadow-blue-500/50"></div>
          `;
          userMarkerRef.current = new maplibregl.Marker({ element: userEl })
            .setLngLat([longitude, latitude])
            .addTo(map.current);
        }

        setUserLocating(false);
      },
      (err) => {
        console.warn('Geolocation failed/denied:', err);
        map.current?.flyTo({ center: [-122.4194, 37.7749], zoom: 7 });
        setUserLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  return (
    <div className="relative w-full h-full min-h-screen overflow-hidden bg-slate-950">
      {/* MapLibre Canvas Container */}
      <div ref={mapContainer} className="absolute inset-0 w-full h-full" />

      {/* Crosshair Center Reticle */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-25">
        <div className="relative w-12 h-12 flex items-center justify-center">
          <div className="absolute w-full h-[1px] bg-cyan-400"></div>
          <div className="absolute h-full w-[1px] bg-cyan-400"></div>
          <div className="w-5 h-5 rounded-full border border-cyan-400"></div>
        </div>
      </div>

      {/* Floating Tactical Map Controls (Right Side) */}
      <div className="absolute top-40 right-4 z-20 flex flex-col gap-1">
        {/* Style Selector Dropdown Trigger */}
        <div className="relative">
          <button
            onClick={() => setStyleMenuOpen(!styleMenuOpen)}
            title="Map Basemap Style"
            className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 hover:text-cyan-400 hover:border-cyan-500/50 backdrop-blur-md shadow-xl transition-colors flex items-center justify-center"
          >
            <Layers size={18} />
          </button>

          {styleMenuOpen && (
            <div className="absolute right-12 top-0 w-44 bg-slate-900/95 border border-cyan-500/30 rounded-xl shadow-2xl p-1.5 backdrop-blur-xl flex flex-col gap-1 z-30 font-mono-hud text-xs">
              <div className="px-2 py-1 text-[10px] text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                Basemap Feed
              </div>
              <button
                onClick={() => {
                  onStyleChange?.('dark');
                  setStyleMenuOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between ${
                  currentStyle === 'dark' ? 'bg-cyan-950 text-cyan-300 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>🌌 Tactical HUD</span>
                {currentStyle === 'dark' && <span className="text-[10px] text-cyan-400">●</span>}
              </button>
              <button
                onClick={() => {
                  onStyleChange?.('satellite');
                  setStyleMenuOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between ${
                  currentStyle === 'satellite' ? 'bg-cyan-950 text-cyan-300 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>🛰️ Satellite Recon</span>
                {currentStyle === 'satellite' && <span className="text-[10px] text-cyan-400">●</span>}
              </button>
              <button
                onClick={() => {
                  onStyleChange?.('navigation');
                  setStyleMenuOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between ${
                  currentStyle === 'navigation' ? 'bg-cyan-950 text-cyan-300 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>🗺️ Midnight Street</span>
                {currentStyle === 'navigation' && <span className="text-[10px] text-cyan-400">●</span>}
              </button>
              <button
                onClick={() => {
                  onStyleChange?.('terrain');
                  setStyleMenuOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between ${
                  currentStyle === 'terrain' ? 'bg-cyan-950 text-cyan-300 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>⛰️ Topographic</span>
                {currentStyle === 'terrain' && <span className="text-[10px] text-cyan-400">●</span>}
              </button>
            </div>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex flex-col bg-slate-900/90 border border-slate-700/80 rounded-xl overflow-hidden backdrop-blur-md shadow-xl divide-y divide-slate-800">
          <button
            onClick={() => map.current?.zoomIn()}
            title="Zoom In"
            className="p-2.5 text-slate-200 hover:text-cyan-400 hover:bg-slate-800/80 transition-colors flex items-center justify-center"
          >
            <Plus size={18} />
          </button>
          <button
            onClick={() => map.current?.zoomOut()}
            title="Zoom Out"
            className="p-2.5 text-slate-200 hover:text-cyan-400 hover:bg-slate-800/80 transition-colors flex items-center justify-center"
          >
            <Minus size={18} />
          </button>
        </div>

        {/* Reset Camera / Compass */}
        <button
          onClick={() => map.current?.resetNorthPitch({ duration: 1000 })}
          title="Reset Bearing & Pitch"
          className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 hover:text-cyan-400 hover:border-cyan-500/50 backdrop-blur-md shadow-xl transition-colors flex items-center justify-center"
        >
          <Compass size={18} />
        </button>

        {/* Locate Me Button */}
        <button
          onClick={handleLocateUser}
          title="Center on My Location"
          className={`p-2.5 rounded-xl bg-slate-900/90 border ${
            userLocating ? 'border-cyan-400 text-cyan-400 animate-pulse' : 'border-slate-700/80 text-slate-200 hover:text-cyan-400 hover:border-cyan-500/50'
          } backdrop-blur-md shadow-xl transition-colors flex items-center justify-center`}
        >
          <MapPin size={18} />
        </button>

        {/* Global Reset View */}
        <button
          onClick={() => map.current?.flyTo({ center: [0, 20], zoom: 2.2, pitch: 0, bearing: 0 })}
          title="Global Center Overview"
          className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 hover:text-cyan-400 hover:border-cyan-500/50 backdrop-blur-md shadow-xl transition-colors flex items-center justify-center"
        >
          <Crosshair size={18} />
        </button>
      </div>

      {/* Floating Tactical Telemetry Readout (Bottom-Left) */}
      <div className="absolute bottom-4 left-4 z-20 hidden sm:flex items-center gap-2 font-mono-hud text-[11px] bg-slate-950/85 border border-slate-800/90 px-3 py-1.5 rounded-lg text-slate-400 backdrop-blur-md">
        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></div>
        <span className="text-slate-200 font-semibold">GRID:</span>
        <span>LAT {centerCoords.lat.toFixed(4)}°</span>
        <span className="text-slate-600">|</span>
        <span>LON {centerCoords.lng.toFixed(4)}°</span>
        <span className="text-slate-600">|</span>
        <span>ZOOM {currentZoom.toFixed(1)}x</span>
      </div>
    </div>
  );
};
