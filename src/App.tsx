import React, { useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import { apiFetch, subscribeEventStream } from './utils/apiClient';
import { useSentryStore } from './store/useSentryStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { TopCommandBar } from './components/v2/TopCommandBar';
import { LeftLayerRail } from './components/v2/LeftLayerRail';
import { MapEngineV2 } from './components/v2/MapEngineV2';
import { RightEventFeed } from './components/v2/RightEventFeed';
import { EventDrawer } from './components/v2/EventDrawer';
import { BottomTicker } from './components/v2/BottomTicker';
import { SensitiveConfirmModal } from './components/v2/SensitiveConfirmModal';
import { MarketsTab } from './components/tabs/MarketsTab';
import { ConflictTab } from './components/tabs/ConflictTab';
import { HealthTab } from './components/tabs/HealthTab';
import { CyberTab } from './components/tabs/CyberTab';
import { LookupTab } from './components/tabs/LookupTab';
import { AdminTab } from './components/tabs/AdminTab';
import { LocationIntelCard } from './components/LocationIntelCard';
import type { EventDomain, UnifiedEvent } from './types/v2';
import type { TargetLocation, EarthquakeEvent, NasaDisasterEvent, ConflictZone } from './types';

function DashboardWorkspace() {
  const {
    sessionUser,
    activeTab,
    events,
    eventsLoading,
    selectedEventId,
    enabledDomains,
    showRadarOverlay,
    windowHours,
    minSeverity,
    searchQuery,
    sensitiveLayerEnabled,
    mapStyle,
    radarTileTemplate,
    targetLocation,
    targetLocationIntel,
    locationIntelLoading,
    showLocationCard,
    setEvents,
    upsertLiveEvent,
    setEventsLoading,
    setSelectedEventId,
    setKpis,
    setSourceHealth,
    setLatestBrief,
    setWatchlists,
    setAlerts,
    setRadarTileTemplate,
    setMapStyle,
    setTargetLocationState,
  } = useSentryStore();

  const activeDomainsList = useMemo(
    () => (Object.keys(enabledDomains) as EventDomain[]).filter((d) => enabledDomains[d]),
    [enabledDomains]
  );

  // Initial load & filter-triggered fetch
  const loadEventsAndTelemetry = useCallback(async () => {
    if (!sessionUser) return;
    setEventsLoading(true);
    try {
      const qs = new URLSearchParams({
        windowHours: String(windowHours),
        minSeverity: String(minSeverity),
        includeSensitive: String(sensitiveLayerEnabled),
        limit: '300',
      });
      if (activeDomainsList.length > 0 && activeDomainsList.length < 8) {
        qs.set('domains', activeDomainsList.join(','));
      }
      if (searchQuery.trim()) {
        qs.set('q', searchQuery.trim());
      }

      const [evRes, kpiRes, briefRes, radarRes, wlRes, alertRes, healthRes] = await Promise.allSettled([
        apiFetch<{ events: UnifiedEvent[] }>(`/api/events?${qs.toString()}`),
        apiFetch<any>('/api/kpis'),
        apiFetch<{ brief: any }>('/api/briefs/latest'),
        apiFetch<{ tileTemplate: string | null }>('/api/radar/latest'),
        apiFetch<{ watchlists: any[] }>('/api/watchlists'),
        apiFetch<{ alerts: any[] }>('/api/alerts'),
        apiFetch<{ sources: any[] }>('/api/admin/health'),
      ]);

      if (evRes.status === 'fulfilled') setEvents(evRes.value.events || []);
      if (kpiRes.status === 'fulfilled') setKpis(kpiRes.value);
      if (briefRes.status === 'fulfilled') setLatestBrief(briefRes.value.brief || null);
      if (radarRes.status === 'fulfilled') setRadarTileTemplate(radarRes.value.tileTemplate || null);
      if (wlRes.status === 'fulfilled') setWatchlists(wlRes.value.watchlists || []);
      if (alertRes.status === 'fulfilled') setAlerts(alertRes.value.alerts || []);
      if (healthRes.status === 'fulfilled') setSourceHealth(healthRes.value.sources || []);
    } finally {
      setEventsLoading(false);
    }
  }, [
    sessionUser,
    windowHours,
    minSeverity,
    sensitiveLayerEnabled,
    activeDomainsList,
    searchQuery,
    setEvents,
    setEventsLoading,
    setKpis,
    setLatestBrief,
    setRadarTileTemplate,
    setWatchlists,
    setAlerts,
    setSourceHealth,
  ]);

  useEffect(() => {
    loadEventsAndTelemetry();
  }, [loadEventsAndTelemetry]);

  // Live SSE Stream Subscription
  useEffect(() => {
    if (!sessionUser) return;
    const unsubscribe = subscribeEventStream({
      domains: activeDomainsList,
      minSeverity,
      includeSensitive: sensitiveLayerEnabled,
      onIntel: ({ event }) => {
        upsertLiveEvent(event);
      },
      onHealth: () => {
        apiFetch<{ sources: any[] }>('/api/admin/health')
          .then((res) => setSourceHealth(res.sources || []))
          .catch(() => {});
      },
    });
    return unsubscribe;
  }, [sessionUser, activeDomainsList, minSeverity, sensitiveLayerEnabled, upsertLiveEvent, setSourceHealth]);

  // Visible events filtered client-side for immediate layer toggle responsiveness
  const visibleEvents = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return events.filter((e) => {
      if (!enabledDomains[e.domain]) return false;
      if (!sensitiveLayerEnabled && e.sensitivity === 'sensitive') return false;
      if (e.severity < minSeverity) return false;
      if (qLower && !`${e.title} ${e.summary} ${e.source}`.toLowerCase().includes(qLower)) return false;
      return true;
    });
  }, [events, enabledDomains, sensitiveLayerEnabled, minSeverity, searchQuery]);

  const handleFlyTo = useCallback((coords: [number, number], zoom = 8) => {
    window.dispatchEvent(new CustomEvent('milz-sentry-flyto', { detail: { coords, zoom } }));
  }, []);

  const handleSelectEvent = useCallback(
    (ev: UnifiedEvent) => {
      setSelectedEventId(ev.id);
      if (ev.lat !== null && ev.lng !== null) {
        handleFlyTo([ev.lng, ev.lat], 6);
      }
    },
    [setSelectedEventId, handleFlyTo]
  );

  // Preserved Search Pin Drop + Location Recon Card
  const handleSearchSelectLocation = async (
    coords: [number, number],
    name: string,
    country?: string,
    type?: string
  ) => {
    const newTarget: TargetLocation = { coords, name, country, type };
    setTargetLocationState({
      targetLocation: newTarget,
      showLocationCard: true,
      locationIntelLoading: true,
    });

    const lowerType = (type || '').toLowerCase();
    let zoom = 11;
    if (lowerType.includes('address') || lowerType.includes('street') || lowerType.includes('house')) zoom = 16;
    else if (lowerType.includes('coordinates')) zoom = 14;
    else if (lowerType.includes('country')) zoom = 5;
    handleFlyTo(coords, zoom);

    try {
      const intel = await apiFetch<any>(
        `/api/location-intel?lat=${coords[1]}&lon=${coords[0]}&name=${encodeURIComponent(name)}&country=${encodeURIComponent(
          country || ''
        )}`
      );
      setTargetLocationState({ targetLocationIntel: intel, locationIntelLoading: false });
    } catch {
      setTargetLocationState({ locationIntelLoading: false });
    }
  };

  // Map unified events to LocationIntelCard prop format
  const mappedQuakes: EarthquakeEvent[] = useMemo(
    () =>
      events
        .filter((e) => e.domain === 'hazards' && e.type === 'earthquake' && e.lat !== null && e.lng !== null)
        .map((e) => ({
          id: e.id,
          mag: Number(e.raw?.mag ?? 4.0),
          place: String(e.raw?.place || e.title),
          time: new Date(e.updated_at).getTime(),
          url: e.url,
          status: 'reviewed',
          tsunami: Number(e.raw?.tsunami || 0),
          sig: e.severity * 10,
          title: e.title,
          coordinates: [e.lng!, e.lat!, Number(e.raw?.depthKm || 10)],
        })),
    [events]
  );

  const mappedDisasters: NasaDisasterEvent[] = useMemo(
    () =>
      events
        .filter((e) => e.domain === 'hazards' && e.type !== 'earthquake' && e.lat !== null && e.lng !== null)
        .map((e) => ({
          id: e.id,
          title: e.title,
          description: e.summary,
          category:
            e.type === 'wildfire'
              ? 'wildfires'
              : e.type === 'storm' || e.type === 'cyclone'
                ? 'severeStorms'
                : e.type === 'volcano'
                  ? 'volcanoes'
                  : e.type === 'flood'
                    ? 'floods'
                    : 'other',
          categoryTitle: e.type,
          date: e.updated_at,
          coordinates: [e.lng!, e.lat!],
        })),
    [events]
  );

  const mappedConflicts: ConflictZone[] = useMemo(
    () =>
      events
        .filter((e) => e.domain === 'conflict' && e.lat !== null && e.lng !== null)
        .map((e) => ({
          id: e.id,
          title: e.title,
          severity: e.severity >= 75 ? 'CRITICAL' : e.severity >= 55 ? 'HIGH' : 'ELEVATED',
          type: e.type,
          coordinates: [e.lng!, e.lat!],
          details: e.summary,
        })),
    [events]
  );

  return (
    <div className="w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
      <TopCommandBar onSelectSearchLocation={handleSearchSelectLocation} />

      <main className="flex-1 min-h-0 flex overflow-hidden relative">
        {activeTab === 'overview' && (
          <>
            <LeftLayerRail />
            <div className="flex-1 min-w-0 h-full relative">
              <MapEngineV2
                events={visibleEvents}
                currentStyle={mapStyle}
                radarTileTemplate={radarTileTemplate}
                showRadarOverlay={showRadarOverlay}
                targetLocation={targetLocation}
                onSelectEvent={handleSelectEvent}
                onSelectTargetPin={(t) => setTargetLocationState({ targetLocation: t, showLocationCard: true })}
                onStyleChange={setMapStyle}
              />

              {showLocationCard && targetLocation && (
                <LocationIntelCard
                  location={targetLocation}
                  intel={targetLocationIntel}
                  isLoading={locationIntelLoading}
                  onClose={() => setTargetLocationState({ showLocationCard: false })}
                  onFlyTo={handleFlyTo}
                  onClearPin={() =>
                    setTargetLocationState({ targetLocation: null, targetLocationIntel: null, showLocationCard: false })
                  }
                  earthquakes={mappedQuakes}
                  nasaEvents={mappedDisasters}
                  conflictZones={mappedConflicts}
                />
              )}
            </div>
            <RightEventFeed events={visibleEvents} loading={eventsLoading} onSelectEvent={handleSelectEvent} />
          </>
        )}

        {activeTab === 'markets' && <MarketsTab />}
        {activeTab === 'conflict' && <ConflictTab onSelectEvent={handleSelectEvent} />}
        {activeTab === 'health' && <HealthTab onSelectEvent={handleSelectEvent} />}
        {activeTab === 'cyber' && <CyberTab onSelectEvent={handleSelectEvent} />}
        {activeTab === 'lookup' && <LookupTab />}
        {activeTab === 'admin' && <AdminTab />}
      </main>

      <BottomTicker events={visibleEvents} onSelectEvent={handleSelectEvent} />

      <EventDrawer
        eventId={selectedEventId}
        onClose={() => setSelectedEventId(null)}
        onFlyTo={handleFlyTo}
        onSelectRelated={handleSelectEvent}
      />

      <SensitiveConfirmModal />
    </div>
  );
}

export default function App() {
  const { setAuthState } = useSentryStore();

  useEffect(() => {
    testConnection();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthState(true, null, null);
        return;
      }

      try {
        // Verify invite-only access against Express backend + sync Firestore user doc
        const authRes = await apiFetch<{ user: { uid: string; email: string; role: 'admin' | 'analyst' } }>(
          '/api/auth/me'
        );

        const userRef = doc(db, 'users', fbUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: fbUser.uid,
              email: authRes.user.email,
              displayName: fbUser.displayName || authRes.user.email.split('@')[0],
              role: authRes.user.role,
              sensitiveConfirmed: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.WRITE, `users/${fbUser.uid}`);
        }

        setAuthState(true, {
          uid: fbUser.uid,
          email: authRes.user.email,
          displayName: fbUser.displayName,
          role: authRes.user.role,
        });
      } catch (err: any) {
        setAuthState(
          true,
          null,
          err?.message || 'This account is not on the invite list. Ask your team admin to invite your email.'
        );
      }
    });

    return () => unsub();
  }, [setAuthState]);

  return (
    <ErrorBoundary>
      <AuthGate>
        <DashboardWorkspace />
      </AuthGate>
    </ErrorBoundary>
  );
}
