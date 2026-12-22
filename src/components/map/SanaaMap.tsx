import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { calculateBearingDeg, calculateDistanceKm, SANAA_CENTER } from '../../services/location';
import type { GeoPoint, NearbyDriverCard } from '../../types';

export type TileProviderId = 'custom' | 'esri' | 'osm' | 'carto';

export interface TileStatus {
  provider: TileProviderId;
  bothFailed: boolean;
}

export interface TileDiagnostics {
  provider: TileProviderId;
  loading: number;
  loaded: number;
  failed: number;
  bothFailed: boolean;
  switchReason: string | null;
}

export interface SanaaMapProps {
  driverLocation?: GeoPoint | null;
  /** زاوية اتجاه السيارة بالدرجات (0..360) — تُحسب تلقائياً عند الحركة إن لم تُمرَّر */
  driverHeadingDeg?: number | null;
  /** إخفاء دبوس السائق المفرد (مثلاً في شاشة حجز الراكب عند عرض السائقين القريبين) */
  hideDriverMarker?: boolean;
  /** قائمة السائقين القريبين المتاحين لعرضها على خريطة الراكب */
  nearbyDrivers?: NearbyDriverCard[];
  /** تمييز سائق محدد (مثل السائق القابل للقبول الفعلي في وضع mock) */
  highlightedDriverId?: string | null;
  /** تفعيل اختيار الموقع بالنقر على الخريطة */
  onMapPick?: (point: GeoPoint) => void;
  /** إظهار مؤشر التصويب عند تفعيل اختيار نقطة من الخريطة */
  pickModeActive?: boolean;
  pickupLocation?: GeoPoint | null;
  dropoffLocation?: GeoPoint | null;
  routePoints?: GeoPoint[];
  /** مفتاح يتغير عند تحميل مسار جديد لتنفيذ fitBounds مرة واحدة فقط */
  routeFitKey?: string;
  /** زيادة هذا الرقم تجبر الخريطة على إعادة تحميل المزوّد الأساسي */
  reloadKey?: number;
  /** مزوّد خريطة يُفرض يدوياً لأغراض الاختبار والتشخيص */
  forcedProvider?: TileProviderId | null;
  /** مفتاح يتغير عند الضغط على زر التبديل اليدوي */
  manualSwitchKey?: number;
  /** حاشية علوية وسفلية عند عمل fitBounds لتجنّب تغطية المسار بالبطاقات العائمة */
  fitPaddingTop?: number;
  fitPaddingBottom?: number;
  /** تموضع أدوات التحكم العائمة (+ / - / إعادة التمركز) عمودياً */
  controlsPositionClass?: string;
  /** إشعار الأب بحالة تحميل المربعات (للتوافق مع المستدعين السابقين) */
  onTileLoadErrorChange?: (hasErrors: boolean) => void;
  /** تفاصيل المزوّد الفعّال وفشل التحميل */
  onTileStatusChange?: (status: TileStatus) => void;
  /** عدادات تشخيص تحميل المربعات */
  onTileDiagnosticsChange?: (diagnostics: TileDiagnostics) => void;
  className?: string;
}

const ROUTE_BLUE = '#2563EB';
const TILE_ERROR_THRESHOLD = 3;
const TILE_WATCHDOG_MS = 5000;

/**
 * إعدادات مزوّد الخرائط القابلة للتخصيص عبر متغيرات البيئة الاختيارية.
 * ملاحظة إنتاجية مهمة:
 * الاستخدام التجاري في الإنتاج يتطلب مزوّد خرائط مرخّصاً ومفتاح API مقيداً بالنطاق
 * (Domain-restricted) يُمرَّر عبر VITE_MAP_TILE_URL و VITE_MAP_ATTRIBUTION.
 */
const CUSTOM_TILE_URL = (import.meta.env.VITE_MAP_TILE_URL ?? '').trim();
const CUSTOM_ATTRIBUTION = (import.meta.env.VITE_MAP_ATTRIBUTION ?? '').trim();
const CARTO_API_KEY = (import.meta.env.VITE_CARTO_API_KEY ?? '').trim();

// انتبه إلى ترتيب المسار في Esri: {z}/{y}/{x} وليس {z}/{x}/{y}
const ESRI_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const ESRI_ATTRIBUTION =
  'Tiles © <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>';

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> (ODbL)';

const CARTO_TILE_URL = CARTO_API_KEY
  ? `https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?api_key=${encodeURIComponent(CARTO_API_KEY)}`
  : '';
const CARTO_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> (ODbL) © <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const DEFAULT_TILE_PROVIDER: TileProviderId = CUSTOM_TILE_URL
  ? 'custom'
  : 'esri';

export function getAvailableTileProviders(): TileProviderId[] {
  const providers: TileProviderId[] = [];
  if (CUSTOM_TILE_URL) {
    providers.push('custom');
  }
  providers.push('esri', 'osm');
  // لا يُعرض خيار CARTO إلا عند توفير VITE_CARTO_API_KEY لتفادي الصور المائية
  if (CARTO_API_KEY) {
    providers.push('carto');
  }
  return providers;
}

function getProviderConfig(provider: TileProviderId): {
  id: TileProviderId;
  url: string;
  attribution: string;
} {
  if (provider === 'custom' && CUSTOM_TILE_URL) {
    return {
      id: 'custom',
      url: CUSTOM_TILE_URL,
      attribution: CUSTOM_ATTRIBUTION
        ? escapeHtml(CUSTOM_ATTRIBUTION)
        : OSM_ATTRIBUTION,
    };
  }

  if (provider === 'carto' && CARTO_API_KEY && CARTO_TILE_URL) {
    return {
      id: 'carto',
      url: CARTO_TILE_URL,
      attribution: CARTO_ATTRIBUTION,
    };
  }

  if (provider === 'osm') {
    return {
      id: 'osm',
      url: OSM_TILE_URL,
      attribution: OSM_ATTRIBUTION,
    };
  }

  return {
    id: 'esri',
    url: ESRI_TILE_URL,
    attribution: ESRI_ATTRIBUTION,
  };
}

function createDriverIcon(headingDeg = 0): L.DivIcon {
  const safeDeg = Number.isFinite(headingDeg) ? headingDeg : 0;
  return L.divIcon({
    className: 'sanaa-driver-marker',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: `
      <div style="
        width:42px;height:42px;border-radius:9999px;
        background:#1E293B;border:3px solid #FACC15;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 4px 12px rgba(15,23,42,0.35);
      ">
        <div class="sanaa-driver-rotator" style="
          display:flex;align-items:center;justify-content:center;
          transform:rotate(${safeDeg.toFixed(1)}deg);
          transition:transform 0.35s linear;
          will-change:transform;
        ">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2.5L15.5 7.5H8.5L12 2.5Z" fill="#FACC15" opacity="0.9"/>
            <path d="M7.5 8.5C7.5 7.4 8.4 6.5 9.5 6.5H14.5C15.6 6.5 16.5 7.4 16.5 8.5V18C16.5 19.1 15.6 20 14.5 20H9.5C8.4 20 7.5 19.1 7.5 18V8.5Z" fill="#FACC15"/>
            <rect x="9" y="9" width="6" height="3.2" rx="0.9" fill="#1E293B"/>
            <rect x="9" y="15.2" width="6" height="2" rx="0.7" fill="#1E293B"/>
          </svg>
        </div>
      </div>
    `,
  });
}

function createPickupIcon(): L.DivIcon {
  return L.divIcon({
    className: 'sanaa-pickup-marker',
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    html: `
      <svg width="34" height="42" viewBox="0 0 34 42" fill="none" aria-hidden="true" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.3))">
        <path d="M17 2C8.72 2 2 8.72 2 17c0 10.8 15 23 15 23s15-12.2 15-23C32 8.72 25.28 2 17 2Z" fill="#16A34A" stroke="#FFFFFF" stroke-width="2.5"/>
        <circle cx="17" cy="17" r="6" fill="#FFFFFF"/>
      </svg>
    `,
  });
}

function createDropoffIcon(): L.DivIcon {
  return L.divIcon({
    className: 'sanaa-dropoff-marker',
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    html: `
      <svg width="34" height="42" viewBox="0 0 34 42" fill="none" aria-hidden="true" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.3))">
        <path d="M17 2C8.72 2 2 8.72 2 17c0 10.8 15 23 15 23s15-12.2 15-23C32 8.72 25.28 2 17 2Z" fill="#DC2626" stroke="#FFFFFF" stroke-width="2.5"/>
        <path d="M13 11v13M13 11.5h9l-2 3.2 2 3.3h-9" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `,
  });
}

function createNearbyDriverIcon(isHighlighted: boolean): L.DivIcon {
  const border = isHighlighted ? '#16A34A' : '#FACC15';
  const badge = isHighlighted
    ? '<span style="position:absolute;top:-3px;right:-3px;width:11px;height:11px;border-radius:9999px;background:#16A34A;border:2px solid #fff;"></span>'
    : '';
  return L.divIcon({
    className: 'sanaa-nearby-driver-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="
        position:relative;
        width:34px;height:34px;border-radius:9999px;
        background:#1E293B;border:2.5px solid ${border};
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 3px 10px rgba(15,23,42,0.3);
      ">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 4h6l1 2.5H8L9 4Z" fill="#FACC15"/>
          <path d="M5 10.5L6.8 6.5h10.4L19 10.5V17a1.5 1.5 0 0 1-1.5 1.5H17A1.5 1.5 0 0 1 15.5 17v-.5h-7v.5A1.5 1.5 0 0 1 7 18.5h-.5A1.5 1.5 0 0 1 5 17v-6.5Z" fill="#FACC15"/>
          <rect x="7" y="8" width="10" height="3.2" rx="1" fill="#1E293B"/>
        </svg>
        ${badge}
      </div>
    `,
  });
}

export function SanaaMap({
  driverLocation = null,
  driverHeadingDeg = null,
  hideDriverMarker = false,
  nearbyDrivers = [],
  highlightedDriverId = null,
  onMapPick,
  pickModeActive = false,
  pickupLocation = null,
  dropoffLocation = null,
  routePoints = [],
  routeFitKey,
  reloadKey = 0,
  forcedProvider = null,
  manualSwitchKey = 0,
  fitPaddingTop = 96,
  fitPaddingBottom = 140,
  controlsPositionClass = 'left-3 top-1/2 -translate-y-1/2',
  onTileLoadErrorChange,
  onTileStatusChange,
  onTileDiagnosticsChange,
  className = '',
}: SanaaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const detachTileListenersRef = useRef<(() => void) | null>(null);
  const attributionControlRef = useRef<L.Control.Attribution | null>(null);
  const activeAttributionRef = useRef<string | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const driverAnimFrameRef = useRef<number | null>(null);
  const lastDriverPointRef = useRef<GeoPoint | null>(null);
  const lastDriverHeadingRef = useRef<number>(0);
  const nearbyMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropoffMarkerRef = useRef<L.Marker | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);

  const userInteractedRef = useRef<boolean>(false);
  const isProgrammaticMoveRef = useRef<boolean>(false);
  const programmaticTimerRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const lastFitKeyRef = useRef<string | undefined>(undefined);

  const onTileLoadErrorChangeRef = useRef(onTileLoadErrorChange);
  const onTileStatusChangeRef = useRef(onTileStatusChange);
  const onTileDiagnosticsChangeRef = useRef(onTileDiagnosticsChange);
  const onMapPickRef = useRef(onMapPick);
  useEffect(() => {
    onTileLoadErrorChangeRef.current = onTileLoadErrorChange;
    onTileStatusChangeRef.current = onTileStatusChange;
    onTileDiagnosticsChangeRef.current = onTileDiagnosticsChange;
    onMapPickRef.current = onMapPick;
  }, [onTileLoadErrorChange, onTileStatusChange, onTileDiagnosticsChange, onMapPick]);

  const attachTileProvider = (
    map: L.Map,
    requestedProvider: TileProviderId,
    switchReason: string | null = null,
  ) => {
    // تجنّب لمس خريطة تم تفكيكها
    if (mapRef.current !== map) return;

    if (watchdogTimerRef.current !== null) {
      window.clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }

    // إزالة مستمعاتنا فقط دون استدعاء layer.off() الذي يحذف مستمعات Leaflet الداخلية ('remove')
    if (detachTileListenersRef.current) {
      detachTileListenersRef.current();
      detachTileListenersRef.current = null;
    }

    if (tileLayerRef.current) {
      const prevLayer = tileLayerRef.current;
      tileLayerRef.current = null;
      if (map.hasLayer(prevLayer)) {
        map.removeLayer(prevLayer);
      }
    }

    const config = getProviderConfig(requestedProvider);
    const provider = config.id;

    const attrControl = attributionControlRef.current;
    if (attrControl) {
      if (activeAttributionRef.current) {
        attrControl.removeAttribution(activeAttributionRef.current);
      }
      attrControl.addAttribution(config.attribution);
      activeAttributionRef.current = config.attribution;
      const attrEl = attrControl.getContainer();
      if (attrEl) {
        attrEl.setAttribute('dir', 'ltr');
        attrEl.style.direction = 'ltr';
      }
    }

    const inFlightTiles = new Set<HTMLElement>();
    let consecutiveErrors = 0;
    let totalLoaded = 0;
    let totalFailed = 0;
    let hasFailed = false;
    let detached = false;
    let currentReason = switchReason;

    const emitDiagnostics = () => {
      if (detached || mapRef.current !== map) return;
      onTileDiagnosticsChangeRef.current?.({
        provider,
        loading: inFlightTiles.size,
        loaded: totalLoaded,
        failed: totalFailed,
        bothFailed: hasFailed,
        switchReason: currentReason,
      });
    };

    const layer = L.tileLayer(config.url, {
      maxZoom: 19,
      // عدم تعيين referrerPolicy أو crossOrigin لتجنّب حظر المربعات داخل iframe
    });

    const handleTileLoadStart = (event: L.TileEvent) => {
      if (detached || mapRef.current !== map) return;
      inFlightTiles.add(event.tile);
      emitDiagnostics();
    };

    const handleTileUnload = (event: L.TileEvent) => {
      if (detached || mapRef.current !== map) return;
      if (inFlightTiles.delete(event.tile)) {
        emitDiagnostics();
      }
    };

    const handleTileLoad = (event: L.TileEvent) => {
      if (detached || mapRef.current !== map) return;
      inFlightTiles.delete(event.tile);
      totalLoaded += 1;
      consecutiveErrors = 0;
      hasFailed = false;
      if (watchdogTimerRef.current !== null) {
        window.clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      // مسح التنبيه تلقائياً عند نجاح تحميل المربعات
      onTileLoadErrorChangeRef.current?.(false);
      onTileStatusChangeRef.current?.({ provider, bothFailed: false });
      emitDiagnostics();
    };

    const handleTileError = (event: L.TileErrorEvent) => {
      if (detached || mapRef.current !== map) return;
      inFlightTiles.delete(event.tile);
      totalFailed += 1;
      consecutiveErrors += 1;

      if (
        consecutiveErrors >= TILE_ERROR_THRESHOLD &&
        (totalLoaded === 0 || consecutiveErrors >= TILE_ERROR_THRESHOLD * 2)
      ) {
        hasFailed = true;
        currentReason = `تعذّر تحميل مربعات ${provider.toUpperCase()} (${totalFailed} فشل)`;
        onTileLoadErrorChangeRef.current?.(true);
        onTileStatusChangeRef.current?.({ provider, bothFailed: true });
      }

      emitDiagnostics();
    };

    layer.on('tileloadstart', handleTileLoadStart);
    layer.on('tileunload', handleTileUnload);
    layer.on('tileload', handleTileLoad);
    layer.on('tileerror', handleTileError);
    detachTileListenersRef.current = () => {
      detached = true;
      layer.off('tileloadstart', handleTileLoadStart);
      layer.off('tileunload', handleTileUnload);
      layer.off('tileload', handleTileLoad);
      layer.off('tileerror', handleTileError);
    };

    // تحديث الحالة فور ربط المزوّد قبل بدء المربعات
    onTileStatusChangeRef.current?.({ provider, bothFailed: false });
    emitDiagnostics();

    layer.addTo(map);
    tileLayerRef.current = layer;

    // مؤقت مراقبة: إظهار تنبيه واضح إذا لم ينجح تحميل أي مربع خلال 5 ثوانٍ دون التحويل إلى CARTO بدون مفتاح
    watchdogTimerRef.current = window.setTimeout(() => {
      watchdogTimerRef.current = null;
      if (detached || mapRef.current !== map || totalLoaded > 0) return;

      hasFailed = true;
      currentReason = `مرّت 5 ثوانٍ دون تحميل أي مربع من ${provider.toUpperCase()}`;
      onTileLoadErrorChangeRef.current?.(true);
      onTileStatusChangeRef.current?.({ provider, bothFailed: true });
      emitDiagnostics();
    }, TILE_WATCHDOG_MS);
  };

  const fitViewToContent = (force = false) => {
    const map = mapRef.current;
    if (!map) return;
    if (!force && userInteractedRef.current) return;

    const boundsPoints: L.LatLngExpression[] = [];

    if (routePoints.length >= 2) {
      for (const p of routePoints) {
        boundsPoints.push([p.lat, p.lng]);
      }
    } else {
      if (driverLocation && !hideDriverMarker) {
        boundsPoints.push([driverLocation.lat, driverLocation.lng]);
      }
      if (pickupLocation) {
        boundsPoints.push([pickupLocation.lat, pickupLocation.lng]);
      }
      if (dropoffLocation) {
        boundsPoints.push([dropoffLocation.lat, dropoffLocation.lng]);
      }
      if (boundsPoints.length === 0) {
        for (const nd of nearbyDrivers) {
          boundsPoints.push([nd.currentLocation.lat, nd.currentLocation.lng]);
        }
      }
    }

    isProgrammaticMoveRef.current = true;

    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, {
        paddingTopLeft: [36, fitPaddingTop],
        paddingBottomRight: [36, fitPaddingBottom],
        maxZoom: 16,
        animate: true,
      });
    } else {
      const fallbackPoint =
        boundsPoints.length === 1
          ? (boundsPoints[0] as [number, number])
          : driverLocation
            ? ([driverLocation.lat, driverLocation.lng] as [number, number])
            : ([SANAA_CENTER.lat, SANAA_CENTER.lng] as [number, number]);
      map.setView(fallbackPoint, 15, {
        animate: true,
      });
    }

    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = window.setTimeout(() => {
      isProgrammaticMoveRef.current = false;
      programmaticTimerRef.current = null;
    }, 350);
  };

  // تهيئة خريطة Leaflet لمرة واحدة مع تنظيف كامل عند التفكيك
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [
        driverLocation?.lat || pickupLocation?.lat || SANAA_CENTER.lat,
        driverLocation?.lng || pickupLocation?.lng || SANAA_CENTER.lng,
      ],
      zoom: 14,
      zoomControl: false,
      attributionControl: false,
    });

    const attrControl = L.control
      .attribution({
        position: 'bottomleft',
        prefix: false,
      })
      .addTo(map);
    attributionControlRef.current = attrControl;

    mapRef.current = map;
    attachTileProvider(map, DEFAULT_TILE_PROVIDER, null);

    // رصد تحريك المستخدم اليدوي للخريطة لمنع إعادة التمركز القسرية
    const handleUserGesture = () => {
      if (!isProgrammaticMoveRef.current) {
        userInteractedRef.current = true;
      }
    };

    const handleMapClick = (event: L.LeafletMouseEvent) => {
      if (!onMapPickRef.current) return;
      onMapPickRef.current({
        lat: Number(event.latlng.lat.toFixed(6)),
        lng: Number(event.latlng.lng.toFixed(6)),
      });
    };

    map.on('dragstart', handleUserGesture);
    map.on('zoomstart', handleUserGesture);
    map.on('click', handleMapClick);

    const rafId = window.requestAnimationFrame(() => {
      if (mapRef.current === map) {
        map.invalidateSize();
      }
    });
    const timerId = window.setTimeout(() => {
      if (mapRef.current === map) {
        map.invalidateSize();
      }
    }, 220);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (mapRef.current === map) {
          map.invalidateSize();
        }
      });
      resizeObserver.observe(container);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
      if (watchdogTimerRef.current !== null) {
        window.clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      resizeObserver?.disconnect();
      if (driverAnimFrameRef.current !== null) {
        window.cancelAnimationFrame(driverAnimFrameRef.current);
        driverAnimFrameRef.current = null;
      }
      map.off('dragstart', handleUserGesture);
      map.off('zoomstart', handleUserGesture);
      map.off('click', handleMapClick);
      if (detachTileListenersRef.current) {
        detachTileListenersRef.current();
        detachTileListenersRef.current = null;
      }
      tileLayerRef.current = null;
      attributionControlRef.current = null;
      activeAttributionRef.current = null;
      mapRef.current = null;
      driverMarkerRef.current = null;
      lastDriverPointRef.current = null;
      nearbyMarkersRef.current.clear();
      pickupMarkerRef.current = null;
      dropoffMarkerRef.current = null;
      routePolylineRef.current = null;
      map.remove();
    };
  }, []);

  // إعادة تحميل مزوّد الخريطة عند طلب المستخدم يدوياً
  useEffect(() => {
    if (reloadKey <= 0) return;
    const map = mapRef.current;
    if (!map) return;

    onTileLoadErrorChangeRef.current?.(false);
    onTileStatusChangeRef.current?.({
      provider: DEFAULT_TILE_PROVIDER,
      bothFailed: false,
    });
    attachTileProvider(
      map,
      DEFAULT_TILE_PROVIDER,
      `إعادة تحميل يدوية (${DEFAULT_TILE_PROVIDER.toUpperCase()})`,
    );
    map.invalidateSize();
  }, [reloadKey]);

  // تبديل يدوي مباشر بين المزوّدات المتاحة لأغراض التشخيص والاختبار
  useEffect(() => {
    if (manualSwitchKey <= 0 || !forcedProvider) return;
    const map = mapRef.current;
    if (!map) return;

    onTileLoadErrorChangeRef.current?.(false);
    attachTileProvider(
      map,
      forcedProvider,
      `تبديل يدوي إلى ${forcedProvider.toUpperCase()}`,
    );
    map.invalidateSize();
  }, [manualSwitchKey, forcedProvider]);

  // تحديث مؤشر السائق المفرد مع انزلاق سلس (requestAnimationFrame) وتدوير الأيقونة باتجاه الحركة
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyHeading = (marker: L.Marker, heading: number) => {
      const iconEl = marker.getElement();
      const rotator = iconEl?.querySelector<HTMLElement>('.sanaa-driver-rotator');
      if (rotator) {
        rotator.style.transform = `rotate(${heading.toFixed(1)}deg)`;
      }
    };

    if (!driverLocation || hideDriverMarker) {
      if (driverAnimFrameRef.current !== null) {
        window.cancelAnimationFrame(driverAnimFrameRef.current);
        driverAnimFrameRef.current = null;
      }
      if (driverMarkerRef.current) {
        driverMarkerRef.current.remove();
        driverMarkerRef.current = null;
      }
      lastDriverPointRef.current = null;
      return;
    }

    const target: GeoPoint = { lat: driverLocation.lat, lng: driverLocation.lng };

    if (!driverMarkerRef.current) {
      const initialHeading =
        typeof driverHeadingDeg === 'number' && Number.isFinite(driverHeadingDeg)
          ? driverHeadingDeg
          : lastDriverHeadingRef.current;
      lastDriverHeadingRef.current = initialHeading;
      lastDriverPointRef.current = target;
      driverMarkerRef.current = L.marker([target.lat, target.lng], {
        icon: createDriverIcon(initialHeading),
        zIndexOffset: 500,
      }).addTo(map);
      return;
    }

    const marker = driverMarkerRef.current;
    const currentLatLng = marker.getLatLng();
    const start: GeoPoint = { lat: currentLatLng.lat, lng: currentLatLng.lng };
    const movedKm = calculateDistanceKm(start, target);

    // حساب زاوية الاتجاه عند الحركة الفعلية أو استخدام الزاوية الممرَّرة
    let nextHeading = lastDriverHeadingRef.current;
    if (typeof driverHeadingDeg === 'number' && Number.isFinite(driverHeadingDeg)) {
      nextHeading = driverHeadingDeg;
    } else if (movedKm >= 0.005) {
      nextHeading = calculateBearingDeg(start, target);
    }
    lastDriverHeadingRef.current = nextHeading;
    applyHeading(marker, nextHeading);

    if (driverAnimFrameRef.current !== null) {
      window.cancelAnimationFrame(driverAnimFrameRef.current);
      driverAnimFrameRef.current = null;
    }

    // إذا كانت القفزة كبيرة جداً (> 2 كم) أو صغيرة جداً (< 2 م)، انقل مباشرة بدون أنيميشن طويل
    if (movedKm < 0.002 || movedKm > 2) {
      marker.setLatLng([target.lat, target.lng]);
      lastDriverPointRef.current = target;
      return;
    }

    const durationMs = 950;
    const startedAt = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      // easeInOutSine خفيف لانزلاق طبيعي للسيارة
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress);
      const lat = start.lat + (target.lat - start.lat) * eased;
      const lng = start.lng + (target.lng - start.lng) * eased;
      marker.setLatLng([lat, lng]);
      if (progress < 1) {
        driverAnimFrameRef.current = window.requestAnimationFrame(step);
      } else {
        driverAnimFrameRef.current = null;
        lastDriverPointRef.current = target;
      }
    };

    driverAnimFrameRef.current = window.requestAnimationFrame(step);
  }, [driverLocation?.lat, driverLocation?.lng, driverHeadingDeg, hideDriverMarker]);

  // تحديث دبابيس السائقين القريبين المتاحين (لتطبيق الراكب فقط عند تمريرها)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existing = nearbyMarkersRef.current;
    const nextIds = new Set(nearbyDrivers.map((d) => d.id));

    for (const [id, marker] of existing.entries()) {
      if (!nextIds.has(id)) {
        marker.remove();
        existing.delete(id);
      }
    }

    for (const driver of nearbyDrivers) {
      const isHighlighted = highlightedDriverId === driver.id;
      const existingMarker = existing.get(driver.id);
      const label = isHighlighted
        ? `${escapeHtml(driver.fullName)} — جاهز للقبول (${driver.distanceKm.toFixed(1)} كم)`
        : `${escapeHtml(driver.fullName)} (${driver.distanceKm.toFixed(1)} كم)`;

      if (!existingMarker) {
        const marker = L.marker(
          [driver.currentLocation.lat, driver.currentLocation.lng],
          {
            icon: createNearbyDriverIcon(isHighlighted),
            zIndexOffset: isHighlighted ? 450 : 380,
          },
        )
          .bindTooltip(label, { direction: 'top', offset: [0, -16] })
          .addTo(map);
        existing.set(driver.id, marker);
      } else {
        existingMarker.setLatLng([driver.currentLocation.lat, driver.currentLocation.lng]);
        existingMarker.setIcon(createNearbyDriverIcon(isHighlighted));
        existingMarker.setTooltipContent(label);
      }
    }
  }, [nearbyDrivers, highlightedDriverId]);

  // تحديث مؤشر نقطة الانطلاق (العميل)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickupLocation) {
      if (!pickupMarkerRef.current) {
        pickupMarkerRef.current = L.marker(
          [pickupLocation.lat, pickupLocation.lng],
          { icon: createPickupIcon(), zIndexOffset: 300 },
        ).addTo(map);
      } else {
        pickupMarkerRef.current.setLatLng([
          pickupLocation.lat,
          pickupLocation.lng,
        ]);
      }
    } else if (pickupMarkerRef.current) {
      pickupMarkerRef.current.remove();
      pickupMarkerRef.current = null;
    }
  }, [pickupLocation?.lat, pickupLocation?.lng]);

  // تحديث مؤشر الوجهة
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (dropoffLocation) {
      if (!dropoffMarkerRef.current) {
        dropoffMarkerRef.current = L.marker(
          [dropoffLocation.lat, dropoffLocation.lng],
          { icon: createDropoffIcon(), zIndexOffset: 300 },
        ).addTo(map);
      } else {
        dropoffMarkerRef.current.setLatLng([
          dropoffLocation.lat,
          dropoffLocation.lng,
        ]);
      }
    } else if (dropoffMarkerRef.current) {
      dropoffMarkerRef.current.remove();
      dropoffMarkerRef.current = null;
    }
  }, [dropoffLocation?.lat, dropoffLocation?.lng]);

  // رسم المسار الأزرق (#2563EB) وتنفيذ fitBounds مرة واحدة عند تغيّر المسار الجديد
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routePoints.length >= 2) {
      const latLngs: L.LatLngExpression[] = routePoints.map((p) => [p.lat, p.lng]);
      if (!routePolylineRef.current) {
        routePolylineRef.current = L.polyline(latLngs, {
          color: ROUTE_BLUE,
          weight: 5,
          opacity: 0.9,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
      } else {
        routePolylineRef.current.setLatLngs(latLngs);
      }
    } else if (routePolylineRef.current) {
      routePolylineRef.current.remove();
      routePolylineRef.current = null;
    }

    if (routeFitKey && routeFitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = routeFitKey;
      userInteractedRef.current = false;
      fitViewToContent(true);
    }
  }, [routePoints, routeFitKey, fitPaddingTop, fitPaddingBottom]);

  const handleZoomIn = () => {
    const map = mapRef.current;
    if (!map) return;
    userInteractedRef.current = true;
    map.zoomIn();
  };

  const handleZoomOut = () => {
    const map = mapRef.current;
    if (!map) return;
    userInteractedRef.current = true;
    map.zoomOut();
  };

  const handleRecenter = () => {
    userInteractedRef.current = false;
    fitViewToContent(true);
  };

  return (
    <div
      className={`relative z-0 h-full w-full overflow-hidden bg-slate-200 ${className}`}
    >
      <div
        ref={containerRef}
        dir="ltr"
        className={`h-full w-full ${pickModeActive ? 'cursor-crosshair' : ''}`}
        aria-label="خريطة صنعاء التفاعلية"
      />

      {/* أزرار التحكم العائمة النظيفة (+، -، إعادة التمركز) */}
      <div
        className={`absolute z-[450] flex flex-col gap-2 ${controlsPositionClass}`}
        aria-label="أدوات التحكم بالخريطة"
      >
        <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-md backdrop-blur-xs">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="تكبير الخريطة"
            className="flex h-11 w-11 items-center justify-center text-navy-dark transition-colors hover:bg-slate-100 active:bg-slate-200"
          >
            <Plus size={19} strokeWidth={2.2} />
          </button>
          <div className="h-px bg-slate-200" />
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="تصغير الخريطة"
            className="flex h-11 w-11 items-center justify-center text-navy-dark transition-colors hover:bg-slate-100 active:bg-slate-200"
          >
            <Minus size={19} strokeWidth={2.2} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleRecenter}
          aria-label="إعادة التمركز على السائق أو المسار"
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200/90 bg-white/95 text-navy-dark shadow-md backdrop-blur-xs transition-colors hover:bg-slate-100 active:bg-slate-200"
        >
          <LocateFixed size={19} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
