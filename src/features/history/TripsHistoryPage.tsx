import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flag,
  History,
  MapPin,
  Route,
  Star,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useDriverStore } from '../../store';
import type { Trip } from '../../types';
import { useFormatYER } from '../../utils';

export interface TripsHistoryPageProps {
  onBack?: () => void;
}

type HistoryFilter = 'ALL' | 'COMPLETED' | 'CANCELLED';

const FILTER_OPTIONS: Array<{ id: HistoryFilter; label: string }> = [
  { id: 'ALL', label: 'الكل' },
  { id: 'COMPLETED', label: 'مكتملة' },
  { id: 'CANCELLED', label: 'ملغاة' },
];

function formatDateTime(
  isoDate: string | null | undefined,
  useEasternArabicDigits: boolean,
): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  const locale = useEasternArabicDigits ? 'ar-YE' : 'ar-YE-u-nu-latn';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function TripsHistoryPage({ onBack }: TripsHistoryPageProps) {
  const trips = useDriverStore((s) => s.trips);
  const useEasternArabicDigits = useDriverStore((s) => s.useEasternArabicDigits);

  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);

  const historyTrips = useMemo(() => {
    const finalized = trips
      .filter((t) => t.status === 'COMPLETED' || t.status === 'CANCELLED')
      .sort((a, b) => {
        const aTime = Date.parse(a.completedAt ?? a.cancelledAt ?? a.requestedAt);
        const bTime = Date.parse(b.completedAt ?? b.cancelledAt ?? b.requestedAt);
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      });

    if (filter === 'ALL') return finalized;
    return finalized.filter((t) => t.status === filter);
  }, [filter, trips]);

  const counts = useMemo(() => {
    let completed = 0;
    let cancelled = 0;
    for (const t of trips) {
      if (t.status === 'COMPLETED') completed += 1;
      if (t.status === 'CANCELLED') cancelled += 1;
    }
    return { all: completed + cancelled, completed, cancelled };
  }, [trips]);

  const formatAmount = useFormatYER();

  return (
    <div className="space-y-4">
      {/* الترويسة */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع إلى المزيد"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-dark hover:bg-slate-50 active:scale-95"
            >
              <ArrowRight size={18} />
            </button>
          )}
          <div>
            <h2 className="text-lg font-extrabold text-navy-dark">
              الرحلات السابقة
            </h2>
            <p className="text-xs text-slate-500">
              سجل الرحلات المكتملة والملغاة وتفاصيلها المالية
            </p>
          </div>
        </div>
      </div>

      {/* الفلاتر */}
      <div
        role="tablist"
        aria-label="تصفية الرحلات"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5"
      >
        {FILTER_OPTIONS.map((option) => {
          const isActive = filter === option.id;
          const count =
            option.id === 'ALL'
              ? counts.all
              : option.id === 'COMPLETED'
                ? counts.completed
                : counts.cancelled;

          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(option.id)}
              className={`min-h-[40px] rounded-xl px-2 py-2 text-xs font-bold transition-colors ${
                isActive
                  ? 'bg-navy-dark text-white shadow-xs'
                  : 'text-slate-600 hover:bg-soft-surface hover:text-navy-dark'
              }`}
            >
              {option.label}{' '}
              <span
                className={`tabular-nums ${
                  isActive ? 'text-taxi-yellow' : 'text-slate-400'
                }`}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* قائمة الرحلات */}
      {historyTrips.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-soft-surface text-slate-400">
            <History size={28} />
          </div>
          <h3 className="mt-4 text-sm font-extrabold text-navy-dark">
            لا توجد رحلات في هذا القسم
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            {filter === 'CANCELLED'
              ? 'لم تقم بإلغاء أي رحلات حتى الآن.'
              : filter === 'COMPLETED'
                ? 'ستظهر هنا رحلاتك المكتملة مع صافي الأرباح فور إنهائها.'
                : 'سجل رحلاتك فارغ حالياً. اتصل وابدأ استقبال الطلبات.'}
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {historyTrips.map((trip) => {
            const isCompleted = trip.status === 'COMPLETED';
            const isCash = trip.paymentMethod === 'cash';
            const durationMin =
              trip.actualDurationMin ?? trip.estimatedDurationMin;
            const dateIso =
              trip.completedAt ?? trip.cancelledAt ?? trip.requestedAt;

            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => setSelectedTrip(trip)}
                className="block w-full rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-xs transition-colors hover:border-slate-300 active:scale-[0.99]"
              >
                {/* الصف العلوي: التاريخ والشارة */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 tabular-nums">
                    <CalendarClock size={13} className="shrink-0" />
                    {formatDateTime(dateIso, useEasternArabicDigits)}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      isCompleted
                        ? 'bg-green-50 text-action-green'
                        : 'bg-red-50 text-danger-red'
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 size={12} />
                    ) : (
                      <XCircle size={12} />
                    )}
                    {isCompleted ? 'مكتملة' : 'ملغاة'}
                  </span>
                </div>

                {/* مسار الرحلة */}
                <div className="mt-3 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <MapPin
                      size={15}
                      className="mt-0.5 shrink-0 text-action-green"
                    />
                    <p className="truncate text-xs font-bold text-navy-dark">
                      {trip.pickup.address}
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Flag
                      size={14}
                      className="mt-0.5 shrink-0 text-danger-red"
                    />
                    <p className="truncate text-xs font-bold text-navy-dark">
                      {trip.dropoff.address}
                    </p>
                  </div>
                </div>

                {/* التفاصيل الرقمية */}
                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Route size={12} className="text-slate-400" />
                      {trip.tripDistanceKm.toFixed(1)} كم
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock size={12} className="text-slate-400" />
                      {durationMin} د
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {isCash ? (
                        <Banknote size={12} className="text-action-green" />
                      ) : (
                        <Wallet size={12} className="text-navy-dark" />
                      )}
                      {isCash ? 'نقداً' : 'محفظة'}
                    </span>
                  </div>

                  {isCompleted ? (
                    <div className="shrink-0 text-left">
                      <p className="text-[10px] font-medium text-slate-400">
                        صافي الربح
                      </p>
                      <p className="text-sm font-extrabold text-action-green">
                        <span dir="ltr" className="tabular-nums whitespace-nowrap">
                          {formatAmount(
                            trip.driverEarningYer ?? trip.estimatedFareYer,
                          )}
                        </span>
                      </p>
                    </div>
                  ) : (
                    <p className="max-w-[140px] truncate text-[11px] font-semibold text-danger-red">
                      {trip.cancelReason ?? 'أُلغيت الرحلة'}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* نافذة تفاصيل الرحلة المالية السفلية */}
      {selectedTrip && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-slate-900/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-detail-sheet-title"
          onClick={() => setSelectedTrip(null)}
        >
          <div
            className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="trip-detail-sheet-title"
                  className="text-base font-extrabold text-navy-dark"
                >
                  تفاصيل الرحلة
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {formatDateTime(
                    selectedTrip.completedAt ??
                      selectedTrip.cancelledAt ??
                      selectedTrip.requestedAt,
                    useEasternArabicDigits,
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrip(null)}
                aria-label="إغلاق التفاصيل"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-navy-dark"
              >
                <X size={20} />
              </button>
            </div>

            {/* الحالة والراكب */}
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-soft-surface px-3.5 py-3">
              <div className="flex items-center gap-2 text-xs font-bold text-navy-dark">
                <User size={15} className="text-slate-500" />
                <span>{selectedTrip.passengerNameSnapshot ?? 'راكب'}</span>
              </div>
              <div className="flex items-center gap-2">
                {selectedTrip.passengerRating != null && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-navy-dark tabular-nums">
                    <Star
                      size={13}
                      className="fill-taxi-yellow text-taxi-yellow"
                    />
                    {selectedTrip.passengerRating}
                  </span>
                )}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    selectedTrip.status === 'COMPLETED'
                      ? 'bg-green-100 text-action-green'
                      : 'bg-red-100 text-danger-red'
                  }`}
                >
                  {selectedTrip.status === 'COMPLETED' ? 'مكتملة' : 'ملغاة'}
                </span>
              </div>
            </div>

            {/* المسار */}
            <div className="space-y-2.5 rounded-2xl border border-slate-200 p-3.5">
              <div className="flex items-start gap-2.5">
                <MapPin
                  size={16}
                  className="mt-0.5 shrink-0 text-action-green"
                />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">نقطة الانطلاق</p>
                  <p className="text-xs font-bold text-navy-dark">
                    {selectedTrip.pickup.address}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Flag size={15} className="mt-0.5 shrink-0 text-danger-red" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">الوجهة</p>
                  <p className="text-xs font-bold text-navy-dark">
                    {selectedTrip.dropoff.address}
                  </p>
                </div>
              </div>
            </div>

            {/* المسافة والمدة والدفع */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-soft-surface px-2 py-2.5">
                <p className="text-[10px] text-slate-500">المسافة</p>
                <p className="mt-1 font-extrabold text-navy-dark tabular-nums">
                  {selectedTrip.tripDistanceKm.toFixed(2)} كم
                </p>
              </div>
              <div className="rounded-xl bg-soft-surface px-2 py-2.5">
                <p className="text-[10px] text-slate-500">المدة</p>
                <p className="mt-1 font-extrabold text-navy-dark tabular-nums">
                  {selectedTrip.actualDurationMin ??
                    selectedTrip.estimatedDurationMin}{' '}
                  د
                </p>
              </div>
              <div className="rounded-xl bg-soft-surface px-2 py-2.5">
                <p className="text-[10px] text-slate-500">الدفع</p>
                <p className="mt-1 font-extrabold text-navy-dark">
                  {selectedTrip.paymentMethod === 'cash' ? 'نقداً' : 'محفظة'}
                </p>
              </div>
            </div>

            {/* التفصيل المالي أو سبب الإلغاء */}
            {selectedTrip.status === 'COMPLETED' ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">الأجرة النهائية</span>
                  <span className="font-extrabold text-navy-dark">
                    <span dir="ltr" className="tabular-nums">
                      {formatAmount(
                        selectedTrip.finalFareYer ??
                          selectedTrip.estimatedFareYer,
                      )}
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">عمولة المنصة</span>
                  <span className="font-bold text-danger-red">
                    <span dir="ltr" className="tabular-nums">
                      -{formatAmount(selectedTrip.commissionYer ?? 0)}
                    </span>
                  </span>
                </div>
                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between text-base">
                  <span className="font-bold text-navy-dark">
                    صافي ربح السائق
                  </span>
                  <span className="font-extrabold text-action-green">
                    <span dir="ltr" className="tabular-nums">
                      {formatAmount(
                        selectedTrip.driverEarningYer ??
                          (selectedTrip.finalFareYer ??
                            selectedTrip.estimatedFareYer) -
                            (selectedTrip.commissionYer ?? 0),
                      )}
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-1">
                <p className="text-xs font-extrabold text-danger-red">
                  سبب الإلغاء
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  {selectedTrip.cancelReason ?? 'لم يُذكر سبب للإلغاء.'}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSelectedTrip(null)}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-navy-dark px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
