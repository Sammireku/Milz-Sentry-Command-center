import type { StyleSpecification } from 'maplibre-gl';
import { MapStyleKey } from '../types';

// Complete, self-contained standalone MapLibre Style specifications
// Using high-availability, zero-auth raster tile servers (CartoDB, ESRI, OSM, OpenTopoMap)
export const MAP_STYLES: Record<MapStyleKey, StyleSpecification> = {
  dark: {
    version: 8,
    name: 'Milz Tactical Dark',
    sources: {
      'carto-dark': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'
        ],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap &copy; CARTO'
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#080c14'
        }
      },
      {
        id: 'carto-dark-layer',
        type: 'raster',
        source: 'carto-dark',
        minzoom: 0,
        maxzoom: 20
      }
    ]
  },
  satellite: {
    version: 8,
    name: 'Milz Hybrid Satellite Recon',
    sources: {
      'esri-sat': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        attribution: '&copy; Esri, Maxar, Earthstar Geographics'
      },
      'esri-transportation': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap'
      },
      'esri-reference': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        attribution: '&copy; Esri, HERE, Garmin'
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#020617'
        }
      },
      {
        id: 'esri-sat-layer',
        type: 'raster',
        source: 'esri-sat',
        minzoom: 0,
        maxzoom: 19
      },
      {
        id: 'esri-transportation-layer',
        type: 'raster',
        source: 'esri-transportation',
        minzoom: 0,
        maxzoom: 19,
        paint: {
          'raster-opacity': 0.95
        }
      },
      {
        id: 'esri-reference-layer',
        type: 'raster',
        source: 'esri-reference',
        minzoom: 0,
        maxzoom: 19,
        paint: {
          'raster-opacity': 1.0
        }
      }
    ]
  },
  navigation: {
    version: 8,
    name: 'Milz Midnight Navigation',
    sources: {
      'carto-voyager': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png'
        ],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap &copy; CARTO'
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#090e1a'
        }
      },
      {
        id: 'carto-voyager-layer',
        type: 'raster',
        source: 'carto-voyager',
        minzoom: 0,
        maxzoom: 20
      }
    ]
  },
  terrain: {
    version: 8,
    name: 'Milz Topographic',
    sources: {
      'opentopo': {
        type: 'raster',
        tiles: [
          'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'
        ],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap'
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#060d17'
        }
      },
      {
        id: 'opentopo-layer',
        type: 'raster',
        source: 'opentopo',
        minzoom: 0,
        maxzoom: 17
      }
    ]
  }
};
