import { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Loader2,
  MapPin,
  Navigation,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { REQUEST_TIMEOUT_SEC } from '../../store';
import type { Trip } from '../../types';
import { useFormatYER } from '../../utils';

export interface RideRequestModalProps {
  request: Trip;
  countdownSec: number;
  isHandling: boolean;
  isDemoMode?: boolean;
  onTickCountdown: (nextSeconds: number) => void;
  onAccept: () => Promise<boolean>;
  onReject: (reason: 'manual' | 'timeout') => Promise<void>;
}

export function RideRequestModal({
  request,
  countdownSec,
  isHandling,
  isDemoMode = false,
  onTickCountdown,
  onAccept,
  onReject,
}: RideRequestModalProps) {
  const [showLocationPreview, setShowLocationPreview] = useState(false);
  const [pendingAction, setPendingAction] = useState<'accept' | 'reject' | null>(null);
  const formatMoney = useFormatYER();

  // مراجع لمنع التكرار أو التداخل بين القبول اليدوي والرفض التلقائي عند انتهاء المؤقت
  const remainingRef = useRef<number>(REQUEST_TIMEOUT_SEC);
  const hasActedRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const onRejectRef = useRef(onReject);
  const onTickRef = useRef(onTickCountdown);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onRejectRef.current = onReject;
  }, [onReject]);

  useEffect(() => {
    onTickRef.current = onTickCountdown;
  }, [onTickCountdown]);

  // إعادة ضبط الحالة والمؤقت عند وصول طلب جديد مختلف
  useEffect(() => {
    remainingRef.current = REQUEST_TIMEOUT_SEC;
    hasActedRef.current = false;
    setPendingAction(null);
    setShowLocationPreview(false);
    onTickRef.current(REQUEST_TIMEOUT_SEC);
  }, [request.id]);

  // مؤقت تنازلي 15 ثانية مع تنظيف كامل للـ interval ومنع تسرب الذاكرة
  useEffect(() => {
    if (isHandling || pendingAction !== null || hasActedRef.current) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      if (hasActedRef.current) {
        window.clearInterval(intervalId);
        return;
      }

      const next = Math.max(0, remainingRef.current - 1);
      remainingRef.current = next;
      onTickRef.current(next);

      if (next === 0) {
        hasActedRef.current = true;
        window.clearInterval(intervalId);
        setPendingAction('reject');
        void Promise.resolve(onRejectRef.current('timeout'))
          .catch(() => {
            if (isMountedRef.current) {
              hasActedRef.current = false;
              setPendingAction(null);
            }
          })
          .finally(() => {
            if (isMountedRef.current) {
              setPendingAction(null);
            }
          });
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [request.id, isHandling, pendingAction]);

  const handleAccept = async () => {
    if (isHandling || pendingAction !== null || hasActedRef.current) return;
    hasActedRef.current = true;
    setPendingAction('accept');
    try {
      const accepted = await onAccept();
      if (!accepted && isMountedRef.current) {
        // إذا فشل القبول وما زالت النافذة مفتوحة، نعيد تفعيل الأزرار والمؤقت
        hasActedRef.current = false;
        setPendingAction(null);
      }
    } catch {
      if (isMountedRef.current) {
        hasActedRef.current = false;
        setPendingAction(null);
      }
    }
  };

  const handleReject = async () => {
    if (isHandling || pendingAction !== null || hasActedRef.current) return;
    hasActedRef.current = true;
    setPendingAction('reject');
    try {
      await onReject('manual');
    } catch {
      if (isMountedRef.current) {
        hasActedRef.current = false;
        setPendingAction(null);
      }
    }
  };

  const isBusy = isHandling || pendingAction !== null;
  const safeCountdown = Math.max(0, Math.min(REQUEST_TIMEOUT_SEC, countdownSec));
  const progressPercent = (safeCountdown / REQUEST_TIMEOUT_SEC) * 100;
  const isUrgent = safeCountdown <= 5;
  const isCash = request.paymentMethod === 'cash';

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ride-request-title"
    >
      {/* خلفية معتمة مع رسم خريطة ضبابي محلي */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-navy-dark/80 backdrop-blur-[3px]"
      >
        <svg
          viewBox="0 0 400 800"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full opacity-25"
        >
          <path
            d="M0 140 L400 220 M0 320 L400 260 M0 500 L400 420 M90 0 L130 800 M260 0 L220 800 M340 0 L390 800"
            stroke="#94A3B8"
            strokeWidth="10"
            fill="none"
          />
          <path
            d="M0 220 L400 110 M175 0 L195 800 M0 410 L400 470"
            stroke="#FACC15"
            strokeWidth="4"
            strokeDasharray="10 10"
            fill="none"
          />
          <circle cx="205" cy="240" r="14" fill="#FACC15" />
          <circle cx="205" cy="240" r="34" fill="#FACC15" fillOpacity="0.2" />
        </svg>
      </div>

      {/* بطاقة الطلب السفلية */}
      <div className="relative z-10 w-full max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-white shadow-2xl pb-[env(safe-area-inset-bottom)]">
        {/* شريط التقدم للمؤقت التنازلي */}
        <div className="h-1.5 w-full bg-slate-100" aria-hidden="true">
          <div
            className={`h-full transition-all duration-1000 ease-linear ${
              isUrgent ? 'bg-danger-red' : 'bg-taxi-yellow'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="space-y-4 px-5 pt-4 pb-5">
          {/* 1. رأس البطاقة: الجرس الأصفر + العنوان + المؤقت */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-taxi-yellow text-navy-dark shadow-xs">
                <BellRing size={24} strokeWidth={2.2} />
              </div>
              <div>
                <h2
                  id="ride-request-title"
                  className="text-lg font-extrabold text-navy-dark leading-tight"
                >
                  طلب جديد
                </h2>
                {isDemoMode && (
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    طلب تجريبي
                  </p>
                )}
              </div>
            </div>

            <div
              aria-live="polite"
              aria-label={`الوقت المتبقي ${safeCountdown} ثانية`}
              className={`flex h-12 min-w-[56px] items-center justify-center rounded-2xl border px-3 text-lg font-extrabold tabular-nums ${
                isUrgent
                  ? 'border-red-200 bg-red-50 text-danger-red'
                  : 'border-slate-200 bg-soft-surface text-navy-dark'
              }`}
            >
              <span dir="ltr">{safeCountdown}s</span>
            </div>
          </div>

          {/* اسم العميل */}
          <div className="flex items-center gap-2.5 rounded-xl bg-soft-surface px-3.5 py-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-navy-dark">
              <User size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">العميل</p>
              <p className="truncate text-sm font-bold text-navy-dark">
                {request.passengerNameSnapshot ?? 'راكب'}
              </p>
            </div>
          </div>

          {/* مسار الرحلة: الانطلاق والوجهة */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-green-50 text-action-green">
                <MapPin size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">
                  نقطة الانطلاق
                </p>
                <p className="text-sm font-bold text-navy-dark">
                  {request.pickup.address}
                </p>
                {request.pickup.landmark && (
                  <p className="text-xs text-slate-500">
                    {request.pickup.landmark}
                  </p>
                )}
              </div>
            </div>

            <div className="border-t border-slate-100" />

            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-danger-red">
                <Flag size={15} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">الوجهة</p>
                <p className="text-sm font-bold text-navy-dark">
                  {request.dropoff.address}
                </p>
                {request.dropoff.landmark && (
                  <p className="text-xs text-slate-500">
                    {request.dropoff.landmark}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* فصل واضح بين مسافة الوصول للعميل ومسافة الرحلة */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-soft-surface px-3 py-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-500">
                مسافة الوصول للعميل
              </p>
              <p className="mt-1 text-sm font-extrabold text-navy-dark tabular-nums">
                {request.pickupDistanceKm !== null
                  ? `${request.pickupDistanceKm.toFixed(1)} كم`
                  : 'غير محددة'}
              </p>
              {request.pickupEtaMin !== null && (
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  نحو {request.pickupEtaMin} د
                </p>
              )}
            </div>

            <div className="rounded-xl bg-soft-surface px-3 py-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-500">
                مسافة الرحلة
              </p>
              <p className="mt-1 text-sm font-extrabold text-navy-dark tabular-nums">
                {request.tripDistanceKm.toFixed(1)} كم
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                نحو {request.estimatedDurationMin} د
              </p>
            </div>
          </div>

          {/* الأجرة التقديرية وطريقة الدفع */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                الأجرة التقديرية
              </p>
              <p className="mt-0.5 text-lg font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatMoney(request.estimatedFareYer)}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-soft-surface px-3 py-2 text-navy-dark">
              {isCash ? (
                <Banknote size={18} className="text-action-green" />
              ) : (
                <Wallet size={18} className="text-navy-dark" />
              )}
              <span className="text-xs font-bold">
                {isCash ? 'نقداً' : 'محفظة'}
              </span>
            </div>
          </div>

          {/* أزرار قبول / رفض */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleAccept()}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-action-green px-4 py-3 text-sm font-extrabold text-white shadow-sm transition-transform duration-150 hover:brightness-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-green focus-visible:ring-offset-2"
            >
              {pendingAction === 'accept' ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>جارٍ القبول...</span>
                </>
              ) : (
                <>
                  <Check size={18} strokeWidth={2.5} />
                  <span>قبول</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleReject()}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-danger-red px-4 py-3 text-sm font-extrabold text-white shadow-sm transition-transform duration-150 hover:brightness-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger-red focus-visible:ring-offset-2"
            >
              {pendingAction === 'reject' ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>جارٍ الرفض...</span>
                </>
              ) : (
                <>
                  <X size={18} strokeWidth={2.5} />
                  <span>رفض</span>
                </>
              )}
            </button>
          </div>

          {/* زر معاينة الموقع */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowLocationPreview((prev) => !prev)}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-navy-dark transition-colors hover:bg-slate-50"
            >
              <Navigation size={15} />
              معاينة الموقع
              {showLocationPreview ? (
                <ChevronUp size={15} />
              ) : (
                <ChevronDown size={15} />
              )}
            </button>

            {showLocationPreview && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-soft-surface px-3.5 py-3 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-navy-dark">
                  {request.pickup.address}
                </p>
                {request.pickup.landmark && (
                  <p>المعلم: {request.pickup.landmark}</p>
                )}
                <p className="text-slate-600">
                  الإحداثيات:{' '}
                  <span dir="ltr" className="font-semibold tabular-nums">
                    {request.pickup.point.lat.toFixed(5)},{' '}
                    {request.pickup.point.lng.toFixed(5)}
                  </span>
                </p>
                <p className="pt-1 text-[11px] text-slate-500">
                  يمكنك متابعة الموقع والمسار مباشرة عبر تبويب «الخريطة».
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
