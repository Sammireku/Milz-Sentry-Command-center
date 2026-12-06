import { create } from 'zustand';
import type {
  AlertLogRecord,
  DailyBriefRecord,
  DashboardTab,
  EventDomain,
  KpiSnapshot,
  SourceHealthRecord,
  TimeWindowHours,
  UnifiedEvent,
  WatchlistRule,
} from '../types/v2';
import type { MapStyleKey, TargetLocation, LocationIntel } from '../types';

export interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string | null;
  role: 'admin' | 'analyst';
}

interface SentryState {
  authReady: boolean;
  sessionUser: AuthSessionUser | null;
  authError: string | null;

  activeTab: DashboardTab;
  events: UnifiedEvent[];
  eventsLoading: boolean;
  selectedEventId: string | null;
  kpis: KpiSnapshot | null;
  sourceHealth: SourceHealthRecord[];
  latestBrief: DailyBriefRecord | null;
  watchlists: WatchlistRule[];
  alerts: AlertLogRecord[];

  enabledDomains: Record<EventDomain, boolean>;
  showRadarOverlay: boolean;
  windowHours: TimeWindowHours;
  minSeverity: number;
  searchQuery: string;

  sensitiveLayerEnabled: boolean;
  sensitiveAcknowledged: boolean;
  showSensitiveModal: boolean;

  mapStyle: MapStyleKey;
  radarTileTemplate: string | null;
  targetLocation: TargetLocation | null;
  targetLocationIntel: LocationIntel | null;
  locationIntelLoading: boolean;
  showLocationCard: boolean;

  setAuthState: (ready: boolean, user: AuthSessionUser | null, error?: string | null) => void;
  setActiveTab: (tab: DashboardTab) => void;
  setEvents: (events: UnifiedEvent[]) => void;
  upsertLiveEvent: (ev: UnifiedEvent) => void;
  setEventsLoading: (loading: boolean) => void;
  setSelectedEventId: (id: string | null) => void;
  setKpis: (kpis: KpiSnapshot) => void;
  setSourceHealth: (sources: SourceHealthRecord[]) => void;
  setLatestBrief: (brief: DailyBriefRecord | null) => void;
  setWatchlists: (watchlists: WatchlistRule[]) => void;
  setAlerts: (alerts: AlertLogRecord[]) => void;

  toggleDomain: (domain: EventDomain) => void;
  setAllDomains: (enabled: boolean) => void;
  setShowRadarOverlay: (show: boolean) => void;
  setRadarTileTemplate: (tpl: string | null) => void;
  setWindowHours: (hours: TimeWindowHours) => void;
  setMinSeverity: (sev: number) => void;
  setSearchQuery: (q: string) => void;

  requestSensitiveToggle: (enable: boolean) => void;
  confirmSensitiveAck: () => void;
  cancelSensitiveModal: () => void;

  setMapStyle: (style: MapStyleKey) => void;
  setTargetLocationState: (patch: Partial<Pick<SentryState, 'targetLocation' | 'targetLocationIntel' | 'locationIntelLoading' | 'showLocationCard'>>) => void;
}

export const useSentryStore = create<SentryState>((set) => ({
  authReady: false,
  sessionUser: null,
  authError: null,

  activeTab: typeof window !== 'undefined' && window.location.pathname === '/admin/health' ? 'admin' : 'overview',
  events: [],
  eventsLoading: false,
  selectedEventId: null,
  kpis: null,
  sourceHealth: [],
  latestBrief: null,
  watchlists: [],
  alerts: [],

  enabledDomains: {
    hazards: true,
    weather: true,
    movement: true,
    conflict: true,
    markets: true,
    health: true,
    cyber: true,
    infrastructure: true,
  },
  showRadarOverlay: false,
  windowHours: 24,
  minSeverity: 0,
  searchQuery: '',

  sensitiveLayerEnabled: false,
  sensitiveAcknowledged: false,
  showSensitiveModal: false,

  mapStyle: 'dark',
  radarTileTemplate: null,
  targetLocation: null,
  targetLocationIntel: null,
  locationIntelLoading: false,
  showLocationCard: false,

  setAuthState: (authReady, sessionUser, authError = null) => set({ authReady, sessionUser, authError }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setEvents: (events) =>
    set({
      events: [...events].sort((a, b) => b.severity - a.severity || b.updated_at.localeCompare(a.updated_at)),
    }),
  upsertLiveEvent: (ev) =>
    set((state) => {
      const idx = state.events.findIndex((e) => e.id === ev.id);
      const next = idx >= 0 ? state.events.map((e, i) => (i === idx ? ev : e)) : [ev, ...state.events];
      next.sort((a, b) => b.severity - a.severity || b.updated_at.localeCompare(a.updated_at));
      return { events: next.slice(0, 400) };
    }),
  setEventsLoading: (eventsLoading) => set({ eventsLoading }),
  setSelectedEventId: (selectedEventId) => set({ selectedEventId }),
  setKpis: (kpis) => set({ kpis }),
  setSourceHealth: (sourceHealth) => set({ sourceHealth }),
  setLatestBrief: (latestBrief) => set({ latestBrief }),
  setWatchlists: (watchlists) => set({ watchlists }),
  setAlerts: (alerts) => set({ alerts }),

  toggleDomain: (domain) =>
    set((state) => ({
      enabledDomains: { ...state.enabledDomains, [domain]: !state.enabledDomains[domain] },
    })),
  setAllDomains: (enabled) =>
    set({
      enabledDomains: {
        hazards: enabled,
        weather: enabled,
        movement: enabled,
        conflict: enabled,
        markets: enabled,
        health: enabled,
        cyber: enabled,
        infrastructure: enabled,
      },
    }),
  setShowRadarOverlay: (showRadarOverlay) => set({ showRadarOverlay }),
  setRadarTileTemplate: (radarTileTemplate) => set({ radarTileTemplate }),
  setWindowHours: (windowHours) => set({ windowHours }),
  setMinSeverity: (minSeverity) => set({ minSeverity }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),

  requestSensitiveToggle: (enable) =>
    set((state) => {
      if (!enable) return { sensitiveLayerEnabled: false };
      if (state.sensitiveAcknowledged) return { sensitiveLayerEnabled: true };
      return { showSensitiveModal: true };
    }),
  confirmSensitiveAck: () =>
    set({ sensitiveAcknowledged: true, sensitiveLayerEnabled: true, showSensitiveModal: false }),
  cancelSensitiveModal: () => set({ showSensitiveModal: false }),

  setMapStyle: (mapStyle) => set({ mapStyle }),
  setTargetLocationState: (patch) => set((state) => ({ ...state, ...patch })),
}));
