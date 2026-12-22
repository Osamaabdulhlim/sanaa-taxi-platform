import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Loader2, MapPin, Star, X, XCircle } from 'lucide-react';
import { usePassengerStore } from '../../store';
import type { Trip } from '../../types';
import { useFormatYER } from '../../utils/useFormatYER';

type FilterId = 'all' | 'COMPLETED' | 'CANCELLED';

const STATUS_LABELS: Record<Trip['status'], { label: string; className: string }> = {
  PENDING: { label: 'جاري البحث', className: 'bg-amber-100 text-amber-800' },
  EN_ROUTE_TO_PICKUP: { label: 'السائق في الطريق', className: 'bg-blue-100 text-blue-800' },
  ARRIVED_AT_PICKUP: { label: 'وصل السائق', className: 'bg-green-100 text-green-800' },
  IN_PROGRESS: { label: 'جارية', className: 'bg-[#1E293B] text-[#FACC15]' },
  COMPLETED: { label: 'مكتملة', className: 'bg-green-100 text-[#16A34A]' },
  CANCELLED: { label: 'ملغاة', className: 'bg-red-100 text-[#DC2626]' },
};

function formatDateAr(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('ar-YE', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function PassengerTripsPage() {
  const formatYER = useFormatYER();
  const trips = usePassengerStore((s) => s.trips);
  const submitRating = usePassengerStore((s) => s.submitRating);
  const isSubmittingRating = usePassengerStore((s) => s.isSubmittingRating);

  const [filter, setFilter] = useState<FilterId>('all');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [ratingValue, setRatingValue] = useState<number>(5);

  const filteredTrips = useMemo(() => {
    if (filter === 'all') return trips;
    return trips.filter((t) => t.status === filter);
  }, [trips, filter]);

  const selectedTrip = selectedTripId
    ? trips.find((t) => t.id === selectedTripId) ?? null
    : null;

  const handleRateTrip = async (tripId: string) => {
    await submitRating(tripId, ratingValue);
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#F3F4F6] pb-24">
      <header className="bg-[#1E293B] px-4 pt-6 pb-4 text-white">
        <h1 className="text-lg font-bold">رحلاتي</h1>
        <p className="mt-0.5 text-xs text-slate-300">
          سجل رحلاتك المكتملة والملغاة وتفاصيل الأجرة
        </p>

        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-800/80 p-1">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'COMPLETED', label: 'مكتملة' },
              { id: 'CANCELLED', label: 'ملغاة' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                filter === item.id
                  ? 'bg-[#FACC15] text-[#1E293B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="space-y-3 p-4">
        {filteredTrips.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white px-4 py-12 text-center">
            <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-bold text-slate-700">لا توجد رحلات في هذا التصنيف</p>
            <p className="mt-1 text-xs text-slate-500">
              ستظهر رحلاتك هنا بمجرد طلب تاكسي جديد.
            </p>
          </div>
        ) : (
          filteredTrips.map((trip) => {
            const badge = STATUS_LABELS[trip.status];
            const fare = trip.finalFareYer ?? trip.estimatedFareYer;
            const needsRating =
              trip.status === 'COMPLETED' && trip.driverRating == null;
            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => {
                  setSelectedTripId(trip.id);
                  setRatingValue(5);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-right shadow-xs transition hover:border-[#1E293B]"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formatDateAr(trip.requestedAt)}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#16A34A]" />
                    <span className="truncate font-semibold text-slate-800">
                      {trip.pickup.address}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#DC2626]" />
                    <span className="truncate font-semibold text-slate-800">
                      {trip.dropoff.address}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                  <span className="text-[11px] text-slate-500">
                    {trip.paymentMethod === 'wallet' ? 'محفظة' : 'نقداً'} •{' '}
                    <span dir="ltr" className="tabular-nums">
                      {trip.tripDistanceKm.toFixed(1)}
                    </span>{' '}
                    كم
                  </span>
                  <div className="flex items-center gap-2">
                    {needsRating ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
                        قيّم السائق
                      </span>
                    ) : typeof trip.driverRating === 'number' ? (
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-600 tabular-nums"
                      >
                        <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
                        {trip.driverRating}
                      </span>
                    ) : null}
                    <span
                      dir="ltr"
                      className="text-sm font-extrabold text-[#1E293B] tabular-nums"
                    >
                      {formatYER(fare)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </main>

      {/* نافذة تفاصيل الرحلة */}
      {selectedTrip ? (
        <div className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-900/60 p-3 backdrop-blur-[2px] sm:items-center">
          <div
            dir="rtl"
            className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {selectedTrip.status === 'COMPLETED' ? (
                  <CheckCircle2 className="h-5 w-5 text-[#16A34A]" />
                ) : selectedTrip.status === 'CANCELLED' ? (
                  <XCircle className="h-5 w-5 text-[#DC2626]" />
                ) : (
                  <MapPin className="h-5 w-5 text-[#1E293B]" />
                )}
                <h2 className="text-base font-bold text-slate-900">تفاصيل الرحلة</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">الحالة</span>
                <span className="font-bold text-slate-900">
                  {STATUS_LABELS[selectedTrip.status].label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">الأجرة</span>
                <span dir="ltr" className="font-extrabold text-[#1E293B] tabular-nums">
                  {formatYER(selectedTrip.finalFareYer ?? selectedTrip.estimatedFareYer)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">المسافة</span>
                <span className="font-bold text-slate-800">
                  <span dir="ltr" className="tabular-nums">
                    {selectedTrip.tripDistanceKm.toFixed(1)}
                  </span>{' '}
                  كم
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">المدة</span>
                <span className="font-bold text-slate-800">
                  <span dir="ltr" className="tabular-nums">
                    {selectedTrip.actualDurationMin ?? selectedTrip.estimatedDurationMin}
                  </span>{' '}
                  دقيقة
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">طريقة الدفع</span>
                <span className="font-bold text-slate-800">
                  {selectedTrip.paymentMethod === 'wallet' ? 'محفظة' : 'نقداً'}
                </span>
              </div>
              {selectedTrip.cancelReason ? (
                <div className="flex items-start justify-between gap-2 pt-1 text-[#DC2626]">
                  <span>سبب الإلغاء</span>
                  <span className="text-left font-semibold">
                    {selectedTrip.cancelReason}
                  </span>
                </div>
              ) : null}
            </div>

            {selectedTrip.status === 'COMPLETED' && selectedTrip.driverRating == null ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                <p className="mb-2 text-xs font-bold text-slate-800">
                  قيّم السائق لهذه الرحلة
                </p>
                <div className="mb-3 flex items-center justify-center gap-1.5" dir="ltr">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRatingValue(n)}
                      className="p-1"
                    >
                      <Star
                        className={`h-7 w-7 ${
                          n <= ratingValue
                            ? 'fill-[#FACC15] text-[#FACC15]'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isSubmittingRating}
                  onClick={() => void handleRateTrip(selectedTrip.id)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FACC15] px-4 py-2.5 text-sm font-bold text-[#1E293B] hover:bg-yellow-300 disabled:opacity-60"
                >
                  {isSubmittingRating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>حفظ التقييم</span>
                </button>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setSelectedTripId(null)}
              className="mt-4 w-full rounded-xl bg-[#1E293B] px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              إغلاق
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
