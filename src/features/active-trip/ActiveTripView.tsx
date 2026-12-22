import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Copy,
  FastForward,
  Flag,
  Loader2,
  MapPin,
  Pause,
  Phone,
  Play,
  Route,
  Wallet,
  X,
} from 'lucide-react';
import type { PricingRule, Trip } from '../../types';
import { estimateFareYER, useFormatYER } from '../../utils';
import { CancelTripModal } from './CancelTripModal';

export interface ActiveTripViewProps {
  trip: Trip;
  pricingRule: PricingRule | null;
  routeDistanceKm: number | null;
  routeDurationMin: number | null;
  routeSource: 'osrm' | 'fallback' | null;
  isRouting: boolean;
  isMockMode: boolean;
  isUpdatingTrip: boolean;
  isSimulating: boolean;
  simulatedSpeedKmh: number;
  remainingDistanceKm: number | null;
  traveledDistanceKm: number;
  hasSimulationControls: boolean;
  locationNotice: string | null;
  hasTileError?: boolean;
  onReloadMap?: () => void;
  passengerBoardedConfirmed?: boolean;
  error: string | null;
  onClearError: () => void;
  onToggleSimulation: () => void;
  onSkipToTarget: () => void;
  onMarkArrived: () => Promise<boolean>;
  onStartTrip: () => Promise<boolean>;
  onCancelTrip: (reason: string) => Promise<boolean>;
  onCompleteTrip: (
    actualDistanceKm: number,
    actualDurationMin: number,
  ) => Promise<boolean>;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getElapsedSeconds(isoStart: string | null | undefined, nowMs: number): number {
  if (!isoStart) return 0;
  const startMs = Date.parse(isoStart);
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

export function ActiveTripView({
  trip,
  pricingRule,
  routeDistanceKm,
  routeDurationMin,
  routeSource,
  isRouting,
  isMockMode,
  isUpdatingTrip,
  isSimulating,
  simulatedSpeedKmh,
  remainingDistanceKm,
  traveledDistanceKm,
  hasSimulationControls,
  locationNotice,
  hasTileError = false,
  onReloadMap,
  passengerBoardedConfirmed = false,
  error,
  onClearError,
  onToggleSimulation,
  onSkipToTarget,
  onMarkArrived,
  onStartTrip,
  onCancelTrip,
  onCompleteTrip,
}: ActiveTripViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isFinishConfirmOpen, setIsFinishConfirmOpen] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<string | null>(null);
  const formatMoney = useFormatYER();

  // مؤقت حي لحساب مدة الانتظار أو مدة الرحلة الفعلية
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // تنظيف رسائل الاتصال عند تغير حالة الرحلة
  useEffect(() => {
    setContactFeedback(null);
    setIsFinishConfirmOpen(false);
  }, [trip.id, trip.status]);

  const phone = trip.passengerPhoneSnapshot?.trim() ?? '';
  const isCash = trip.paymentMethod === 'cash';

  const waitElapsedSec =
    trip.status === 'ARRIVED_AT_PICKUP'
      ? getElapsedSeconds(trip.arrivedAt, nowMs)
      : 0;

  const tripElapsedSec =
    trip.status === 'IN_PROGRESS'
      ? getElapsedSeconds(trip.startedAt, nowMs)
      : 0;

  const actualDurationMinForFare = Math.max(1, Math.round(tripElapsedSec / 60));

  // المسافة الفعلية المعتمدة عند الإنهاء:
  // ملاحظة مهمة: استبدال المسافة الافتراضية بطول المسار المرجعي للرحلات القصيرة جداً (<= 0.05 كم)
  // مسموح في وضع التجربة (mock) فقط، أما في وضع supabase الإنتاجي فلا تُستبدل المسافة الفعلية
  // تلقائياً بطول المسار بل تُرسل كما هي لتُراجَع وتُعتمد عبر السيرفر.
  const effectiveDistanceKm =
    traveledDistanceKm > 0.05 || !isMockMode
      ? Number(traveledDistanceKm.toFixed(2))
      : routeDistanceKm ?? trip.tripDistanceKm;

  const liveEstimatedFareYer =
    trip.status === 'IN_PROGRESS' && pricingRule
      ? estimateFareYER(effectiveDistanceKm, actualDurationMinForFare, pricingRule)
      : trip.estimatedFareYer;

  const pickupRemainingKm =
    remainingDistanceKm ?? routeDistanceKm ?? trip.pickupDistanceKm ?? 0;

  const handleCopyPhone = async () => {
    if (!phone) {
      setContactFeedback('لا يتوفر رقم هاتف للعميل في هذا الطلب.');
      return;
    }
    try {
      await navigator.clipboard.writeText(phone);
      setContactFeedback(`تم نسخ الرقم: ${phone}`);
    } catch {
      setContactFeedback(`رقم العميل: ${phone}`);
    }
  };

  const handleConfirmFinish = async () => {
    if (isUpdatingTrip) return;
    const ok = await onCompleteTrip(effectiveDistanceKm, actualDurationMinForFare);
    if (ok) {
      setIsFinishConfirmOpen(false);
    }
  };

  const renderSimulationBar = () => {
    if (!isMockMode || !hasSimulationControls) return null;
    if (trip.status !== 'EN_ROUTE_TO_PICKUP' && trip.status !== 'IN_PROGRESS') {
      return null;
    }

    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-soft-surface p-1.5">
        <button
          type="button"
          onClick={onToggleSimulation}
          className={`flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
            isSimulating
              ? 'bg-navy-dark text-taxi-yellow'
              : 'bg-white text-navy-dark border border-slate-200 hover:bg-slate-50'
          }`}
        >
          {isSimulating ? <Pause size={14} /> : <Play size={14} />}
          <span>{isSimulating ? 'إيقاف المحاكاة' : 'محاكاة الحركة'}</span>
        </button>

        <button
          type="button"
          onClick={onSkipToTarget}
          className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-navy-dark hover:bg-slate-50"
        >
          <FastForward size={14} />
          <span>تخطي للوصول</span>
        </button>
      </div>
    );
  };

  const renderContactButton = () => {
    if (!phone) {
      return (
        <button
          type="button"
          onClick={() => setContactFeedback('لا يتوفر رقم هاتف للعميل في هذا الطلب.')}
          className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-action-green px-3 py-2 text-xs font-extrabold text-white transition-transform active:scale-[0.98]"
        >
          <Phone size={15} />
          <span>التواصل مع العميل</span>
        </button>
      );
    }

    return (
      <div className="flex flex-1 items-center gap-1.5">
        <a
          href={`tel:${phone}`}
          className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-action-green px-3 py-2 text-xs font-extrabold text-white transition-transform active:scale-[0.98]"
        >
          <Phone size={15} />
          <span>التواصل مع العميل</span>
        </a>
        <button
          type="button"
          onClick={() => void handleCopyPhone()}
          aria-label="نسخ رقم العميل"
          className="flex h-[46px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-green-200 bg-green-50 text-action-green hover:bg-green-100"
        >
          <Copy size={15} />
        </button>
      </div>
    );
  };

  return (
    <>
      {/* الشريط العلوي العائم */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[460] space-y-2">
        {trip.status === 'EN_ROUTE_TO_PICKUP' && (
          <div className="pointer-events-auto rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-green-50 text-action-green">
                  <MapPin size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-action-green">
                    إلى موقع العميل
                  </p>
                  <p className="truncate text-sm font-bold text-navy-dark">
                    {trip.pickup.address}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-left">
                <p className="text-[10px] font-medium text-slate-500">المتبقي</p>
                <p className="text-sm font-extrabold text-navy-dark tabular-nums">
                  {isRouting ? '...' : `${pickupRemainingKm.toFixed(1)} كم`}
                </p>
              </div>
            </div>
          </div>
        )}

        {trip.status === 'ARRIVED_AT_PICKUP' && (
          <div className="pointer-events-auto rounded-2xl border border-amber-200 bg-amber-50/95 px-3.5 py-2.5 shadow-md backdrop-blur-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-navy-dark">
                  وصلت لموقع العميل
                </p>
                <p className="mt-0.5 text-xs font-medium text-slate-700">
                  بانتظار صعود الراكب
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-center border border-amber-200">
                <p className="text-[10px] font-medium text-slate-500">الانتظار</p>
                <p className="text-sm font-extrabold text-navy-dark tabular-nums">
                  <span dir="ltr">{formatClock(waitElapsedSec)}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {trip.status === 'IN_PROGRESS' && (
          <div className="pointer-events-auto rounded-2xl bg-navy-dark px-3.5 py-2.5 text-white shadow-md">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-700 text-taxi-yellow">
                  <Flag size={15} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-taxi-yellow">
                    الرحلة قيد التنفيذ
                  </p>
                  <p className="truncate text-sm font-bold text-white">
                    {trip.dropoff.address}
                  </p>
                </div>
              </div>
              {routeSource && (
                <span className="shrink-0 text-[10px] font-medium text-slate-300">
                  {routeSource === 'osrm' ? 'OSRM' : 'تقديري'}
                </span>
              )}
            </div>
          </div>
        )}

        {(error || locationNotice || contactFeedback) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] font-medium shadow-xs backdrop-blur-xs ${
              error
                ? 'border-red-200 bg-red-50/95 text-danger-red'
                : 'border-amber-200 bg-amber-50/95 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-1.5 min-w-0">
              {error && <AlertTriangle size={14} className="mt-0.5 shrink-0" />}
              <span className="leading-relaxed">
                {error ?? contactFeedback ?? locationNotice}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!error && !contactFeedback && hasTileError && onReloadMap && (
                <button
                  type="button"
                  onClick={onReloadMap}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-navy-dark px-2.5 py-1 text-[10px] font-bold text-white hover:bg-slate-800"
                >
                  إعادة تحميل الخريطة
                </button>
              )}
              {(error || contactFeedback) && (
                <button
                  type="button"
                  aria-label="إغلاق التنبيه"
                  onClick={() => {
                    if (error) onClearError();
                    if (contactFeedback) setContactFeedback(null);
                  }}
                  className="shrink-0 p-0.5"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* البطاقة السفلية حسب المرحلة */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[460]">
        <div className="pointer-events-auto rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-xs space-y-2.5">
          {trip.status === 'EN_ROUTE_TO_PICKUP' && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-soft-surface px-2.5 py-2">
                  <p className="text-[10px] font-medium text-slate-500">
                    السرعة الحالية
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-navy-dark tabular-nums">
                    {simulatedSpeedKmh} كم/س
                  </p>
                </div>
                <div className="rounded-xl bg-soft-surface px-2.5 py-2">
                  <p className="text-[10px] font-medium text-slate-500">
                    الوقت المتوقع
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-navy-dark tabular-nums">
                    {isRouting
                      ? '...'
                      : `${routeDurationMin ?? trip.pickupEtaMin ?? 1} د`}
                  </p>
                </div>
              </div>

              {renderSimulationBar()}

              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => void onMarkArrived()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-taxi-yellow px-4 py-2.5 text-sm font-extrabold text-navy-dark shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {isUpdatingTrip && <Loader2 size={16} className="animate-spin" />}
                <span>وصلت لموقع العميل</span>
              </button>

              <div className="flex items-center gap-2">
                {renderContactButton()}
                <button
                  type="button"
                  disabled={isUpdatingTrip}
                  onClick={() => setIsCancelOpen(true)}
                  className="flex min-h-[46px] shrink-0 items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-extrabold text-danger-red hover:bg-red-50 disabled:opacity-60"
                >
                  إلغاء الرحلة
                </button>
              </div>
            </>
          )}

          {trip.status === 'ARRIVED_AT_PICKUP' && (
            <>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-soft-surface px-3 py-2 text-xs">
                <span className="font-medium text-slate-600">العميل</span>
                <span className="font-bold text-navy-dark">
                  {trip.passengerNameSnapshot ?? 'راكب'}
                </span>
              </div>

              {passengerBoardedConfirmed && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-green-300 bg-green-50 px-3 py-2.5 text-xs font-bold text-[#166534]"
                >
                  <CheckCircle2 size={16} className="shrink-0 text-action-green" />
                  <span>
                    أكّد الراكب صعوده إلى السيارة — يمكنك بدء الرحلة الآن.
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => void onStartTrip()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-taxi-yellow px-4 py-2.5 text-sm font-extrabold text-navy-dark shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {isUpdatingTrip && <Loader2 size={16} className="animate-spin" />}
                <span>بدء الرحلة</span>
              </button>

              <div className="flex items-center gap-2">
                {renderContactButton()}
                <button
                  type="button"
                  disabled={isUpdatingTrip}
                  onClick={() => setIsCancelOpen(true)}
                  className="flex min-h-[46px] shrink-0 items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-extrabold text-danger-red hover:bg-red-50 disabled:opacity-60"
                >
                  إلغاء الرحلة
                </button>
              </div>
            </>
          )}

          {trip.status === 'IN_PROGRESS' && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-soft-surface px-2 py-2">
                  <p className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                    <Route size={11} />
                    المسافة
                  </p>
                  <p className="mt-0.5 text-xs font-extrabold text-navy-dark tabular-nums">
                    {effectiveDistanceKm.toFixed(1)} كم
                  </p>
                </div>

                <div className="rounded-xl bg-soft-surface px-2 py-2">
                  <p className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                    <Clock size={11} />
                    المستغرق
                  </p>
                  <p className="mt-0.5 text-xs font-extrabold text-navy-dark tabular-nums">
                    <span dir="ltr">{formatClock(tripElapsedSec)}</span>
                  </p>
                </div>

                <div className="rounded-xl bg-soft-surface px-2 py-2">
                  <p className="text-[10px] font-medium text-slate-500">
                    الأجرة الحالية
                  </p>
                  <p className="mt-0.5 text-xs font-extrabold text-navy-dark">
                    <span dir="ltr" className="tabular-nums whitespace-nowrap">
                      {formatMoney(liveEstimatedFareYer)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs px-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                  {isCash ? (
                    <Banknote size={15} className="text-action-green" />
                  ) : (
                    <Wallet size={15} className="text-navy-dark" />
                  )}
                  الدفع: {isCash ? 'نقداً' : 'محفظة'}
                </span>
                {simulatedSpeedKmh > 0 && (
                  <span className="font-semibold text-slate-500 tabular-nums">
                    {simulatedSpeedKmh} كم/س
                  </span>
                )}
              </div>

              {renderSimulationBar()}

              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => setIsFinishConfirmOpen(true)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-taxi-yellow px-4 py-2.5 text-sm font-extrabold text-navy-dark shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {isUpdatingTrip && <Loader2 size={16} className="animate-spin" />}
                <span>إنهاء الرحلة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* نافذة تأكيد الإلغاء مع اختيار السبب */}
      <CancelTripModal
        isOpen={isCancelOpen}
        isSubmitting={isUpdatingTrip}
        onClose={() => setIsCancelOpen(false)}
        onConfirm={onCancelTrip}
      />

      {/* تأكيد سريع قبل إنهاء الرحلة لمنع الضغط الخاطئ أثناء القيادة */}
      {isFinishConfirmOpen && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-slate-900/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="finish-trip-confirm-title"
          onClick={() => {
            if (!isUpdatingTrip) setIsFinishConfirmOpen(false);
          }}
        >
          <div
            className="w-full rounded-t-3xl bg-white px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300" />
            <div>
              <h2
                id="finish-trip-confirm-title"
                className="text-base font-extrabold text-navy-dark"
              >
                تأكيد إنهاء الرحلة
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                سيتم اعتماد المسافة والمدة الفعلية وحساب الأجرة النهائية والعمولة الآن.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-soft-surface p-3 text-center text-xs">
              <div>
                <p className="text-slate-500">المسافة</p>
                <p className="mt-1 font-extrabold text-navy-dark tabular-nums">
                  {effectiveDistanceKm.toFixed(1)} كم
                </p>
              </div>
              <div>
                <p className="text-slate-500">المدة</p>
                <p className="mt-1 font-extrabold text-navy-dark tabular-nums">
                  {actualDurationMinForFare} د
                </p>
              </div>
              <div>
                <p className="text-slate-500">التقديرية</p>
                <p className="mt-1 font-extrabold text-navy-dark">
                  <span dir="ltr" className="tabular-nums">
                    {formatMoney(liveEstimatedFareYer)}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => void handleConfirmFinish()}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-taxi-yellow px-4 py-2.5 text-sm font-extrabold text-navy-dark disabled:opacity-60"
              >
                {isUpdatingTrip ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>جارٍ الإنهاء...</span>
                  </>
                ) : (
                  'نعم، إنهاء الرحلة'
                )}
              </button>
              <button
                type="button"
                disabled={isUpdatingTrip}
                onClick={() => setIsFinishConfirmOpen(false)}
                className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-navy-dark hover:bg-slate-50"
              >
                متابعة الرحلة
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
