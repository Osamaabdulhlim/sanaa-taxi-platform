import type { GeoPoint } from '../types';

/** إحداثيات مركز صنعاء الافتراضية (بالقرب من جامعة صنعاء / وسط المدينة) */
export const SANAA_CENTER: GeoPoint = {
  lat: 15.3694,
  lng: 44.191,
};

export type LocationSource = 'gps' | 'mock';

export interface LocationReadResult {
  point: GeoPoint;
  source: LocationSource;
  accuracyMeters: number | null;
  errorMessage?: string;
}

export interface BrowserLocationOptions {
  enableHighAccuracy?: boolean;
  timeoutMs?: number;
  maximumAgeMs?: number;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * حساب المسافة التقريبية بالكيلومتر بين نقطتين جغرافيتين باستخدام صيغة Haversine.
 */
export function calculateDistanceKm(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);

  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = EARTH_RADIUS_KM * c;

  return Number(distance.toFixed(2));
}

/**
 * حساب زاوية الاتجاه (Bearing) بالدرجات من نقطة إلى أخرى لتوجيه أيقونة التاكسي.
 */
export function calculateBearingDeg(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function mapGeolocationError(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'تم رفض صلاحية الوصول إلى الموقع الجغرافي (GPS). سيتم استخدام موقع صنعاء الافتراضي.';
    case err.POSITION_UNAVAILABLE:
      return 'إشارة الموقع الجغرافي (GPS) غير متاحة حالياً.';
    case err.TIMEOUT:
      return 'انتهت مهلة تحديد الموقع الجغرافي.';
    default:
      return 'تعذّر قراءة الموقع الجغرافي حالياً.';
  }
}

/**
 * قراءة الموقع الحالي عبر Browser Geolocation API مع معالجة رفض الصلاحية أو عدم التوفر بسلاسة.
 */
export function getCurrentBrowserLocation(
  options: BrowserLocationOptions = {},
): Promise<LocationReadResult> {
  const {
    enableHighAccuracy = true,
    timeoutMs = 7000,
    maximumAgeMs = 15_000,
  } = options;

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve({
      point: SANAA_CENTER,
      source: 'mock',
      accuracyMeters: null,
      errorMessage: 'المتصفح لا يدعم تحديد الموقع الجغرافي (GPS). تم استخدام موقع صنعاء الافتراضي.',
    });
  }

  return new Promise<LocationReadResult>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          point: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          source: 'gps',
          accuracyMeters: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null,
        });
      },
      (error) => {
        resolve({
          point: SANAA_CENTER,
          source: 'mock',
          accuracyMeters: null,
          errorMessage: mapGeolocationError(error),
        });
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: maximumAgeMs,
      },
    );
  });
}

/**
 * متابعة تغيّر الموقع الجغرافي عبر Browser Geolocation API.
 * ترجع دالة تنظيف لإيقاف المتابعة عند تفكيك المكون.
 */
export function watchBrowserLocation(
  onLocation: (result: LocationReadResult) => void,
  onError?: (message: string) => void,
  options: BrowserLocationOptions = {},
): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    onError?.('المتصفح لا يدعم متابعة الموقع الجغرافي (GPS).');
    return () => {};
  }

  const {
    enableHighAccuracy = true,
    timeoutMs = 10_000,
    maximumAgeMs = 5_000,
  } = options;

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      onLocation({
        point: {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        },
        source: 'gps',
        accuracyMeters: Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : null,
      });
    },
    (error) => {
      onError?.(mapGeolocationError(error));
    },
    {
      enableHighAccuracy,
      timeout: timeoutMs,
      maximumAge: maximumAgeMs,
    },
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

/**
 * توليد نقاط وسيطة على مسار لمحاكاة حركة المركبة بسلاسة في وضع التجربة (Mock) وفي المهمة 6.
 */
export function interpolateRoutePoints(
  points: GeoPoint[],
  stepsPerSegment = 6,
): GeoPoint[] {
  if (points.length <= 1 || stepsPerSegment <= 1) {
    return [...points];
  }

  const interpolated: GeoPoint[] = [];

  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i];
    const end = points[i + 1];

    for (let step = 0; step < stepsPerSegment; step += 1) {
      const t = step / stepsPerSegment;
      interpolated.push({
        lat: start.lat + (end.lat - start.lat) * t,
        lng: start.lng + (end.lng - start.lng) * t,
      });
    }
  }

  interpolated.push(points[points.length - 1]);
  return interpolated;
}

/**
 * حساب السرعة التقريبية بالكيلومتر/ساعة (km/h) بين نقطتين خلال فترة زمنية بالثواني.
 */
export function estimateSpeedKmh(
  from: GeoPoint,
  to: GeoPoint,
  elapsedSec: number,
): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) {
    return 0;
  }
  const distanceKm = calculateDistanceKm(from, to);
  const hours = elapsedSec / 3600;
  return Math.round(distanceKm / hours);
}
