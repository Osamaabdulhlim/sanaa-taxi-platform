import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Car,
  Clock,
  CreditCard,
  Crosshair,
  Loader2,
  MapPin,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { SanaaMap } from '../../components/map/SanaaMap';
import { SANAA_LANDMARKS, toTripLocation } from '../../constants';
import {
  DATA_MODE,
  DEMO_DRIVER_ID,
  fetchRoute,
  getCurrentBrowserLocation,
  getDataMode,
  SANAA_CENTER,
} from '../../services';
import { usePassengerStore } from '../../store';
import type {
  GeoPoint,
  TripLocation,
  TripPaymentMethod,
  VehicleCategory,
} from '../../types';
import { estimateFareYER } from '../../utils';
import { useFormatYER } from '../../utils/useFormatYER';
import PassengerActiveTripView from './PassengerActiveTripView';

type PickerTarget = 'pickup' | 'dropoff' | null;

const CATEGORY_META: Record<
  VehicleCategory,
  { label: string; subtitle: string; icon: typeof Car }
> = {
  economy: { label: 'اقتصادي', subtitle: 'مناسب للمشاوير اليومية', icon: Car },
  comfort: { label: 'مريح', subtitle: 'سيارة أحدث وأكثر راحة', icon: Car },
  family: { label: 'عائلي', subtitle: 'مساحة أوسع حتى 7 ركاب', icon: Users },
};

function pointsAreSame(a: GeoPoint, b: GeoPoint): boolean {
  return Math.abs(a.lat - b.lat) < 0.0002 && Math.abs(a.lng - b.lng) < 0.0002;
}

export default function PassengerHomePage() {
  const formatYER = useFormatYER();
  const passengerProfile = usePassengerStore((s) => s.passengerProfile);
  const pricingRules = usePassengerStore((s) => s.pricingRules);
  const nearbyDrivers = usePassengerStore((s) => s.nearbyDrivers);
  const activeTrip = usePassengerStore((s) => s.activeTrip);
  const completedTripSummary = usePassengerStore((s) => s.completedTripSummary);
  const isCreatingTrip = usePassengerStore((s) => s.isCreatingTrip);
  const createTripRequest = usePassengerStore((s) => s.createTripRequest);
  const refreshNearbyDrivers = usePassengerStore((s) => s.refreshNearbyDrivers);

  const [pickup, setPickup] = useState<TripLocation>(() =>
    toTripLocation(SANAA_LANDMARKS[1]),
  );
  const [dropoff, setDropoff] = useState<TripLocation | null>(null);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
  const [mapPickTarget, setMapPickTarget] = useState<PickerTarget>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLocating, setIsLocating] = useState(false);

  const [routePoints, setRoutePoints] = useState<GeoPoint[]>([]);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number>(0);
  const [routeDurationMin, setRouteDurationMin] = useState<number>(0);
  const [routeFitKey, setRouteFitKey] = useState<string>('');
  const [isRouting, setIsRouting] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<VehicleCategory>('economy');
  const [paymentMethod, setPaymentMethod] = useState<TripPaymentMethod>('cash');
  const [ambientTick, setAmbientTick] = useState<number>(0);
  const submittingRef = useRef(false);

  // حركة بصرية خفيفة وبطيئة للسائقين القريبين في وضع mock فقط (تتوقف في supabase وعند وجود رحلة)
  useEffect(() => {
    if (getDataMode() !== 'mock' || activeTrip || completedTripSummary || nearbyDrivers.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setAmbientTick((prev) => prev + 1);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [activeTrip, completedTripSummary, nearbyDrivers.length]);

  const displayedNearbyDrivers = useMemo(() => {
    if (getDataMode() !== 'mock' || ambientTick === 0) {
      return nearbyDrivers;
    }
    return nearbyDrivers.map((driver, idx) => {
      const phase = ambientTick * 0.45 + idx * 1.9;
      return {
        ...driver,
        currentLocation: {
          lat: driver.currentLocation.lat + Math.sin(phase) * 0.0007,
          lng: driver.currentLocation.lng + Math.cos(phase) * 0.0007,
        },
      };
    });
  }, [nearbyDrivers, ambientTick]);

  // تحديث السائقين القريبين عند تغيّر نقطة الانطلاق
  useEffect(() => {
    if (activeTrip || completedTripSummary) return;
    void refreshNearbyDrivers(pickup.point);
  }, [pickup.point.lat, pickup.point.lng, activeTrip, completedTripSummary, refreshNearbyDrivers]);

  // جلب المسار عند تحديد نقطتين مختلفتين
  useEffect(() => {
    if (!dropoff || pointsAreSame(pickup.point, dropoff.point)) {
      setRoutePoints([]);
      setRouteDistanceKm(0);
      setRouteDurationMin(0);
      return;
    }

    const controller = new AbortController();
    setIsRouting(true);

    void fetchRoute(pickup.point, dropoff.point, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setRoutePoints(res.points);
        setRouteDistanceKm(res.distanceKm);
        setRouteDurationMin(res.durationMin);
        setRouteFitKey(
          `${pickup.point.lat.toFixed(4)},${pickup.point.lng.toFixed(4)}-${dropoff.point.lat.toFixed(4)},${dropoff.point.lng.toFixed(4)}`,
        );
        setIsRouting(false);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setIsRouting(false);
      });

    return () => controller.abort();
  }, [pickup.point.lat, pickup.point.lng, dropoff?.point.lat, dropoff?.point.lng]);

  const categoryOptions = useMemo(() => {
    const activeRules = pricingRules.filter((r) => r.isActive);
    const hasRoute = routeDistanceKm > 0 && routeDurationMin > 0;
    return activeRules.map((rule) => ({
      rule,
      estimatedFareYer: hasRoute
        ? estimateFareYER(routeDistanceKm, routeDurationMin, rule)
        : rule.minimumFareYer,
    }));
  }, [pricingRules, routeDistanceKm, routeDurationMin]);

  const selectedOption =
    categoryOptions.find((o) => o.rule.vehicleCategory === selectedCategory) ??
    categoryOptions[0] ??
    null;

  const walletBalance = passengerProfile?.walletBalanceYer ?? 0;
  const walletInsufficient =
    Boolean(dropoff && selectedOption) &&
    paymentMethod === 'wallet' &&
    walletBalance < (selectedOption?.estimatedFareYer ?? 0);

  const filteredLandmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SANAA_LANDMARKS;
    return SANAA_LANDMARKS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q) ||
        item.zone.toLowerCase().includes(q) ||
        item.landmark.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  // إذا وُجدت رحلة نشطة أو ملخص رحلة منتهية، اعرض شاشة المتابعة الحية
  if (activeTrip || completedTripSummary) {
    return <PassengerActiveTripView />;
  }

  const handleUseGps = async () => {
    setIsLocating(true);
    try {
      const result = await getCurrentBrowserLocation();
      setPickup({
        address:
          result.source === 'gps' ? 'موقعي الحالي (GPS)' : 'وسط صنعاء (افتراضي)',
        landmark:
          result.source === 'gps'
            ? 'تم التحديد عبر GPS'
            : 'تعذّر الوصول لـ GPS — تم استخدام موقع صنعاء',
        point: result.point ?? SANAA_CENTER,
      });
      setPickerTarget(null);
      setMapPickTarget(null);
    } finally {
      setIsLocating(false);
    }
  };

  const handleSelectLandmark = (landmarkId: string) => {
    const found = SANAA_LANDMARKS.find((l) => l.id === landmarkId);
    if (!found || !pickerTarget) return;
    const loc = toTripLocation(found);
    if (pickerTarget === 'pickup') {
      setPickup(loc);
    } else {
      setDropoff(loc);
    }
    setPickerTarget(null);
    setSearchQuery('');
  };

  const handleMapPick = (point: GeoPoint) => {
    if (!mapPickTarget) return;
    const customLoc: TripLocation = {
      address: `نقطة على الخريطة (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`,
      landmark: 'تم الاختيار يدوياً من الخريطة',
      point,
    };
    if (mapPickTarget === 'pickup') {
      setPickup(customLoc);
    } else {
      setDropoff(customLoc);
    }
    setMapPickTarget(null);
  };

  const handleSubmitOrder = async () => {
    if (!dropoff || !selectedOption || isCreatingTrip || submittingRef.current) return;
    if (routeDistanceKm <= 0 || routeDurationMin <= 0 || walletInsufficient) return;

    submittingRef.current = true;
    try {
      await createTripRequest({
        pickupAddress: pickup.address,
        pickupLandmark: pickup.landmark,
        pickupLat: pickup.point.lat,
        pickupLng: pickup.point.lng,
        dropoffAddress: dropoff.address,
        dropoffLandmark: dropoff.landmark,
        dropoffLat: dropoff.point.lat,
        dropoffLng: dropoff.point.lng,
        tripDistanceKm: routeDistanceKm,
        estimatedDurationMin: routeDurationMin,
        requestedVehicleCategory: selectedOption.rule.vehicleCategory,
        paymentMethod,
      });
    } finally {
      submittingRef.current = false;
    }
  };

  const realDriverAvailable =
    DATA_MODE === 'mock' && nearbyDrivers.some((d) => d.id === DEMO_DRIVER_ID);

  return (
    <div className="relative h-[calc(100dvh-64px)] w-full overflow-hidden bg-slate-200">
      <SanaaMap
        hideDriverMarker
        nearbyDrivers={displayedNearbyDrivers}
        highlightedDriverId={DATA_MODE === 'mock' ? DEMO_DRIVER_ID : null}
        pickupLocation={pickup.point}
        dropoffLocation={dropoff?.point ?? null}
        routePoints={routePoints}
        routeFitKey={routeFitKey}
        onMapPick={mapPickTarget ? handleMapPick : undefined}
        pickModeActive={Boolean(mapPickTarget)}
        fitPaddingTop={86}
        fitPaddingBottom={dropoff ? 360 : 250}
        controlsPositionClass="left-3 top-24"
      />

      {/* شريط علوي مختصر يعرض السائقين المتاحين أو وضع اختيار النقطة */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-[460] flex flex-col gap-2">
        <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl bg-[#1E293B]/95 px-4 py-2.5 text-white shadow-lg backdrop-blur-sm">
          <div>
            <p className="text-sm font-bold text-white">تاكسي صنعاء</p>
            <p className="text-[11px] text-slate-300">
              {nearbyDrivers.length > 0
                ? `${nearbyDrivers.length} سائق متاح بالقرب منك`
                : 'لا يوجد سائقون متصلون حالياً بالقرب منك'}
            </p>
          </div>
          {realDriverAvailable ? (
            <span className="rounded-xl bg-[#16A34A]/20 px-2.5 py-1 text-[10px] font-bold text-[#86EFAC]">
              سائق المحاكاة متاح
            </span>
          ) : null}
        </div>

        {mapPickTarget ? (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl bg-[#FACC15] px-3.5 py-2 text-xs font-bold text-[#1E293B] shadow-md">
            <span>
              اضغط على الخريطة لتحديد{' '}
              {mapPickTarget === 'pickup' ? 'نقطة الانطلاق' : 'الوجهة'}
            </span>
            <button
              type="button"
              onClick={() => setMapPickTarget(null)}
              className="rounded-lg bg-[#1E293B] px-2 py-1 text-[11px] text-white"
            >
              إلغاء
            </button>
          </div>
        ) : null}
      </div>

      {/* بطاقة الحجز السفلية */}
      <div className="absolute right-0 bottom-0 left-0 z-[460] max-h-[62%] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-4 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />

        {/* اختيار الانطلاق والوجهة */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPickerTarget('pickup');
                setSearchQuery('');
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-right transition hover:border-[#1E293B]"
            >
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#16A34A] ring-4 ring-green-100" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold text-slate-400">نقطة الانطلاق</p>
                <p className="truncate text-xs font-bold text-slate-900">
                  {pickup.address}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleUseGps()}
              disabled={isLocating}
              title="موقعي الحالي (GPS)"
              aria-label="تحديد نقطة الانطلاق عبر GPS"
              className="flex h-[52px] w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-[#1E293B] transition hover:bg-slate-100 disabled:opacity-50"
            >
              {isLocating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Crosshair className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPickerTarget('dropoff');
                setSearchQuery('');
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-right transition hover:border-[#1E293B]"
            >
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#DC2626] ring-4 ring-red-100" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold text-slate-400">إلى أين؟</p>
                <p
                  className={`truncate text-xs font-bold ${
                    dropoff ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {dropoff ? dropoff.address : 'اختر الوجهة في صنعاء'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMapPickTarget('dropoff')}
              title="تحديد الوجهة على الخريطة"
              aria-label="تحديد الوجهة بالنقر على الخريطة"
              className="flex h-[52px] w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-[#1E293B] transition hover:bg-slate-100"
            >
              <MapPin className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* تفاصيل المسار والفئات وطريقة الدفع عند اختيار الوجهة */}
        {dropoff ? (
          <div className="mt-3 space-y-3">
            {isRouting ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-slate-50 py-3 text-xs font-semibold text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-[#1E293B]" />
                <span>جاري حساب المسار والأجرة التقديرية...</span>
              </div>
            ) : routeDistanceKm > 0 ? (
              <>
                <div className="flex items-center justify-between rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-bold text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                    المسافة:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {routeDistanceKm.toFixed(1)}
                    </span>{' '}
                    كم
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#1E293B]" />
                    الزمن التقديري:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {routeDurationMin}
                    </span>{' '}
                    دقيقة
                  </span>
                </div>

                {/* الفئات المتاحة من قواعد التسعير النشطة */}
                <div className="grid grid-cols-3 gap-2">
                  {categoryOptions.map(({ rule, estimatedFareYer }) => {
                    const meta = CATEGORY_META[rule.vehicleCategory];
                    const Icon = meta.icon;
                    const active = selectedOption?.rule.id === rule.id;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        onClick={() => setSelectedCategory(rule.vehicleCategory)}
                        className={`flex flex-col items-center rounded-2xl border p-2.5 text-center transition ${
                          active
                            ? 'border-[#1E293B] bg-[#1E293B] text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <Icon
                          className={`mb-1 h-5 w-5 ${
                            active ? 'text-[#FACC15]' : 'text-slate-600'
                          }`}
                        />
                        <span className="text-xs font-bold">{meta.label}</span>
                        <span
                          dir="ltr"
                          className={`mt-1 text-[11px] font-extrabold tabular-nums ${
                            active ? 'text-[#FACC15]' : 'text-[#1E293B]'
                          }`}
                        >
                          {formatYER(estimatedFareYer)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* طريقة الدفع */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                      paymentMethod === 'cash'
                        ? 'border-[#1E293B] bg-[#1E293B] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>نقداً</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('wallet')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                      paymentMethod === 'wallet'
                        ? 'border-[#1E293B] bg-[#1E293B] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>محفظة</span>
                    <span
                      dir="ltr"
                      className={`text-[10px] tabular-nums ${
                        paymentMethod === 'wallet' ? 'text-[#FACC15]' : 'text-slate-500'
                      }`}
                    >
                      ({formatYER(walletBalance, { showSymbol: false })})
                    </span>
                  </button>
                </div>

                {walletInsufficient ? (
                  <div className="flex items-center gap-2 rounded-xl border border-[#DC2626]/30 bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>
                      رصيد المحفظة غير كافٍ ({' '}
                      <span dir="ltr" className="tabular-nums">
                        {formatYER(walletBalance)}
                      </span>{' '}
                      ). اختر الدفع نقداً أو اشحن المحفظة.
                    </span>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={isCreatingTrip || walletInsufficient || !selectedOption}
                  onClick={() => void handleSubmitOrder()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-4 py-3.5 text-sm font-extrabold text-[#1E293B] shadow-sm transition hover:bg-yellow-300 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isCreatingTrip ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Car className="h-4 w-4" />
                  )}
                  <span>
                    طلب تاكسي{' '}
                    {selectedOption ? (
                      <>
                        —{' '}
                        <span dir="ltr" className="tabular-nums">
                          {formatYER(selectedOption.estimatedFareYer)}
                        </span>
                      </>
                    ) : null}
                  </span>
                </button>
              </>
            ) : (
              <p className="text-center text-xs text-slate-500">
                اختر وجهة مختلفة عن نقطة الانطلاق لحساب المسار والأجرة.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SANAA_LANDMARKS.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDropoff(toTripLocation(item))}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-[#1E293B] hover:bg-slate-100"
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* نافذة اختيار معالم صنعاء / التحديد من الخريطة */}
      {pickerTarget ? (
        <div className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-900/60 backdrop-blur-[2px]">
          <div
            dir="rtl"
            className="flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-bold text-slate-900">
                {pickerTarget === 'pickup'
                  ? 'اختر نقطة الانطلاق'
                  : 'اختر الوجهة في صنعاء'}
              </h2>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                aria-label="إغلاق"
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 p-4 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن شارع أو جولة في صنعاء..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-9 pl-3 text-sm text-slate-900 outline-none focus:border-[#1E293B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {pickerTarget === 'pickup' ? (
                  <button
                    type="button"
                    onClick={() => void handleUseGps()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-green-50 px-3 py-2 text-xs font-bold text-[#16A34A]"
                  >
                    <Crosshair className="h-4 w-4" />
                    <span>موقعي الحالي (GPS)</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const target = pickerTarget;
                    setPickerTarget(null);
                    setMapPickTarget(target);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-[#1E293B] ${
                    pickerTarget === 'dropoff' ? 'col-span-2' : ''
                  }`}
                >
                  <MapPin className="h-4 w-4" />
                  <span>التحديد بالنقر على الخريطة</span>
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto px-4 pb-6">
              {filteredLandmarks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLandmark(item.id)}
                  className="flex w-full items-start gap-3 rounded-2xl border border-transparent px-3 py-2.5 text-right transition hover:border-slate-200 hover:bg-slate-50"
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1E293B]/8 text-[#1E293B]">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900">{item.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {item.zone} • {item.landmark}
                    </p>
                  </div>
                </button>
              ))}
              {filteredLandmarks.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  لا توجد نتائج مطابقة للبحث. جرّب التحديد مباشرة على الخريطة.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
