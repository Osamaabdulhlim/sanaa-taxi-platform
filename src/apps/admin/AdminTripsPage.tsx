import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Eye,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useAdminStore } from '../../store';
import type { Trip, TripPaymentMethod, TripStatus } from '../../types';
import { useFormatYER } from '../../utils';
import {
  formatDateTimeAr,
  TRIP_CANCELLED_BY_LABELS,
  TRIP_PAYMENT_LABELS,
  TRIP_STATUS_LABELS,
  TRIP_STATUS_STYLES,
  VEHICLE_CATEGORY_LABELS,
} from './adminLabels';

const TERMINAL_STATUSES = new Set<TripStatus>(['COMPLETED', 'CANCELLED']);

export default function AdminTripsPage() {
  const formatYER = useFormatYER();
  const trips = useAdminStore((s) => s.trips);
  const drivers = useAdminStore((s) => s.drivers);
  const passengers = useAdminStore((s) => s.passengers);
  const isMutating = useAdminStore((s) => s.isMutating);
  const cancelTrip = useAdminStore((s) => s.cancelTrip);
  const focusedTripId = useAdminStore((s) => s.focusedTripId);
  const clearFocusedTrip = useAdminStore((s) => s.clearFocusedTrip);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TripStatus>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | TripPaymentMethod>('ALL');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  useEffect(() => {
    if (focusedTripId) {
      setSelectedTripId(focusedTripId);
      clearFocusedTrip();
    }
  }, [focusedTripId, clearFocusedTrip]);

  const driverNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of drivers) {
      map.set(d.id, d.profile?.fullName ?? 'سائق');
    }
    return map;
  }, [drivers]);

  const passengerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of passengers) {
      map.set(p.id, p.profile?.fullName ?? 'راكب');
    }
    return map;
  }, [passengers]);

  const selectedTrip: Trip | null = useMemo(
    () => trips.find((t) => t.id === selectedTripId) ?? null,
    [trips, selectedTripId],
  );

  const filteredTrips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trips.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && t.paymentMethod !== paymentFilter) return false;
      if (!q) return true;

      const driverName = t.driverId ? driverNameMap.get(t.driverId) ?? '' : '';
      const passengerName = t.passengerNameSnapshot ?? passengerNameMap.get(t.passengerId) ?? '';
      const haystack = [
        t.id,
        driverName,
        passengerName,
        t.passengerPhoneSnapshot ?? '',
        t.pickup.address,
        t.dropoff.address,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [trips, statusFilter, paymentFilter, query, driverNameMap, passengerNameMap]);

  const handleConfirmCancel = async () => {
    if (!selectedTrip) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) return;
    const ok = await cancelTrip(selectedTrip.id, trimmed);
    if (ok) {
      setCancelReason('');
      setShowCancelConfirm(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-[#1E293B]">إدارة الرحلات</h1>
          <p className="text-sm text-slate-600">
            مراقبة جميع الرحلات والجدول الزمني والتفاصيل المالية والإلغاء الإداري.
          </p>
        </div>
        <span className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
          عدد الرحلات: <span dir="ltr" className="tabular-nums">{filteredTrips.length}</span>
        </span>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث برقم الرحلة أو الراكب أو السائق أو العنوان..."
            className="w-full rounded-xl border border-slate-300 py-2.5 pr-9 pl-3 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TripStatus)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
        >
          <option value="ALL">جميع الحالات</option>
          {(Object.keys(TRIP_STATUS_LABELS) as TripStatus[]).map((st) => (
            <option key={st} value={st}>
              {TRIP_STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | TripPaymentMethod)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
        >
          <option value="ALL">كل طرق الدفع</option>
          <option value="cash">{TRIP_PAYMENT_LABELS.cash}</option>
          <option value="wallet">{TRIP_PAYMENT_LABELS.wallet}</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
            <thead className="bg-slate-50 text-xs font-extrabold text-slate-600">
              <tr>
                <th className="px-4 py-3">رقم الرحلة</th>
                <th className="px-4 py-3">المسار</th>
                <th className="px-4 py-3">الراكب / السائق</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">الدفع</th>
                <th className="px-4 py-3">الأجرة</th>
                <th className="px-4 py-3">التاريخ</th>
                <th className="px-4 py-3 text-left">عرض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTrips.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    لا توجد رحلات مطابقة لمعايير التصفية.
                  </td>
                </tr>
              ) : (
                filteredTrips.map((trip) => (
                  <tr key={trip.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <span dir="ltr" className="font-mono text-xs font-bold text-[#1E293B]">
                        {trip.id.length > 16 ? `${trip.id.slice(0, 12)}…` : trip.id}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[240px] truncate text-xs font-bold text-[#1E293B]">
                        {trip.pickup.address} ← {trip.dropoff.address}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {VEHICLE_CATEGORY_LABELS[trip.requestedVehicleCategory]} •{' '}
                        <span dir="ltr" className="tabular-nums">
                          {trip.tripDistanceKm.toFixed(1)} km
                        </span>
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-bold text-[#1E293B]">
                        {trip.passengerNameSnapshot ??
                          passengerNameMap.get(trip.passengerId) ??
                          'راكب'}
                      </p>
                      <p className="text-slate-500">
                        {trip.driverId ? driverNameMap.get(trip.driverId) ?? 'سائق' : 'بدون سائق'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${TRIP_STATUS_STYLES[trip.status]}`}
                      >
                        {TRIP_STATUS_LABELS[trip.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-700">
                      {TRIP_PAYMENT_LABELS[trip.paymentMethod]}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-[#1E293B]">
                      <span dir="ltr" className="tabular-nums">
                        {formatYER(trip.finalFareYer ?? trip.estimatedFareYer)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      {formatDateTimeAr(trip.requestedAt)}
                    </td>
                    <td className="px-4 py-3 text-left">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTripId(trip.id);
                          setShowCancelConfirm(false);
                          setCancelReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        تفاصيل
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Trip Details Modal */}
      {selectedTrip ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-black">تفاصيل الرحلة</h2>
                <p className="text-xs text-slate-300">
                  <span dir="ltr" className="font-mono">
                    {selectedTrip.id}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTripId(null);
                  setShowCancelConfirm(false);
                  setCancelReason('');
                }}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${TRIP_STATUS_STYLES[selectedTrip.status]}`}
                >
                  {TRIP_STATUS_LABELS[selectedTrip.status]}
                </span>
                <span className="text-xs font-bold text-slate-600">
                  الفئة: {VEHICLE_CATEGORY_LABELS[selectedTrip.requestedVehicleCategory]} • الدفع:{' '}
                  {TRIP_PAYMENT_LABELS[selectedTrip.paymentMethod]}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-bold text-slate-500">نقطة الالتقاء</p>
                  <p className="text-xs font-bold text-[#1E293B]">{selectedTrip.pickup.address}</p>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500">الوجهة</p>
                  <p className="text-xs font-bold text-[#1E293B]">{selectedTrip.dropoff.address}</p>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500">الراكب</p>
                  <p className="text-xs font-bold text-[#1E293B]">
                    {selectedTrip.passengerNameSnapshot ??
                      passengerNameMap.get(selectedTrip.passengerId) ??
                      'راكب'}{' '}
                    {selectedTrip.passengerPhoneSnapshot ? (
                      <span dir="ltr" className="tabular-nums font-normal text-slate-600">
                        ({selectedTrip.passengerPhoneSnapshot})
                      </span>
                    ) : null}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500">السائق</p>
                  <p className="text-xs font-bold text-[#1E293B]">
                    {selectedTrip.driverId
                      ? driverNameMap.get(selectedTrip.driverId) ?? selectedTrip.driverId
                      : 'لم يُعيّن بعد'}
                  </p>
                </div>
              </div>

              {/* Metrics & Financial Breakdown */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox
                  label="المسافة"
                  value={`${selectedTrip.tripDistanceKm.toFixed(1)} km`}
                />
                <MetricBox
                  label="الزمن"
                  value={`${selectedTrip.actualDurationMin ?? selectedTrip.estimatedDurationMin} min`}
                />
                <MetricBox
                  label="الأجرة النهائية / التقديرية"
                  value={formatYER(selectedTrip.finalFareYer ?? selectedTrip.estimatedFareYer)}
                />
                <MetricBox
                  label="عمولة المنصة"
                  value={
                    selectedTrip.commissionYer !== null &&
                    selectedTrip.commissionYer !== undefined
                      ? formatYER(selectedTrip.commissionYer)
                      : '—'
                  }
                />
                <MetricBox
                  label="صافي ربح السائق"
                  value={
                    selectedTrip.driverEarningYer !== null &&
                    selectedTrip.driverEarningYer !== undefined
                      ? formatYER(selectedTrip.driverEarningYer)
                      : '—'
                  }
                />
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] font-bold text-slate-500">تقييم الراكب للسائق</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-black text-[#1E293B]">
                    {selectedTrip.driverRating ? (
                      <>
                        <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                        <span dir="ltr" className="tabular-nums">
                          {selectedTrip.driverRating}/5
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] font-bold text-slate-500">تقييم السائق للراكب</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-black text-[#1E293B]">
                    {selectedTrip.passengerRating ? (
                      <>
                        <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                        <span dir="ltr" className="tabular-nums">
                          {selectedTrip.passengerRating}/5
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </p>
                </div>
              </div>

              {/* Timeline */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="mb-2 text-xs font-extrabold text-[#1E293B]">الخط الزمني للرحلة</h3>
                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <TimelineRow label="وقت الطلب" value={formatDateTimeAr(selectedTrip.requestedAt)} />
                  <TimelineRow label="وقت القبول" value={formatDateTimeAr(selectedTrip.acceptedAt)} />
                  <TimelineRow label="وقت الوصول" value={formatDateTimeAr(selectedTrip.arrivedAt)} />
                  <TimelineRow label="وقت البدء" value={formatDateTimeAr(selectedTrip.startedAt)} />
                  <TimelineRow label="وقت الإكمال" value={formatDateTimeAr(selectedTrip.completedAt)} />
                  <TimelineRow label="وقت الإلغاء" value={formatDateTimeAr(selectedTrip.cancelledAt)} />
                </div>
              </div>

              {selectedTrip.status === 'CANCELLED' ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  <p className="font-bold">
                    تم الإلغاء بواسطة:{' '}
                    {selectedTrip.cancelledBy
                      ? TRIP_CANCELLED_BY_LABELS[selectedTrip.cancelledBy]
                      : 'غير محدد'}
                  </p>
                  <p className="mt-1">السبب: {selectedTrip.cancelReason || 'لم يُذكر سبب'}</p>
                </div>
              ) : null}

              {/* Admin Cancel Control */}
              {!TERMINAL_STATUSES.has(selectedTrip.status) ? (
                <div className="border-t border-slate-200 pt-4">
                  {!showCancelConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                    >
                      <Ban className="h-4 w-4" />
                      إلغاء الرحلة إدارياً
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
                      <label className="block text-xs font-extrabold text-red-900">
                        سبب الإلغاء الإداري (مطلوب)
                      </label>
                      <textarea
                        rows={2}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="مثال: تعذّر التواصل مع السائق أو بلاغ من الراكب..."
                        className="w-full rounded-xl border border-red-200 bg-white px-3 py-2 text-xs text-[#1E293B] outline-none focus:border-[#DC2626]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCancelConfirm(false);
                            setCancelReason('');
                          }}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                        >
                          تراجع
                        </button>
                        <button
                          type="button"
                          disabled={isMutating || !cancelReason.trim()}
                          onClick={() => void handleConfirmCancel()}
                          className="rounded-xl bg-[#DC2626] px-4 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {isMutating ? 'جاري الإلغاء...' : 'تأكيد الإلغاء النهائي'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <p className="text-[11px] font-bold text-slate-500">{label}</p>
      <p className="mt-0.5 text-xs font-black text-[#1E293B]">
        <span dir="ltr" className="tabular-nums">
          {value}
        </span>
      </p>
    </div>
  );
}

function TimelineRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5">
      <span className="font-bold text-slate-600">{label}</span>
      <span className="text-[#1E293B]">{value}</span>
    </div>
  );
}
