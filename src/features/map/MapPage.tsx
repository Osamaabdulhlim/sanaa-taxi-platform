import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { SanaaMap } from '../../components';
import {
  DEFAULT_TILE_PROVIDER,
  getAvailableTileProviders,
  type TileDiagnostics,
  type TileProviderId,
} from '../../components/map/SanaaMap';
import {
  fetchRoute,
  getCurrentBrowserLocation,
  getDataMode,
  interpolateRoutePoints,
  SANAA_CENTER,
  type LocationSource,
  type RouteResult,
} from '../../services';
import { useDriverStore } from '../../store';
import type { GeoPoint } from '../../types';
import { ActiveTripView } from '../active-trip/ActiveTripView';

const EARTH_RADIUS_KM = 6371;
const SIM_TICK_MS = 400;
const SIM_TARGET_POINTS = 42;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * حساب المسافة الدقيقة (بدون تقريب مبكر) لتجميع الخطوات الصغيرة أثناء المحاكاة.
 */
function haversineExactKm(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * بناء مسار محاكاة متوازن الطول سواء أعاد OSRM مئات النقاط أو نقطتين فقط (Fallback).
 */
function buildSimulationPath(points: GeoPoint[]): GeoPoint[] {
  if (points.length < 2) return [...points];

  if (points.length <= 24) {
    const stepsPerSegment = Math.max(
      2,
      Math.ceil(SIM_TARGET_POINTS / (points.length - 1)),
    );
    return interpolateRoutePoints(points, stepsPerSegment);
  }

  // تقليص عدد النقاط مع الحفاظ على البداية والنهاية لانسيابية الحركة
  const stride = Math.max(1, Math.floor((points.length - 1) / SIM_TARGET_POINTS));
  const sampled: GeoPoint[] = [points[0]];
  for (let i = stride; i < points.length - 1; i += stride) {
    sampled.push(points[i]);
  }
  sampled.push(points[points.length - 1]);
  return sampled;
}

export function MapPage() {
  const driverProfile = useDriverStore((s) => s.driverProfile);
  const activeTrip = useDriverStore((s) => s.activeTrip);
  const pricingRule = useDriverStore((s) => s.pricingRule);
  const isUpdatingTrip = useDriverStore((s) => s.isUpdatingTrip);
  const passengerBoardedConfirmed = useDriverStore(
    (s) => s.passengerBoardedConfirmed,
  );
  const tripNotice = useDriverStore((s) => s.tripNotice);
  const clearTripNotice = useDriverStore((s) => s.clearTripNotice);
  const error = useDriverStore((s) => s.error);
  const clearError = useDriverStore((s) => s.clearError);
  const markArrivedAtPickup = useDriverStore((s) => s.markArrivedAtPickup);
  const startTrip = useDriverStore((s) => s.startTrip);
  const cancelActiveTrip = useDriverStore((s) => s.cancelActiveTrip);
  const completeActiveTrip = useDriverStore((s) => s.completeActiveTrip);

  const isMockMode = getDataMode() === 'mock';
  const initialPoint = driverProfile?.currentLocation ?? SANAA_CENTER;

  const [driverLocation, setDriverLocation] = useState<GeoPoint>(initialPoint);
  // نقطة البداية المثبتة لطلب OSRM حتى لا تُعاد استعلامات التوجيه مع كل خطوة محاكاة
  const [routeOrigin, setRouteOrigin] = useState<GeoPoint>(initialPoint);
  const [locationSource, setLocationSource] = useState<LocationSource>('mock');
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [hasTileError, setHasTileError] = useState(false);
  const [mapReloadKey, setMapReloadKey] = useState(0);
  const [manualProvider, setManualProvider] = useState<TileProviderId | null>(
    null,
  );
  const [manualSwitchKey, setManualSwitchKey] = useState(0);
  const showMapDebug = isMockMode && import.meta.env.VITE_MAP_DEBUG === 'true';
  const availableProviders = useMemo(() => getAvailableTileProviders(), []);
  const [tileDiagnostics, setTileDiagnostics] = useState<TileDiagnostics>({
    provider: DEFAULT_TILE_PROVIDER,
    loading: 0,
    loaded: 0,
    failed: 0,
    bothFailed: false,
    switchReason: null,
  });

  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [isRouting, setIsRouting] = useState(false);

  // حالات محاكاة حركة السائق في وضع التجربة
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulatedSpeedKmh, setSimulatedSpeedKmh] = useState(0);
  const [remainingDistanceKm, setRemainingDistanceKm] = useState<number | null>(
    null,
  );
  const [traveledDistanceKm, setTraveledDistanceKm] = useState(0);

  const driverLocationRef = useRef<GeoPoint>(driverLocation);
  const simPathRef = useRef<GeoPoint[]>([]);
  const simCumulativeKmRef = useRef<number[]>([]);
  const simIndexRef = useRef<number>(0);

  useEffect(() => {
    driverLocationRef.current = driverLocation;
  }, [driverLocation]);

  // مزامنة موقع السائق الأولي من الملف الشخصي فقط عند عدم وجود رحلة نشطة ومحاكاة
  useEffect(() => {
    if (
      !activeTrip &&
      !isSimulating &&
      driverProfile?.currentLocation &&
      locationSource === 'mock'
    ) {
      setDriverLocation(driverProfile.currentLocation);
      setRouteOrigin(driverProfile.currentLocation);
    }
  }, [activeTrip, driverProfile?.currentLocation, isSimulating, locationSource]);

  const handleRefreshLocation = useCallback(async () => {
    setIsLocating(true);
    setLocationNotice(null);
    setIsSimulating(false);
    setSimulatedSpeedKmh(0);

    const result = await getCurrentBrowserLocation({ timeoutMs: 6000 });
    setDriverLocation(result.point);
    setRouteOrigin(result.point);
    setLocationSource(result.source);
    if (result.errorMessage) {
      setLocationNotice(result.errorMessage);
    }
    setIsLocating(false);
  }, []);

  // تحديد وجهة المسار النشط حسب حالة الرحلة
  const tripRouteTarget = useMemo(() => {
    if (!activeTrip) return null;

    if (
      activeTrip.status === 'EN_ROUTE_TO_PICKUP' ||
      activeTrip.status === 'ARRIVED_AT_PICKUP'
    ) {
      return {
        point: activeTrip.pickup.point,
        kind: 'pickup' as const,
      };
    }

    if (activeTrip.status === 'IN_PROGRESS') {
      return {
        point: activeTrip.dropoff.point,
        kind: 'dropoff' as const,
      };
    }

    return null;
  }, [activeTrip]);

  // إعادة ضبط المحاكاة ونقطة بداية التوجيه عند تغيّر الرحلة أو مرحلتها
  useEffect(() => {
    setIsSimulating(false);
    setSimulatedSpeedKmh(0);
    simIndexRef.current = 0;

    if (!activeTrip) {
      setRouteResult(null);
      setIsRouting(false);
      setRemainingDistanceKm(null);
      setTraveledDistanceKm(0);
      simPathRef.current = [];
      simCumulativeKmRef.current = [];
      return;
    }

    if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') {
      setRouteOrigin(driverLocationRef.current);
      setTraveledDistanceKm(0);
      setRemainingDistanceKm(activeTrip.pickupDistanceKm);
    } else if (activeTrip.status === 'ARRIVED_AT_PICKUP') {
      setRemainingDistanceKm(0);
      setTraveledDistanceKm(0);
      if (isMockMode && locationSource === 'mock') {
        setDriverLocation(activeTrip.pickup.point);
      }
    } else if (activeTrip.status === 'IN_PROGRESS') {
      const startPoint =
        isMockMode && locationSource === 'mock'
          ? activeTrip.pickup.point
          : driverLocationRef.current;
      if (isMockMode && locationSource === 'mock') {
        setDriverLocation(startPoint);
      }
      setRouteOrigin(startPoint);
      setRemainingDistanceKm(null);
      setTraveledDistanceKm(0);
    }
  }, [activeTrip?.id, activeTrip?.status, isMockMode, locationSource]);

  // جلب المسار عبر OSRM (مع Fallback خطي تلقائي) عند وجود رحلة نشطة
  useEffect(() => {
    if (!tripRouteTarget) {
      return undefined;
    }

    const controller = new AbortController();
    setIsRouting(true);

    void fetchRoute(routeOrigin, tripRouteTarget.point, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setRouteResult(result);
          setIsRouting(false);
          if (tripRouteTarget.kind === 'pickup') {
            setRemainingDistanceKm(result.distanceKm);
          }
        }
      })
      .catch((err: unknown) => {
        // تجاهل الإلغاء الخارجي حتى لا تطغى استجابة قديمة على مسار أحدث
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        setIsRouting(false);
      });

    return () => {
      controller.abort();
    };
  }, [
    activeTrip?.id,
    tripRouteTarget?.kind,
    tripRouteTarget?.point.lat,
    tripRouteTarget?.point.lng,
    routeOrigin.lat,
    routeOrigin.lng,
  ]);

  // تجهيز مصفوفة نقاط المحاكاة والمسافة التراكمية عند تغيّر المسار
  useEffect(() => {
    if (!routeResult || routeResult.points.length < 2) {
      simPathRef.current = [];
      simCumulativeKmRef.current = [];
      simIndexRef.current = 0;
      return;
    }

    const path = buildSimulationPath(routeResult.points);
    const cumulative: number[] = [0];
    for (let i = 1; i < path.length; i += 1) {
      cumulative.push(cumulative[i - 1] + haversineExactKm(path[i - 1], path[i]));
    }

    simPathRef.current = path;
    simCumulativeKmRef.current = cumulative;
    simIndexRef.current = 0;
  }, [routeResult]);

  // حلقة تحريك المركبة أثناء المحاكاة في وضع التجربة
  useEffect(() => {
    if (!isSimulating || !activeTrip || !routeResult) {
      return undefined;
    }

    const path = simPathRef.current;
    const cumulative = simCumulativeKmRef.current;
    if (path.length < 2 || cumulative.length !== path.length) {
      setIsSimulating(false);
      return undefined;
    }

    const totalExactKm = cumulative[cumulative.length - 1];
    const targetDisplayKm = routeResult.distanceKm > 0 ? routeResult.distanceKm : totalExactKm;
    const avgRouteKmh =
      routeResult.durationMin > 0
        ? (targetDisplayKm / routeResult.durationMin) * 60
        : 32;
    const realisticBaseKmh = Math.min(46, Math.max(24, Math.round(avgRouteKmh)));

    const timer = window.setInterval(() => {
      const nextIndex = simIndexRef.current + 1;

      if (nextIndex >= path.length) {
        window.clearInterval(timer);
        setIsSimulating(false);
        setSimulatedSpeedKmh(0);
        if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') {
          setRemainingDistanceKm(0);
        } else if (activeTrip.status === 'IN_PROGRESS') {
          setTraveledDistanceKm(Number(targetDisplayKm.toFixed(2)));
        }
        return;
      }

      simIndexRef.current = nextIndex;
      const point = path[nextIndex];
      const progress = totalExactKm > 0 ? cumulative[nextIndex] / totalExactKm : 1;

      setDriverLocation(point);
      setSimulatedSpeedKmh(
        Math.min(50, Math.max(20, realisticBaseKmh + ((nextIndex % 5) - 2) * 2)),
      );

      if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') {
        const remaining = Math.max(0, targetDisplayKm * (1 - progress));
        setRemainingDistanceKm(Number(remaining.toFixed(2)));
      } else if (activeTrip.status === 'IN_PROGRESS') {
        const traveled = Math.min(targetDisplayKm, targetDisplayKm * progress);
        setTraveledDistanceKm(Number(traveled.toFixed(2)));
      }
    }, SIM_TICK_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [activeTrip, isSimulating, routeResult]);

  const handleToggleSimulation = useCallback(() => {
    if (!routeResult || routeResult.points.length < 2) return;

    setIsSimulating((prev) => {
      if (prev) {
        setSimulatedSpeedKmh(0);
        return false;
      }
      // إن كانت المحاكاة وصلت لنهايتها سابقاً، أعدها للبداية عند إعادة التشغيل
      if (simIndexRef.current >= simPathRef.current.length - 1) {
        simIndexRef.current = 0;
        if (simPathRef.current.length > 0) {
          setDriverLocation(simPathRef.current[0]);
        }
        if (activeTrip?.status === 'EN_ROUTE_TO_PICKUP') {
          setRemainingDistanceKm(routeResult.distanceKm);
        } else if (activeTrip?.status === 'IN_PROGRESS') {
          setTraveledDistanceKm(0);
        }
      }
      return true;
    });
  }, [activeTrip?.status, routeResult]);

  const handleSkipToTarget = useCallback(() => {
    if (!activeTrip || !tripRouteTarget) return;

    setIsSimulating(false);
    setSimulatedSpeedKmh(0);
    setDriverLocation(tripRouteTarget.point);

    if (simPathRef.current.length > 0) {
      simIndexRef.current = simPathRef.current.length - 1;
    }

    if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') {
      setRemainingDistanceKm(0);
    } else if (activeTrip.status === 'IN_PROGRESS') {
      // في وضع التجربة (mock) فقط نسمح باعتماد طول المسار المرجعي عند التخطي للوصول؛
      // أما في وضع supabase الإنتاجي فتُرسَل المسافة الفعلية المقاسة لتُراجَع عبر السيرفر.
      if (isMockMode) {
        setTraveledDistanceKm(routeResult?.distanceKm ?? activeTrip.tripDistanceKm);
      }
    }
  }, [activeTrip, isMockMode, routeResult?.distanceKm, tripRouteTarget]);

  const handleReloadMap = useCallback(() => {
    setHasTileError(false);
    setManualProvider(null);
    setMapReloadKey((prev) => prev + 1);
  }, []);

  const nextDebugProvider = useMemo<TileProviderId>(() => {
    const idx = availableProviders.indexOf(tileDiagnostics.provider);
    if (idx === -1) return availableProviders[0] ?? DEFAULT_TILE_PROVIDER;
    return availableProviders[(idx + 1) % availableProviders.length];
  }, [availableProviders, tileDiagnostics.provider]);

  const handleToggleTileProvider = useCallback(() => {
    setHasTileError(false);
    setManualProvider(nextDebugProvider);
    setManualSwitchKey((prev) => prev + 1);
  }, [nextDebugProvider]);

  const isOnline =
    driverProfile?.status === 'ONLINE_IDLE' ||
    driverProfile?.status === 'BUSY' ||
    Boolean(activeTrip);

  const locationSourceLabel =
    locationSource === 'gps' ? 'GPS فعلي' : 'موقع تجريبي في صنعاء';

  const routeFitKey =
    activeTrip && tripRouteTarget
      ? `${activeTrip.id}-${tripRouteTarget.kind}-${routeResult?.source ?? 'pending'}`
      : `idle-${locationSource}`;

  const combinedLocationNotice = hasTileError
    ? 'تعذّر تحميل مربعات الخريطة؛ تحقق من الاتصال أو إعدادات مزوّد الخرائط.'
    : locationNotice;

  return (
    <div className="relative h-[calc(100dvh-7rem)] w-full overflow-hidden">
      <SanaaMap
        driverLocation={driverLocation}
        pickupLocation={
          activeTrip &&
          (activeTrip.status === 'EN_ROUTE_TO_PICKUP' ||
            activeTrip.status === 'ARRIVED_AT_PICKUP')
            ? activeTrip.pickup.point
            : null
        }
        dropoffLocation={
          activeTrip && activeTrip.status === 'IN_PROGRESS'
            ? activeTrip.dropoff.point
            : null
        }
        routePoints={routeResult?.points ?? []}
        routeFitKey={routeFitKey}
        reloadKey={mapReloadKey}
        forcedProvider={manualProvider}
        manualSwitchKey={manualSwitchKey}
        fitPaddingTop={activeTrip ? 110 : 90}
        fitPaddingBottom={activeTrip ? 250 : 50}
        controlsPositionClass={
          activeTrip
            ? 'left-3 top-[34%] -translate-y-1/2'
            : 'left-3 top-1/2 -translate-y-1/2'
        }
        onTileLoadErrorChange={setHasTileError}
        onTileDiagnosticsChange={setTileDiagnostics}
      />

      {activeTrip ? (
        <ActiveTripView
          trip={activeTrip}
          pricingRule={pricingRule}
          routeDistanceKm={routeResult?.distanceKm ?? null}
          routeDurationMin={routeResult?.durationMin ?? null}
          routeSource={routeResult?.source ?? null}
          isRouting={isRouting}
          isMockMode={isMockMode}
          isUpdatingTrip={isUpdatingTrip}
          isSimulating={isSimulating}
          simulatedSpeedKmh={simulatedSpeedKmh}
          remainingDistanceKm={remainingDistanceKm}
          traveledDistanceKm={traveledDistanceKm}
          hasSimulationControls={Boolean(routeResult && routeResult.points.length >= 2)}
          locationNotice={combinedLocationNotice}
          hasTileError={hasTileError}
          onReloadMap={handleReloadMap}
          passengerBoardedConfirmed={passengerBoardedConfirmed}
          error={error}
          onClearError={clearError}
          onToggleSimulation={handleToggleSimulation}
          onSkipToTarget={handleSkipToTarget}
          onMarkArrived={markArrivedAtPickup}
          onStartTrip={startTrip}
          onCancelTrip={cancelActiveTrip}
          onCompleteTrip={completeActiveTrip}
        />
      ) : (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[460] space-y-2">
          <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isOnline ? 'bg-action-green' : 'bg-slate-400'
                  }`}
                />
                <p className="truncate text-sm font-bold text-navy-dark">
                  {isOnline ? 'متصل على الخريطة' : 'غير متصل'}
                </p>
              </div>
              <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                {locationSourceLabel}
              </p>
            </div>

            <button
              type="button"
              disabled={isLocating}
              onClick={() => void handleRefreshLocation()}
              aria-label="تحديث الموقع عبر GPS"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-navy-dark px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800 active:scale-95 disabled:opacity-60"
            >
              {isLocating ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>تحديث الموقع</span>
            </button>
          </div>

          {showMapDebug && (
            <div className="pointer-events-auto rounded-xl border border-slate-300/90 bg-white/95 px-3 py-2 text-[11px] text-navy-dark shadow-xs backdrop-blur-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-bold">
                    المزوّد النشط:{' '}
                    <span className="inline-block rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-navy-dark">
                      {tileDiagnostics.provider.toUpperCase()}
                    </span>
                  </p>
                  <p className="tabular-nums font-medium text-slate-600">
                    (جاري التحميل: {tileDiagnostics.loading} | نجح:{' '}
                    <span className="font-bold text-action-green">
                      {tileDiagnostics.loaded}
                    </span>{' '}
                    | فشل:{' '}
                    <span className="font-bold text-danger-red">
                      {tileDiagnostics.failed}
                    </span>
                    )
                  </p>
                </div>

                {availableProviders.length > 1 && (
                  <button
                    type="button"
                    onClick={handleToggleTileProvider}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-taxi-yellow px-2.5 py-1.5 text-[11px] font-bold text-navy-dark transition-colors hover:bg-yellow-400 active:scale-95"
                  >
                    تبديل إلى {nextDebugProvider.toUpperCase()}
                  </button>
                )}
              </div>
              {tileDiagnostics.switchReason && (
                <p className="mt-1 border-t border-slate-100 pt-1 text-[10px] font-medium text-amber-800">
                  {tileDiagnostics.switchReason}
                </p>
              )}
            </div>
          )}

          {tripNotice && (
            <div
              role="status"
              className="pointer-events-auto flex items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2.5 text-xs font-bold text-amber-900 shadow-sm backdrop-blur-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span className="leading-relaxed">{tripNotice}</span>
              </div>
              <button
                type="button"
                onClick={clearTripNotice}
                aria-label="إغلاق التنبيه"
                className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
              >
                حسناً
              </button>
            </div>
          )}

          {combinedLocationNotice && (
            <div
              role="status"
              className="pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-[11px] font-medium text-amber-900 shadow-xs backdrop-blur-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span className="leading-relaxed">{combinedLocationNotice}</span>
              </div>
              {hasTileError && (
                <button
                  type="button"
                  onClick={handleReloadMap}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-navy-dark px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800 active:scale-95"
                >
                  إعادة تحميل الخريطة
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
