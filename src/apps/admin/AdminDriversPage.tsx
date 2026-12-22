import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Car,
  CheckCircle2,
  Eye,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  Star,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useAdminStore } from '../../store';
import type { DriverProfile, DriverStatus, Trip } from '../../types';
import { useFormatYER } from '../../utils';
import { AddDriverModal, VehicleModal } from './AdminDriverOnboardingModals';
import {
  DRIVER_STATUS_LABELS,
  DRIVER_STATUS_STYLES,
  formatDateTimeAr,
  TRIP_STATUS_LABELS,
  VEHICLE_CATEGORY_LABELS,
} from './adminLabels';

const ACTIVE_TRIP_STATUSES = new Set<Trip['status']>([
  'EN_ROUTE_TO_PICKUP',
  'ARRIVED_AT_PICKUP',
  'IN_PROGRESS',
]);

export default function AdminDriversPage() {
  const formatYER = useFormatYER();
  const drivers = useAdminStore((s) => s.drivers);
  const trips = useAdminStore((s) => s.trips);
  const isMutating = useAdminStore((s) => s.isMutating);
  const setDriverVerification = useAdminStore((s) => s.setDriverVerification);
  const setDriverStatus = useAdminStore((s) => s.setDriverStatus);
  const openWalletForTarget = useAdminStore((s) => s.openWalletForTarget);
  const openTripDetails = useAdminStore((s) => s.openTripDetails);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DriverStatus>('ALL');
  const [verifyFilter, setVerifyFilter] = useState<'ALL' | 'VERIFIED' | 'UNVERIFIED'>('ALL');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [showAddDriverModal, setShowAddDriverModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    driver: DriverProfile;
    kind: 'verify' | 'unverify' | 'suspend' | 'reactivate';
  } | null>(null);

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === selectedDriverId) ?? null,
    [drivers, selectedDriverId],
  );

  const activeTripByDriver = useMemo(() => {
    const map = new Map<string, Trip>();
    for (const trip of trips) {
      if (trip.driverId && ACTIVE_TRIP_STATUSES.has(trip.status)) {
        map.set(trip.driverId, trip);
      }
    }
    return map;
  }, [trips]);

  const filteredDrivers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drivers.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (verifyFilter === 'VERIFIED' && !d.isVerified) return false;
      if (verifyFilter === 'UNVERIFIED' && d.isVerified) return false;

      if (!q) return true;
      const haystack = [
        d.profile?.fullName ?? '',
        d.profile?.phone ?? '',
        d.vehicle?.plateNumber ?? '',
        d.vehicle?.brand ?? '',
        d.vehicle?.model ?? '',
        d.licenseNumber,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [drivers, query, statusFilter, verifyFilter]);

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const { driver, kind } = confirmAction;
    let ok = false;

    if (kind === 'verify') {
      ok = await setDriverVerification(driver.id, true);
    } else if (kind === 'unverify') {
      ok = await setDriverVerification(driver.id, false);
    } else if (kind === 'suspend') {
      ok = await setDriverStatus(driver.id, 'SUSPENDED');
    } else if (kind === 'reactivate') {
      ok = await setDriverStatus(driver.id, 'OFFLINE');
    }

    if (ok) {
      setConfirmAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-[#1E293B]">إدارة السائقين</h1>
          <p className="text-sm text-slate-600">
            البحث والتوثيق والإيقاف ومراجعة بيانات المركبات والأرصدة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">
            إجمالي المعروض: <span dir="ltr" className="tabular-nums">{filteredDrivers.length}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowAddDriverModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-4 py-2 text-xs font-black text-[#FACC15] shadow-sm transition hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            إضافة سائق جديد
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث بالاسم أو رقم الهاتف أو رقم اللوحة أو الرخصة..."
            className="w-full rounded-xl border border-slate-300 py-2.5 pr-9 pl-3 text-sm text-[#1E293B] outline-none transition focus:border-[#1E293B]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | DriverStatus)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
        >
          <option value="ALL">جميع الحالات</option>
          <option value="ONLINE_IDLE">{DRIVER_STATUS_LABELS.ONLINE_IDLE}</option>
          <option value="BUSY">{DRIVER_STATUS_LABELS.BUSY}</option>
          <option value="OFFLINE">{DRIVER_STATUS_LABELS.OFFLINE}</option>
          <option value="SUSPENDED">{DRIVER_STATUS_LABELS.SUSPENDED}</option>
        </select>

        <select
          value={verifyFilter}
          onChange={(e) =>
            setVerifyFilter(e.target.value as 'ALL' | 'VERIFIED' | 'UNVERIFIED')
          }
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
        >
          <option value="ALL">كل حالات التوثيق</option>
          <option value="VERIFIED">موثّق</option>
          <option value="UNVERIFIED">غير موثّق</option>
        </select>
      </div>

      {/* Drivers Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
            <thead className="bg-slate-50 text-xs font-extrabold text-slate-600">
              <tr>
                <th className="px-4 py-3">السائق</th>
                <th className="px-4 py-3">الهاتف</th>
                <th className="px-4 py-3">المركبة واللوحة</th>
                <th className="px-4 py-3">التوثيق</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">التقييم / الرحلات</th>
                <th className="px-4 py-3">رصيد المحفظة</th>
                <th className="px-4 py-3 text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDrivers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    لا توجد نتائج مطابقة لمعايير البحث الحالية.
                  </td>
                </tr>
              ) : (
                filteredDrivers.map((driver) => {
                  const hasActiveTrip = activeTripByDriver.has(driver.id);
                  return (
                    <tr key={driver.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#1E293B]">
                          {driver.profile?.fullName ?? 'سائق بدون اسم'}
                        </p>
                        {hasActiveTrip ? (
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-blue-700">
                            لديه رحلة نشطة
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <span dir="ltr" className="tabular-nums">
                          {driver.profile?.phone ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {driver.vehicle ? (
                          <div>
                            <p className="text-xs font-bold text-[#1E293B]">
                              {driver.vehicle.brand} {driver.vehicle.model} (
                              {VEHICLE_CATEGORY_LABELS[driver.vehicle.category]})
                            </p>
                            <p className="text-xs text-slate-500">
                              <span dir="ltr" className="tabular-nums">
                                {driver.vehicle.plateNumber}
                              </span>
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">غير مسجّلة</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {driver.isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-[#16A34A]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            موثّق
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            <ShieldOff className="h-3.5 w-3.5" />
                            غير موثّق
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${DRIVER_STATUS_STYLES[driver.status]}`}
                        >
                          {DRIVER_STATUS_LABELS[driver.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div className="flex items-center gap-1 font-bold text-[#1E293B]">
                          <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                          <span dir="ltr" className="tabular-nums">
                            {driver.ratingAvg.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          <span dir="ltr" className="tabular-nums">
                            {driver.totalTrips}
                          </span>{' '}
                          رحلة
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          dir="ltr"
                          className={`tabular-nums font-bold ${
                            driver.walletBalanceYer < 0
                              ? 'text-[#DC2626]'
                              : 'text-[#1E293B]'
                          }`}
                        >
                          {formatYER(driver.walletBalanceYer)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedDriverId(driver.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            تفاصيل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openWalletForTarget({ target: 'driver', profileId: driver.id })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#1E293B] hover:bg-amber-50"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            المحفظة
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Driver Details Modal */}
      {selectedDriver ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-black">
                  {selectedDriver.profile?.fullName ?? 'ملف السائق'}
                </h2>
                <p className="text-xs text-slate-300">
                  <span dir="ltr" className="font-mono">
                    {selectedDriver.id}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDriverId(null)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Privacy Warning */}
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  بيانات حساسة خاصة بالإدارة فقط (الهوية الوطنية ورقم الرخصة ورصيد المحفظة) —
                  يُمنع مشاركتها أو عرضها للركاب.
                </p>
              </div>

              {/* Active Trip Alert */}
              {activeTripByDriver.get(selectedDriver.id) ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-blue-700" />
                    <span>
                      لدى هذا السائق رحلة نشطة حالياً (
                      {TRIP_STATUS_LABELS[activeTripByDriver.get(selectedDriver.id)!.status]}).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const t = activeTripByDriver.get(selectedDriver.id)!;
                      setSelectedDriverId(null);
                      openTripDetails(t.id);
                    }}
                    className="font-bold underline"
                  >
                    فتح الرحلة
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <InfoItem label="رقم الهاتف" value={selectedDriver.profile?.phone ?? '—'} ltr />
                <InfoItem label="البريد الإلكتروني" value={selectedDriver.profile?.email ?? '—'} ltr />
                <InfoItem label="المدينة" value={selectedDriver.profile?.city ?? 'صنعاء'} />
                <InfoItem label="رقم الرخصة" value={selectedDriver.licenseNumber} ltr />
                <InfoItem label="رقم الهوية الوطنية" value={selectedDriver.nationalId ?? 'غير مسجّل'} ltr />
                <InfoItem
                  label="رصيد المحفظة"
                  value={formatYER(selectedDriver.walletBalanceYer)}
                  ltr
                  valueClass={selectedDriver.walletBalanceYer < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'}
                />
                <InfoItem
                  label="تاريخ التسجيل"
                  value={formatDateTimeAr(selectedDriver.createdAt)}
                />
                <InfoItem
                  label="آخر تحديث للموقع"
                  value={formatDateTimeAr(selectedDriver.lastLocationUpdatedAt)}
                />
              </div>

              {/* Vehicle Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-[#1E293B]">بيانات المركبة النشطة</h3>
                  <button
                    type="button"
                    onClick={() => setShowVehicleModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E293B] hover:bg-amber-50"
                  >
                    <Car className="h-3.5 w-3.5" />
                    تعديل / إضافة مركبة
                  </button>
                </div>
                {selectedDriver.vehicle ? (
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <InfoItem label="اللوحة" value={selectedDriver.vehicle.plateNumber} ltr />
                    <InfoItem
                      label="الماركة والطراز"
                      value={`${selectedDriver.vehicle.brand} ${selectedDriver.vehicle.model}`}
                    />
                    <InfoItem label="السنة" value={String(selectedDriver.vehicle.year)} ltr />
                    <InfoItem label="اللون" value={selectedDriver.vehicle.color} />
                    <InfoItem
                      label="الفئة"
                      value={VEHICLE_CATEGORY_LABELS[selectedDriver.vehicle.category]}
                    />
                    <InfoItem label="المقاعد" value={String(selectedDriver.vehicle.seatsCount)} ltr />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">لا توجد مركبة نشطة مرتبطة بهذا السائق.</p>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
                {selectedDriver.isVerified ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction({ driver: selectedDriver, kind: 'unverify' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <ShieldOff className="h-4 w-4" />
                    إلغاء التوثيق
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction({ driver: selectedDriver, kind: 'verify' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    اعتماد وتوثيق السائق
                  </button>
                )}

                {selectedDriver.status === 'SUSPENDED' ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      setConfirmAction({ driver: selectedDriver, kind: 'reactivate' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-3.5 py-2 text-xs font-bold text-[#FACC15] hover:bg-slate-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    إعادة تفعيل الحساب
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction({ driver: selectedDriver, kind: 'suspend' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    <Ban className="h-4 w-4" />
                    إيقاف السائق
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const id = selectedDriver.id;
                    setSelectedDriverId(null);
                    openWalletForTarget({ target: 'driver', profileId: id });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1E293B] hover:bg-slate-100"
                >
                  <Wallet className="h-4 w-4" />
                  تعديل المحفظة
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirm Action Modal */}
      {confirmAction ? (
        <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-black text-[#1E293B]">
              {confirmAction.kind === 'verify'
                ? 'تأكيد توثيق السائق'
                : confirmAction.kind === 'unverify'
                  ? 'تأكيد إلغاء التوثيق'
                  : confirmAction.kind === 'suspend'
                    ? 'تأكيد إيقاف السائق'
                    : 'تأكيد إعادة التفعيل'}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {confirmAction.kind === 'suspend'
                ? `هل أنت متأكد من إيقاف «${confirmAction.driver.profile?.fullName ?? 'السائق'}» ومنعه من استقبال الطلبات؟`
                : confirmAction.kind === 'reactivate'
                  ? `سيتم تحويل حالة «${confirmAction.driver.profile?.fullName ?? 'السائق'}» إلى غير متصل حتى يفعّل الاتصال بنفسه.`
                  : confirmAction.kind === 'verify'
                    ? `هل راجعت بيانات الهوية والرخصة والمركبة للسائق «${confirmAction.driver.profile?.fullName ?? ''}»؟`
                    : `هل تريد إلغاء توثيق السائق «${confirmAction.driver.profile?.fullName ?? ''}»؟`}
            </p>

            {confirmAction.kind === 'suspend' &&
            activeTripByDriver.has(confirmAction.driver.id) ? (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                تنبيه مهم: هذا السائق لديه رحلة نشطة حالياً. إيقافه لا يلغي الرحلة تلقائياً — يُنصح
                بمراجعة الرحلة وإلغائها من قسم «الرحلات» إن لزم الأمر.
              </div>
            ) : null}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmAction()}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60 ${
                  confirmAction.kind === 'suspend' ? 'bg-[#DC2626]' : 'bg-[#1E293B]'
                }`}
              >
                {isMutating ? 'جاري التنفيذ...' : 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showAddDriverModal ? (
        <AddDriverModal onClose={() => setShowAddDriverModal(false)} />
      ) : null}

      {showVehicleModal && selectedDriver ? (
        <VehicleModal
          driver={selectedDriver}
          onClose={() => setShowVehicleModal(false)}
        />
      ) : null}
    </div>
  );
}

function InfoItem({
  label,
  value,
  ltr = false,
  valueClass = 'text-[#1E293B]',
}: {
  label: string;
  value: string;
  ltr?: boolean;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
      <p className="text-[11px] font-bold text-slate-500">{label}</p>
      <p className={`mt-0.5 text-xs font-bold ${valueClass}`}>
        {ltr ? (
          <span dir="ltr" className="tabular-nums">
            {value}
          </span>
        ) : (
          value
        )}
      </p>
    </div>
  );
}
