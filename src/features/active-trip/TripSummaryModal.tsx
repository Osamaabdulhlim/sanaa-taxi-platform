import { Banknote, CheckCircle2, Clock, Route, Wallet } from 'lucide-react';
import type { Trip } from '../../types';
import { useFormatYER } from '../../utils';

export interface TripSummaryModalProps {
  trip: Trip;
  onDismiss: () => void;
}

export function TripSummaryModal({ trip, onDismiss }: TripSummaryModalProps) {
  const isCash = trip.paymentMethod === 'cash';
  const finalFareYer = trip.finalFareYer ?? trip.estimatedFareYer;
  const commissionYer = trip.commissionYer ?? 0;
  const driverEarningYer = trip.driverEarningYer ?? finalFareYer - commissionYer;
  const formatMoney = useFormatYER();

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-md flex-col bg-soft-surface overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-summary-title"
    >
      <div className="flex flex-1 flex-col justify-between px-5 pt-10 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="space-y-5">
          {/* رأس النجاح المستقل بعد الإنهاء فقط */}
          <div className="text-center">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-100 text-action-green shadow-xs">
              <CheckCircle2 size={46} strokeWidth={2.2} />
            </div>
            <h1
              id="trip-summary-title"
              className="mt-4 text-xl font-extrabold text-navy-dark"
            >
              تم إنهاء الرحلة بنجاح
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-600">
              وصل إلى وجهة العميل
            </p>
          </div>

          {/* المسافة والمدة الفعلية */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center">
              <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Route size={14} />
                <span>المسافة الفعلية</span>
              </div>
              <p className="mt-1.5 text-lg font-extrabold text-navy-dark tabular-nums">
                {trip.tripDistanceKm.toFixed(2)} كم
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center">
              <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Clock size={14} />
                <span>المدة الفعلية</span>
              </div>
              <p className="mt-1.5 text-lg font-extrabold text-navy-dark tabular-nums">
                {trip.actualDurationMin ?? trip.estimatedDurationMin} د
              </p>
            </div>
          </div>

          {/* إبراز التحصيل النقدي إن كان الدفع نقداً */}
          {isCash && (
            <div className="rounded-2xl bg-navy-dark p-4 text-center text-white shadow-sm">
              <p className="text-xs font-semibold text-taxi-yellow">
                المطلوب تحصيله من العميل نقداً
              </p>
              <p className="mt-1.5 text-3xl font-extrabold">
                <span dir="ltr" className="tabular-nums">
                  {formatMoney(finalFareYer)}
                </span>
              </p>
            </div>
          )}

          {/* التفصيل المالي */}
          <section
            aria-label="التفصيل المالي للرحلة"
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-600">الأجرة النهائية</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatMoney(finalFareYer)}
                </span>
              </span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-600">عمولة المنصة</span>
              <span className="font-bold text-danger-red">
                <span dir="ltr" className="tabular-nums">
                  -{formatMoney(commissionYer)}
                </span>
              </span>
            </div>

            <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-base">
              <span className="font-bold text-navy-dark">صافي ربح السائق</span>
              <span className="font-extrabold text-action-green">
                <span dir="ltr" className="tabular-nums">
                  {formatMoney(driverEarningYer)}
                </span>
              </span>
            </div>

            <div className="border-t border-slate-100 pt-3 flex items-start gap-2.5 text-xs text-slate-600">
              {isCash ? (
                <Banknote size={17} className="mt-0.5 shrink-0 text-action-green" />
              ) : (
                <Wallet size={17} className="mt-0.5 shrink-0 text-navy-dark" />
              )}
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-bold text-navy-dark">
                  طريقة الدفع: {isCash ? 'نقداً' : 'محفظة'}
                </p>
                <p>
                  {isCash
                    ? 'خُصمت العمولة فقط من رصيد المحفظة.'
                    : 'أُضيف صافي الربح إلى رصيد المحفظة.'}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* زر العودة للاستقبال */}
        <button
          type="button"
          onClick={onDismiss}
          className="mt-6 flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-taxi-yellow px-4 py-3 text-base font-extrabold text-navy-dark shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-dark focus-visible:ring-offset-2"
        >
          العودة للاستقبال
        </button>
      </div>
    </div>
  );
}
