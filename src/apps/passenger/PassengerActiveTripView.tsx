import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  FastForward,
  Loader2,
  MapPin,
  Navigation,
  Pause,
  Phone,
  Play,
  ShieldCheck,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { SanaaMap } from '../../components/map/SanaaMap';
import {
  calculateBearingDeg,
  calculateDistanceKm,
  fetchRoute,
  getDataMode,
  interpolateRoutePoints,
} from '../../services';
import { usePassengerStore } from '../../store';
import type { GeoPoint, Trip } from '../../types';
import { useFormatYER } from '../../utils/useFormatYER';

const SIM_STEP_INTERVAL_MS = 1150;
const SIM_MAX_POINTS = 26;

function samplePathPoints(points: GeoPoint[], maxPoints = SIM_MAX_POINTS): GeoPoint[] {
  if (points.length <= 2) return points;
  const dense = interpolateRoutePoints(points, points.length < 10 ? 5 : 2);
  if (dense.length <= maxPoints) return dense;
  const sampled: GeoPoint[] = [];
  const step = (dense.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i += 1) {
    sampled.push(dense[Math.round(i * step)]);
  }
  sampled.push(dense[dense.length - 1]);
  return sampled;
}

function estimateRemainingMetrics(
  path: GeoPoint[],
  currentIndex: number,
  totalDistanceKm: number,
  totalDurationMin: number,
): { distanceKm: number; durationMin: number } {
  if (path.length <= 1 || currentIndex >= path.length - 1) {
    return { distanceKm: 0, durationMin: 0 };
  }
  const ratio = Math.max(0, 1 - currentIndex / (path.length - 1));
  const distanceKm = Number((totalDistanceKm * ratio).toFixed(1));
  const durationMin = Math.max(1, Math.round(totalDurationMin * ratio));
  return { distanceKm, durationMin };
}

const CATEGORY_LABELS: Record<Trip['requestedVehicleCategory'], string> = {
  economy: 'اقتصادي',
  comfort: 'مريح',
  family: 'عائلي',
};

const QUICK_CANCEL_REASONS = [
  'تأخر السائق في الوصول',
  'غيّرت رأيي أو الخطة',
  'تم الحجز بالخطأ',
  'سبب آخر',
];

function RatingStars({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-center gap-2" dir="ltr">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            disabled={disabled}
            onClick={() => onChange(star)}
            aria-label={`تقييم ${star} من 5`}
            className="rounded-xl p-1.5 transition hover:scale-110 active:scale-95 disabled:opacity-60"
          >
            <Star
              className={`h-8 w-8 transition ${
                active
                  ? 'fill-[#FACC15] text-[#FACC15]'
                  : 'fill-slate-100 text-slate-300'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export default function PassengerActiveTripView() {
  const formatYER = useFormatYER();
  const activeTrip = usePassengerStore((s) => s.activeTrip);
  const assignedDriver = usePassengerStore((s) => s.assignedDriver);
  const completedTripSummary = usePassengerStore((s) => s.completedTripSummary);
  const isUpdatingTrip = usePassengerStore((s) => s.isUpdatingTrip);
  const isSubmittingRating = usePassengerStore((s) => s.isSubmittingRating);
  const boardedConfirmedTripIds = usePassengerStore((s) => s.boardedConfirmedTripIds);
  const confirmPassengerBoarded = usePassengerStore((s) => s.confirmPassengerBoarded);
  const cancelActiveTrip = usePassengerStore((s) => s.cancelActiveTrip);
  const submitRating = usePassengerStore((s) => s.submitRating);
  const dismissCompletedSummary = usePassengerStore((s) => s.dismissCompletedSummary);
  const syncSimulatedDriverPosition = usePassengerStore(
    (s) => s.syncSimulatedDriverPosition,
  );

  const isMockMode = getDataMode() === 'mock';

  const [routePoints, setRoutePoints] = useState<GeoPoint[]>([]);
  const [routeFitKey, setRouteFitKey] = useState<string>('');
  const [simPath, setSimPath] = useState<GeoPoint[]>([]);
  const [legTotalKm, setLegTotalKm] = useState<number>(0);
  const [legTotalMin, setLegTotalMin] = useState<number>(0);
  const [simRunning, setSimRunning] = useState<boolean>(true);
  const [simArrived, setSimArrived] = useState<boolean>(false);
  const [driverHeadingDeg, setDriverHeadingDeg] = useState<number | null>(null);
  const [remainingKm, setRemainingKm] = useState<number | null>(null);
  const [remainingMin, setRemainingMin] = useState<number | null>(null);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [selectedRating, setSelectedRating] = useState<number>(5);

  const simStepRef = useRef<number>(0);
  const simTimerRef = useRef<number | null>(null);
  const driverLocationSnapshotRef = useRef<GeoPoint | null>(null);
  driverLocationSnapshotRef.current = assignedDriver?.currentLocation ?? null;
  const activeTripStatusRef = useRef<Trip['status'] | null>(null);
  activeTripStatusRef.current = activeTrip?.status ?? null;

  const clearSimTimer = () => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  };

  const isCompletedMode = !activeTrip && Boolean(completedTripSummary);
  const targetTrip = activeTrip ?? completedTripSummary;

  const canSimulateLeg =
    isMockMode &&
    Boolean(assignedDriver?.driverId) &&
    (activeTrip?.status === 'EN_ROUTE_TO_PICKUP' ||
      activeTrip?.status === 'IN_PROGRESS');

  // جلب المسار مرة واحدة لكل مرحلة رحلة حتى لا يُعاد التحميل عند تحرّك السيارة المحاكى
  useEffect(() => {
    clearSimTimer();
    simStepRef.current = 0;
    setSimArrived(false);
    setSimRunning(true);

    if (!activeTrip) {
      setRoutePoints([]);
      setSimPath([]);
      setRemainingKm(null);
      setRemainingMin(null);
      return;
    }

    const controller = new AbortController();
    let origin: GeoPoint = activeTrip.pickup.point;
    let destination: GeoPoint = activeTrip.dropoff.point;
    const key = `${activeTrip.id}-${activeTrip.status}`;

    if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') {
      origin = driverLocationSnapshotRef.current ?? activeTrip.pickup.point;
      destination = activeTrip.pickup.point;
    } else if (activeTrip.status === 'ARRIVED_AT_PICKUP') {
      origin = activeTrip.pickup.point;
      destination = activeTrip.dropoff.point;
    } else if (activeTrip.status === 'IN_PROGRESS') {
      origin = activeTrip.pickup.point;
      destination = activeTrip.dropoff.point;
      if (isMockMode && assignedDriver?.driverId) {
        // التأكد من بدء السيارة عند نقطة الانطلاق عند دخول مرحلة IN_PROGRESS
        syncSimulatedDriverPosition(assignedDriver.driverId, origin);
      }
    }

    void fetchRoute(origin, destination, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const sampled = samplePathPoints(res.points);
        const totalKm =
          res.distanceKm > 0
            ? res.distanceKm
            : calculateDistanceKm(origin, destination);
        const totalMin =
          res.durationMin > 0
            ? res.durationMin
            : activeTrip.estimatedDurationMin;

        setRoutePoints(res.points);
        setRouteFitKey(key);
        setSimPath(sampled);
        setLegTotalKm(totalKm);
        setLegTotalMin(totalMin);

        if (
          activeTrip.status === 'EN_ROUTE_TO_PICKUP' ||
          activeTrip.status === 'IN_PROGRESS'
        ) {
          setRemainingKm(Number(totalKm.toFixed(1)));
          setRemainingMin(totalMin);
          if (sampled.length >= 2) {
            setDriverHeadingDeg(calculateBearingDeg(sampled[0], sampled[1]));
          }
        } else {
          setRemainingKm(null);
          setRemainingMin(null);
        }
      })
      .catch(() => {
        // تجاهل الإلغاء الخارجي
      });

    return () => {
      controller.abort();
      clearSimTimer();
    };
  }, [
    activeTrip?.id,
    activeTrip?.status,
    activeTrip?.pickup.point.lat,
    activeTrip?.pickup.point.lng,
    activeTrip?.dropoff.point.lat,
    activeTrip?.dropoff.point.lng,
    assignedDriver?.driverId,
    isMockMode,
    syncSimulatedDriverPosition,
  ]);

  // تشغيل مؤقت محاكاة الحركة التلقائية في وضع mock فقط
  useEffect(() => {
    clearSimTimer();
    if (!canSimulateLeg || !simRunning || simArrived || !assignedDriver) {
      return;
    }
    if (simPath.length < 2) return;

    simTimerRef.current = window.setInterval(() => {
      if (
        activeTripStatusRef.current !== 'EN_ROUTE_TO_PICKUP' &&
        activeTripStatusRef.current !== 'IN_PROGRESS'
      ) {
        clearSimTimer();
        return;
      }
      const nextIndex = simStepRef.current + 1;
      if (nextIndex >= simPath.length) {
        clearSimTimer();
        setSimArrived(true);
        setRemainingKm(0);
        setRemainingMin(0);
        return;
      }

      const prevPoint = simPath[simStepRef.current];
      const nextPoint = simPath[nextIndex];
      simStepRef.current = nextIndex;

      if (calculateDistanceKm(prevPoint, nextPoint) >= 0.004) {
        setDriverHeadingDeg(calculateBearingDeg(prevPoint, nextPoint));
      }

      syncSimulatedDriverPosition(assignedDriver.driverId, nextPoint);

      const remaining = estimateRemainingMetrics(
        simPath,
        nextIndex,
        legTotalKm,
        legTotalMin,
      );
      setRemainingKm(remaining.distanceKm);
      setRemainingMin(remaining.durationMin);

      if (nextIndex >= simPath.length - 1) {
        clearSimTimer();
        setSimArrived(true);
      }
    }, SIM_STEP_INTERVAL_MS);

    return () => clearSimTimer();
  }, [
    canSimulateLeg,
    simRunning,
    simArrived,
    simPath,
    legTotalKm,
    legTotalMin,
    assignedDriver?.driverId,
    syncSimulatedDriverPosition,
  ]);

  const handleInstantArrive = () => {
    if (!isMockMode || !assignedDriver || !activeTrip) return;
    clearSimTimer();
    const target =
      activeTrip.status === 'IN_PROGRESS'
        ? activeTrip.dropoff.point
        : activeTrip.pickup.point;
    const prev = simPath[simStepRef.current] ?? assignedDriver.currentLocation ?? target;
    if (calculateDistanceKm(prev, target) >= 0.004) {
      setDriverHeadingDeg(calculateBearingDeg(prev, target));
    }
    simStepRef.current = Math.max(0, simPath.length - 1);
    syncSimulatedDriverPosition(assignedDriver.driverId, target);
    setRemainingKm(0);
    setRemainingMin(0);
    setSimArrived(true);
    setSimRunning(false);
  };

  if (!targetTrip) return null;

  // شاشة ملخص انتهاء الرحلة والتقييم
  if (isCompletedMode && completedTripSummary) {
    const alreadyRated =
      typeof completedTripSummary.driverRating === 'number' &&
      completedTripSummary.driverRating > 0;
    const finalFare =
      completedTripSummary.finalFareYer ?? completedTripSummary.estimatedFareYer;

    const handleSendRating = async () => {
      await submitRating(completedTripSummary.id, selectedRating);
    };

    return (
      <div className="flex min-h-[calc(100dvh-64px)] flex-col bg-[#F3F4F6] p-4 pb-24">
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
          <div className="bg-[#1E293B] px-5 py-6 text-center text-white">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#16A34A] text-white shadow-sm">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-bold">وصلت بالسلامة!</h1>
            <p className="mt-1 text-xs text-slate-300">تم إنهاء رحلتك بنجاح</p>
            <div className="mt-4 rounded-2xl bg-white/10 px-4 py-3">
              <p className="text-[11px] text-slate-300">الأجرة النهائية</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[#FACC15]">
                <span dir="ltr" className="tabular-nums">
                  {formatYER(finalFare)}
                </span>
              </p>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">المسافة</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  <span dir="ltr" className="tabular-nums">
                    {completedTripSummary.tripDistanceKm.toFixed(1)}
                  </span>{' '}
                  كم
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">المدة</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  <span dir="ltr" className="tabular-nums">
                    {completedTripSummary.actualDurationMin ??
                      completedTripSummary.estimatedDurationMin}
                  </span>{' '}
                  د
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">الدفع</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {completedTripSummary.paymentMethod === 'wallet' ? 'محفظة' : 'نقداً'}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#16A34A]" />
                <span className="text-slate-700">
                  {completedTripSummary.pickup.address}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#DC2626]" />
                <span className="text-slate-700">
                  {completedTripSummary.dropoff.address}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
              {alreadyRated ? (
                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-[#16A34A]">
                    تم إرسال تقييمك للسائق
                  </p>
                  <div className="flex items-center justify-center gap-1" dir="ltr">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`h-5 w-5 ${
                          n <= (completedTripSummary.driverRating ?? 0)
                            ? 'fill-[#FACC15] text-[#FACC15]'
                            : 'text-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-bold text-slate-900">
                    قيّم تجربتك مع السائق
                  </p>
                  <RatingStars
                    value={selectedRating}
                    onChange={setSelectedRating}
                    disabled={isSubmittingRating}
                  />
                  <button
                    type="button"
                    disabled={isSubmittingRating}
                    onClick={() => void handleSendRating()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FACC15] px-4 py-3 text-sm font-bold text-[#1E293B] transition hover:bg-yellow-300 disabled:opacity-60"
                  >
                    {isSubmittingRating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Star className="h-4 w-4" />
                    )}
                    <span>إرسال التقييم</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={dismissCompletedSummary}
              className="w-full rounded-xl bg-[#1E293B] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              العودة للرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canCancel =
    targetTrip.status === 'PENDING' ||
    targetTrip.status === 'EN_ROUTE_TO_PICKUP' ||
    targetTrip.status === 'ARRIVED_AT_PICKUP';

  const statusMeta =
    targetTrip.status === 'PENDING'
      ? {
          title: 'جاري البحث عن سائق قريب...',
          subtitle: 'سيظهر اسم السائق وبيانات السيارة فور قبول الطلب',
          headerBg: 'bg-[#1E293B]',
          accent: 'text-[#FACC15]',
        }
      : targetTrip.status === 'EN_ROUTE_TO_PICKUP'
        ? {
            title: 'السائق في طريقه إليك',
            subtitle: 'يرجى التواجد عند نقطة الانطلاق المحددة',
            headerBg: 'bg-[#1E293B]',
            accent: 'text-[#FACC15]',
          }
        : targetTrip.status === 'ARRIVED_AT_PICKUP'
          ? {
              title: 'السائق وصل لموقعك — بانتظارك',
              subtitle: 'تأكد من رقم اللوحة قبل الركوب',
              headerBg: 'bg-[#16A34A]',
              accent: 'text-white',
            }
          : {
              title: 'أنت في الطريق إلى وجهتك',
              subtitle: targetTrip.dropoff.address,
              headerBg: 'bg-[#1E293B]',
              accent: 'text-[#FACC15]',
            };

  const handleConfirmCancel = async () => {
    const ok = await cancelActiveTrip(cancelReason.trim() || 'إلغاء من الراكب');
    if (ok) {
      setShowCancelModal(false);
      setCancelReason('');
    }
  };

  return (
    <div className="relative h-[calc(100dvh-64px)] w-full overflow-hidden bg-slate-200">
      <SanaaMap
        driverLocation={assignedDriver?.currentLocation ?? null}
        driverHeadingDeg={driverHeadingDeg}
        hideDriverMarker={!assignedDriver?.currentLocation}
        pickupLocation={targetTrip.pickup.point}
        dropoffLocation={targetTrip.dropoff.point}
        routePoints={routePoints}
        routeFitKey={routeFitKey}
        fitPaddingTop={120}
        fitPaddingBottom={320}
        controlsPositionClass="left-3 top-28"
      />

      {/* شريط الحالة العلوي + أزرار محاكاة الحركة في وضع mock فقط */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-[460] space-y-2">
        <div
          className={`pointer-events-auto rounded-2xl px-4 py-3 text-white shadow-lg ${statusMeta.headerBg}`}
        >
          <div className="flex items-center gap-2.5">
            {targetTrip.status === 'PENDING' ? (
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FACC15] opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-[#FACC15]" />
              </span>
            ) : targetTrip.status === 'ARRIVED_AT_PICKUP' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-white" />
            ) : (
              <Navigation className={`h-5 w-5 shrink-0 ${statusMeta.accent}`} />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{statusMeta.title}</p>
              <p className="truncate text-[11px] text-white/80">
                {remainingKm !== null &&
                remainingMin !== null &&
                (targetTrip.status === 'EN_ROUTE_TO_PICKUP' ||
                  targetTrip.status === 'IN_PROGRESS')
                  ? simArrived
                    ? targetTrip.status === 'IN_PROGRESS'
                      ? 'وصلت السيارة قرب الوجهة'
                      : 'وصلت السيارة قرب نقطة الانطلاق'
                    : `المتبقي تقريباً: ${remainingKm.toFixed(1)} كم • ${remainingMin} د`
                  : statusMeta.subtitle}
              </p>
            </div>
          </div>
        </div>

        {canSimulateLeg ? (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-slate-700/70 bg-[#1E293B]/92 px-3 py-1.5 text-[11px] text-white shadow-md backdrop-blur-xs">
            <span className="font-semibold text-slate-300">محاكاة السيارة (mock)</span>
            <div className="flex items-center gap-1.5">
              {!simArrived ? (
                <button
                  type="button"
                  onClick={() => setSimRunning((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-700/90 px-2.5 py-1 font-bold text-white transition hover:bg-slate-600"
                >
                  {simRunning ? (
                    <>
                      <Pause className="h-3 w-3 text-[#FACC15]" />
                      <span>إيقاف</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 text-[#FACC15]" />
                      <span>استئناف</span>
                    </>
                  )}
                </button>
              ) : null}
              <button
                type="button"
                disabled={simArrived}
                onClick={handleInstantArrive}
                className="inline-flex items-center gap-1 rounded-xl bg-[#FACC15] px-2.5 py-1 font-bold text-[#1E293B] transition hover:bg-yellow-300 disabled:opacity-50"
              >
                <FastForward className="h-3 w-3" />
                <span>{simArrived ? 'تم الوصول' : 'وصول فوري'}</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* البطاقة السفلية لتفاصيل الرحلة والسائق */}
      <div className="absolute right-0 bottom-0 left-0 z-[460] rounded-t-3xl border-t border-slate-200 bg-white p-4 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />

        {/* بطاقة السائق المعيّن (بعد القبول فقط) */}
        {assignedDriver && targetTrip.status !== 'PENDING' ? (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1E293B] text-[#FACC15]">
                <Car className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {assignedDriver.fullName}
                  </p>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" />
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                    <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
                    <span dir="ltr" className="tabular-nums">
                      {assignedDriver.ratingAvg.toFixed(1)}
                    </span>
                  </span>
                  {assignedDriver.vehicle ? (
                    <>
                      <span>•</span>
                      <span className="truncate">
                        {assignedDriver.vehicle.brand} {assignedDriver.vehicle.model}{' '}
                        ({assignedDriver.vehicle.color})
                      </span>
                    </>
                  ) : null}
                </div>
                {assignedDriver.vehicle?.plateNumber ? (
                  <p className="mt-1 inline-block rounded-lg bg-[#1E293B] px-2 py-0.5 text-[11px] font-bold text-[#FACC15]">
                    {assignedDriver.vehicle.plateNumber}
                  </p>
                ) : null}
              </div>
            </div>

            {assignedDriver.driverPhone ? (
              <a
                href={`tel:${assignedDriver.driverPhone}`}
                aria-label="الاتصال بالسائق"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#16A34A] text-white shadow-sm transition hover:bg-green-700 active:scale-95"
              >
                <Phone className="h-5 w-5" />
              </a>
            ) : null}
          </div>
        ) : null}

        {/* ملخص المسار والسعر */}
        <div className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold text-slate-400">الانطلاق</p>
              <p className="truncate font-semibold text-slate-800">
                {targetTrip.pickup.address}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold text-slate-400">الوجهة</p>
              <p className="truncate font-semibold text-slate-800">
                {targetTrip.dropoff.address}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#1E293B] px-3.5 py-2.5 text-white">
          <div className="flex items-center gap-3 text-[11px] text-slate-200">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#FACC15]" />
              <span dir="ltr" className="tabular-nums">
                {remainingMin ?? targetTrip.estimatedDurationMin}
              </span>{' '}
              د
            </span>
            {remainingKm !== null ? (
              <>
                <span>•</span>
                <span>
                  <span dir="ltr" className="tabular-nums">
                    {remainingKm.toFixed(1)}
                  </span>{' '}
                  كم
                </span>
              </>
            ) : null}
            <span>•</span>
            <span>{CATEGORY_LABELS[targetTrip.requestedVehicleCategory]}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              {targetTrip.paymentMethod === 'wallet' ? (
                <Wallet className="h-3.5 w-3.5 text-[#FACC15]" />
              ) : (
                <CreditCard className="h-3.5 w-3.5 text-[#FACC15]" />
              )}
              {targetTrip.paymentMethod === 'wallet' ? 'محفظة' : 'نقداً'}
            </span>
          </div>
          <span dir="ltr" className="text-sm font-extrabold text-[#FACC15] tabular-nums">
            {formatYER(targetTrip.estimatedFareYer)}
          </span>
        </div>

        {activeTrip?.status === 'ARRIVED_AT_PICKUP' ? (
          boardedConfirmedTripIds[activeTrip.id] ? (
            <div
              role="status"
              className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-[#16A34A]/30 bg-green-50 px-4 py-3 text-sm font-bold text-[#166534]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>تم إبلاغ السائق بصعودك للسيارة — بانتظار بدء الرحلة</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={isUpdatingTrip}
              onClick={() => confirmPassengerBoarded(activeTrip.id)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-green-700 active:scale-[0.99] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>تأكيد الصعود للسيارة</span>
            </button>
          )
        ) : null}

        {canCancel ? (
          <button
            type="button"
            disabled={isUpdatingTrip}
            onClick={() => setShowCancelModal(true)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm font-bold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-60"
          >
            {isUpdatingTrip ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <X className="h-4 w-4" />
            )}
            <span>{targetTrip.status === 'PENDING' ? 'إلغاء الطلب' : 'إلغاء الرحلة'}</span>
          </button>
        ) : (
          <p className="mt-3 text-center text-[11px] font-medium text-slate-500">
            لا يمكن إلغاء الرحلة بعد بدئها لحماية الطرفين.
          </p>
        )}
      </div>

      {/* نافذة تأكيد الإلغاء وسبب اختياري */}
      {showCancelModal ? (
        <div className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-900/60 p-3 backdrop-blur-[2px] sm:items-center">
          <div
            dir="rtl"
            className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center gap-2.5 text-[#DC2626]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">تأكيد إلغاء الرحلة</h2>
                <p className="text-xs text-slate-500">اختر أو اكتب سبباً اختيارياً</p>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              {QUICK_CANCEL_REASONS.map((item) => {
                const selected = cancelReason === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCancelReason(item)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'border-[#1E293B] bg-[#1E293B] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="سبب الإلغاء (اختياري)"
              className="mb-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#1E293B]"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => setShowCancelModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => void handleConfirmCancel()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {isUpdatingTrip ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>تأكيد الإلغاء</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
