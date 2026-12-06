import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { ScatterplotLayer } from '@deck.gl/layers';
import { Crosshair, Plus, Minus, Compass, Layers, MapPin } from 'lucide-react';
import { MAP_STYLES } from '../../utils/mapStyles';
import type { MapStyleKey, TargetLocation } from '../../types';
import { DOMAIN_META, type UnifiedEvent } from '../../types/v2';

interface MapEngineV2Props {
  events: UnifiedEvent[];
  currentStyle: MapStyleKey;
  radarTileTemplate: string | null;
  showRadarOverlay: boolean;
  targetLocation: TargetLocation | null;
  onSelectEvent: (ev: UnifiedEvent) => void;
  onSelectTargetPin: (target: TargetLocation) => void;
  onStyleChange: (style: MapStyleKey) => void;
}

export const MapEngineV2: React.FC<MapEngineV2Props> = ({
  events,
  currentStyle,
  radarTileTemplate,
  showRadarOverlay,
  targetLocation,
  onSelectEvent,
  onSelectTargetPin,
  onStyleChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const targetMarkerRef = useRef<maplibregl.Marker | null>(null);
  const isFirstStyle = useRef(true);

  const [mapReady, setMapReady] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; event: UnifiedEvent } | null>(null);
  const [centerInfo, setCenterInfo] = useState({ lat: 20, lng: 0, zoom: 2.2 });

  // Keep latest callbacks in refs to avoid recreating deck.gl overlay listener closures
  const onSelectRef = useRef(onSelectEvent);
  onSelectRef.current = onSelectEvent;

  // 1. Initialize MapLibre + deck.gl MapboxOverlay
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLES[currentStyle] || MAP_STYLES.dark,
      center: [0, 20],
      zoom: 2.2,
      attributionControl: false,
      renderWorldCopies: true,
      maxPitch: 70,
    });

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    const overlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
    });

    map.on('load', () => {
      map.addControl(overlay as unknown as maplibregl.IControl);
      setMapReady(true);
      map.resize();
    });

    map.on('move', () => {
      const c = map.getCenter();
      setCenterInfo({ lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    const handleResize = () => map.resize();
    const handleFlyTo = (evt: Event) => {
      const detail = (evt as CustomEvent).detail;
      if (detail?.coords && Array.isArray(detail.coords)) {
        map.flyTo({
          center: [detail.coords[0], detail.coords[1]],
          zoom: detail.zoom ?? 6,
          duration: 1100,
          essential: true,
        });
      }
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('milz-sentry-flyto', handleFlyTo);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('milz-sentry-flyto', handleFlyTo);
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // 2. Switch Basemap Styles
  useEffect(() => {
    if (!mapRef.current) return;
    if (isFirstStyle.current) {
      isFirstStyle.current = false;
      return;
    }
    mapRef.current.setStyle(MAP_STYLES[currentStyle] || MAP_STYLES.dark);
  }, [currentStyle]);

  // 3. RainViewer Radar Raster Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const applyRadar = () => {
      try {
        if (map.getLayer('rainviewer-radar-layer')) {
          map.removeLayer('rainviewer-radar-layer');
        }
        if (map.getSource('rainviewer-radar-src')) {
          map.removeSource('rainviewer-radar-src');
        }
        if (showRadarOverlay && radarTileTemplate) {
          map.addSource('rainviewer-radar-src', {
            type: 'raster',
            tiles: [radarTileTemplate],
            tileSize: 256,
            attribution: 'RainViewer',
          });
          map.addLayer({
            id: 'rainviewer-radar-layer',
            type: 'raster',
            source: 'rainviewer-radar-src',
            paint: { 'raster-opacity': 0.65 },
          });
        }
      } catch {
        // Style might still be loading; styledata listener re-applies cleanly
      }
    };

    applyRadar();
    map.on('styledata', applyRadar);
    return () => {
      map.off('styledata', applyRadar);
    };
  }, [mapReady, showRadarOverlay, radarTileTemplate, currentStyle]);

  // 4. Update deck.gl ScatterplotLayer with normalized spatial events
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const spatialEvents = events.filter(
      (e) => typeof e.lat === 'number' && typeof e.lng === 'number' && Number.isFinite(e.lat) && Number.isFinite(e.lng)
    );

    const layer = new ScatterplotLayer<UnifiedEvent>({
      id: 'milz-events-scatter',
      data: spatialEvents,
      pickable: true,
      opacity: 0.88,
      stroked: true,
      filled: true,
      radiusUnits: 'pixels',
      radiusMinPixels: 4,
      radiusMaxPixels: 18,
      lineWidthMinPixels: 1.5,
      getPosition: (d) => [d.lng as number, d.lat as number],
      getRadius: (d) => Math.max(4, Math.min(18, 3 + d.severity / 7)),
      getFillColor: (d) => {
        const rgb = DOMAIN_META[d.domain]?.colorRgb || [56, 189, 248];
        return [rgb[0], rgb[1], rgb[2], d.severity >= 70 ? 230 : 185];
      },
      getLineColor: (d) => (d.severity >= 75 ? [255, 255, 255, 240] : [15, 23, 42, 220]),
      onHover: (info) => {
        if (info.object) {
          setHoverInfo({ x: info.x, y: info.y, event: info.object });
        } else {
          setHoverInfo(null);
        }
      },
      onClick: (info) => {
        if (info.object) {
          onSelectRef.current(info.object);
        }
      },
      updateTriggers: {
        getPosition: spatialEvents.length,
        getFillColor: spatialEvents.length,
        getRadius: spatialEvents.length,
      },
    });

    overlay.setProps({ layers: [layer] });
  }, [events]);

  // 5. Render Searched Target Pin Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (targetMarkerRef.current) {
      targetMarkerRef.current.remove();
      targetMarkerRef.current = null;
    }
    if (!targetLocation) return;

    const el = document.createElement('div');
    el.className = 'cursor-pointer flex items-center justify-center w-8 h-8 rounded-full bg-sky-500/25 border-2 border-sky-400 text-sky-300 shadow-lg';
    const dot = document.createElement('div');
    dot.className = 'w-2.5 h-2.5 rounded-full bg-sky-300';
    el.appendChild(dot);

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectTargetPin(targetLocation);
    });

    targetMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat(targetLocation.coords)
      .addTo(map);
  }, [targetLocation, mapReady, onSelectTargetPin]);

  const handleGeolocate = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo({
          center: [pos.coords.longitude, pos.coords.latitude],
          zoom: 10,
          duration: 1000,
        });
      },
      () => {}
    );
  };

  return (
    <div className="relative w-full h-full bg-[#080c14]">
      <div ref={containerRef} className="w-full h-full" />

      {/* Hover Tooltip */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-30 max-w-xs px-3 py-2 rounded-lg bg-slate-950/95 border border-slate-700 text-slate-100 shadow-xl text-xs"
          style={{ left: Math.min(hoverInfo.x + 12, window.innerWidth - 260), top: Math.max(8, hoverInfo.y - 12) }}
        >
          <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400 mb-0.5">
            <span>{DOMAIN_META[hoverInfo.event.domain]?.label}</span>
            <span className="font-mono-hud tabular-nums font-semibold text-amber-400">
              Sev {hoverInfo.event.severity}
            </span>
          </div>
          <div className="font-medium text-slate-100 line-clamp-2">{hoverInfo.event.title}</div>
        </div>
      )}

      {/* Compact Map Controls */}
      <div className="absolute right-3 bottom-12 z-20 flex flex-col gap-1.5">
        <div className="relative">
          <button
            onClick={() => setStyleMenuOpen((v) => !v)}
            title="Map Layers"
            className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
          >
            <Layers size={16} />
          </button>
          {styleMenuOpen && (
            <div className="absolute right-11 bottom-0 w-40 bg-slate-900/95 border border-slate-700 rounded-lg p-1 shadow-xl">
              {(['dark', 'satellite', 'navigation', 'terrain'] as MapStyleKey[]).map((key) => (
                <button
                  key={key}
                  onClick={() => {
                    onStyleChange(key);
                    setStyleMenuOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs capitalize transition-colors ${
                    currentStyle === key ? 'bg-sky-500/20 text-sky-300 font-medium' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={() => mapRef.current?.zoomIn()}
          title="Zoom In"
          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
        >
          <Plus size={16} />
        </button>
        <button
          onClick={() => mapRef.current?.zoomOut()}
          title="Zoom Out"
          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
        >
          <Minus size={16} />
        </button>
        <button
          onClick={() => mapRef.current?.resetNorthPitch({ duration: 400 })}
          title="Reset Bearing & Pitch"
          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
        >
          <Compass size={16} />
        </button>
        <button
          onClick={handleGeolocate}
          title="Center on My Location"
          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
        >
          <Crosshair size={16} />
        </button>
        <button
          onClick={() => mapRef.current?.flyTo({ center: [0, 20], zoom: 2.2, duration: 900 })}
          title="Global Center"
          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center"
        >
          <MapPin size={16} />
        </button>
      </div>

      {/* Coordinate Readout */}
      <div className="hidden sm:flex items-center gap-3 absolute left-3 bottom-12 z-20 px-2.5 py-1 rounded bg-slate-900/85 border border-slate-800 text-[11px] font-mono-hud tabular-nums text-slate-400">
        <span>{centerInfo.lat.toFixed(3)}, {centerInfo.lng.toFixed(3)}</span>
        <span>z{centerInfo.zoom.toFixed(1)}</span>
      </div>
    </div>
  );
};
