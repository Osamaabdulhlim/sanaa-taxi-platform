import type { GeoPoint } from '../types';
import { calculateDistanceKm } from './location';

export type RouteSource = 'osrm' | 'fallback';

export interface RouteResult {
  points: GeoPoint[];
  distanceKm: number;
  durationMin: number;
  source: RouteSource;
}

/**
 * ملاحظة معمارية للإنتاج:
 * يستخدم هذا الملف خادم OSRM العام لأغراض التطوير والمعاينة فقط.
 * قبل الإطلاق الإنتاجي، يجب استضافة خادم OSRM خاص أو ربط مزود توجيه تجاري
 * (مثل Google Maps أو Mapbox) خلف نفس هذه الدالة fetchRoute.
 */
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';
const OSRM_TIMEOUT_MS = 5000;
const FALLBACK_CITY_SPEED_KMH = 25;
const MAX_CACHE_ENTRIES = 50;

const routeCache = new Map<string, RouteResult>();

function createAbortError(): Error {
  const err = new Error('تم إلغاء طلب حساب المسار.');
  err.name = 'AbortError';
  return err;
}

function buildCacheKey(origin: GeoPoint, destination: GeoPoint): string {
  return `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
}

function setCachedRoute(key: string, route: RouteResult): void {
  if (routeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey) {
      routeCache.delete(oldestKey);
    }
  }
  routeCache.set(key, route);
}

function buildFallbackRoute(origin: GeoPoint, destination: GeoPoint): RouteResult {
  const distanceKm = calculateDistanceKm(origin, destination);
  const durationMin = Math.max(
    1,
    Math.round((distanceKm / FALLBACK_CITY_SPEED_KMH) * 60),
  );

  return {
    points: [origin, destination],
    distanceKm,
    durationMin,
    source: 'fallback',
  };
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance: number; // بالمتر
    duration: number; // بالثانية
    geometry?: {
      coordinates?: Array<[number, number]>; // ترتيب OSRM هو [lng, lat]
    };
  }>;
}

/**
 * جلب مسار القيادة بين نقطتين عبر OSRM مع مهلة قصيرة (5 ثوانٍ) و Fallback تلقائي خطي
 * وتخزين مؤقت بسيط (Cache) للطلبات الناجحة.
 *
 * تنبيه مهم:
 * - الإلغاء الخارجي عبر signal يرمي AbortError ولا يُرجع fallback حتى لا تطغى استجابة قديمة على مسار أحدث.
 * - الـ timeout الداخلي أو فشل الشبكة يُرجع fallback تلقائياً حتى لا تتعطل الخريطة.
 * - OSRM يعيد الإحداثيات بترتيب [lng, lat]، لذا يتم تحويلها هنا إلى { lat, lng }.
 */
export async function fetchRoute(
  origin: GeoPoint,
  destination: GeoPoint,
  signal?: AbortSignal,
): Promise<RouteResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const cacheKey = buildCacheKey(origin, destination);
  const cached = routeCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, OSRM_TIMEOUT_MS);

  const forwardAbort = () => {
    controller.abort();
  };

  if (signal) {
    signal.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const url = `${OSRM_BASE_URL}/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (signal?.aborted) {
      throw createAbortError();
    }

    if (!response.ok) {
      return buildFallbackRoute(origin, destination);
    }

    const data = (await response.json()) as OsrmRouteResponse;

    if (signal?.aborted) {
      throw createAbortError();
    }

    const primaryRoute = data.routes?.[0];
    const rawCoords = primaryRoute?.geometry?.coordinates;

    if (
      data.code !== 'Ok' ||
      !primaryRoute ||
      !Number.isFinite(primaryRoute.distance) ||
      !Number.isFinite(primaryRoute.duration) ||
      primaryRoute.distance < 0 ||
      primaryRoute.duration < 0 ||
      !Array.isArray(rawCoords) ||
      rawCoords.length < 2
    ) {
      return buildFallbackRoute(origin, destination);
    }

    // تحويل صريح من [lng, lat] (GeoJSON/OSRM) إلى { lat, lng } (Leaflet/App)
    const points: GeoPoint[] = rawCoords.map(([lng, lat]) => ({ lat, lng }));
    const distanceKm = Number((primaryRoute.distance / 1000).toFixed(2));
    const durationMin = Math.max(1, Math.round(primaryRoute.duration / 60));

    const result: RouteResult = {
      points,
      distanceKm,
      durationMin,
      source: 'osrm',
    };

    setCachedRoute(cacheKey, result);
    return result;
  } catch (err) {
    // الإلغاء الخارجي يجب أن يُرمى كما هو دون إرجاع fallback
    if (signal?.aborted && !timedOut) {
      throw createAbortError();
    }
    if (err instanceof Error && err.name === 'AbortError' && !timedOut) {
      throw err;
    }
    return buildFallbackRoute(origin, destination);
  } finally {
    window.clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', forwardAbort);
    }
  }
}

export function clearRouteCache(): void {
  routeCache.clear();
}
