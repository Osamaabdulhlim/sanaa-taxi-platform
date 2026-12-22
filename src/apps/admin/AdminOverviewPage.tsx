import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Coins,
  LifeBuoy,
  MapPin,
  RefreshCw,
  Route,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { SanaaMap } from '../../components/map/SanaaMap';
import { useAdminStore } from '../../store';
import type { NearbyDriverCard, Trip } from '../../types';
import { useFormatYER } from '../../utils';
import {
  DRIVER_STATUS_LABELS,
  DRIVER_STATUS_STYLES,
  TRIP_STATUS_LABELS,
  TRIP_STATUS_STYLES,
} from './adminLabels';

const ACTIVE_TRIP_STATUSES = new Set<Trip['status']>([
  'PENDING',
  'EN_ROUTE_TO_PICKUP',
  'ARRIVED_AT_PICKUP',
  'IN_PROGRESS',
]);

export default function AdminOverviewPage() {
  const formatYER = useFormatYER();
  const stats = useAdminStore((s) => s.overviewStats);
  const drivers = useAdminStore((s) => s.drivers);
  const trips = useAdminStore((s) => s.trips);
  const isLoading = useAdminStore((s) => s.isLoading);
  const refreshAll = useAdminStore((s) => s.refreshAll);
  const setActiveSection = useAdminStore((s) => s.setActiveSection);
  const openTripDetails = useAdminStore((s) => s.openTripDetails);

  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);

  const locatedDrivers = useMemo(
    () => drivers.filter((d) => d.currentLocation !== null && d.currentLocation !== undefined),
    [drivers],
  );

  const negativeBalanceDrivers = useMemo(
    () => drivers.filter((d) => d.walletBalanceYer < 0),
    [drivers],
  );

  const activeTripsList = useMemo(
    () => trips.filter((t) => ACTIVE_TRIP_STATUSES.has(t.status)),
    [trips],
  );

  const selectedTrip = useMemo(
    () => activeTripsList.find((t) => t.id === selectedTripId) ?? activeTripsList[0] ?? null,
    [activeTripsList, selectedTripId],
  );

  const mapDrivers: NearbyDriverCard[] = useMemo(
    () =>
      locatedDrivers.map((d) => ({
        id: d.id,
        fullName: d.profile?.fullName ?? 'سائق',
        avatarUrl: d.profile?.avatarUrl ?? null,
        ratingAvg: d.ratingAvg,
        totalTrips: d.totalTrips,
        currentLocation: d.currentLocation!,
        distanceKm: 0,
        vehicle: {
          brand: d.vehicle?.brand ?? 'مركبة',
          model: d.vehicle?.model ?? '',
          year: d.vehicle?.year ?? 2020,
          color: d.vehicle?.color ?? 'أبيض',
          category: d.vehicle?.category ?? 'economy',
        },
      })),
    [locatedDrivers],
  );

  const highlightedDriverId = useMemo(() => {
    if (selectedTrip?.driverId) return selectedTrip.driverId;
    return drivers.find((d) => d.status === 'ONLINE_IDLE')?.id ?? null;
  }, [drivers, selectedTrip]);

  const kpiCards = [
    {
      label: 'إجمالي السائقين',
      value: stats.totalDrivers,
      sub: `${stats.onlineDrivers} متاح الآن`,
      icon: Users,
      tone: 'bg-slate-900 text-[#FACC15]',
    },
    {
      label: 'سائقون بانتظار التوثيق',
      value: stats.unverifiedDrivers,
      sub: stats.unverifiedDrivers > 0 ? 'يتطلب مراجعة الملفات' : 'الكل موثّق',
      icon: ShieldAlert,
      tone:
        stats.unverifiedDrivers > 0
          ? 'bg-amber-100 text-amber-800'
          : 'bg-emerald-100 text-[#16A34A]',
      onClick: () => setActiveSection('drivers'),
    },
    {
      label: 'الرحلات النشطة والمعلّقة',
      value: stats.pendingAndActiveTrips,
      sub: `${stats.activeTrips} جارية / ${stats.totalTrips} إجمالي`,
      icon: Route,
      tone: 'bg-blue-100 text-blue-700',
      onClick: () => setActiveSection('trips'),
    },
    {
      label: 'الرحلات المكتملة اليوم',
      value: stats.completedTripsToday,
      sub: 'خلال اليوم الحالي',
      icon: CheckCircle2,
      tone: 'bg-emerald-100 text-[#16A34A]',
      onClick: () => setActiveSection('trips'),
    },
    {
      label: 'إجمالي أجور المكتملة',
      value: formatYER(stats.completedFaresYer),
      sub: 'بالريال اليمني',
      icon: TrendingUp,
      tone: 'bg-slate-100 text-[#1E293B]',
      isCurrency: true,
    },
    {
      label: 'عمولة المنصة المكتسبة',
      value: formatYER(stats.totalCommissionYer),
      sub: 'من الرحلات المكتملة',
      icon: Coins,
      tone: 'bg-yellow-100 text-amber-900',
      isCurrency: true,
      onClick: () => setActiveSection('wallets'),
    },
    {
      label: 'تذاكر الدعم المفتوحة',
      value: stats.openTickets,
      sub: 'مفتوحة أو قيد المعالجة',
      icon: LifeBuoy,
      tone: stats.openTickets > 0 ? 'bg-red-100 text-[#DC2626]' : 'bg-emerald-100 text-[#16A34A]',
      onClick: () => setActiveSection('tickets'),
    },
    {
      label: 'سائقون برصيد سالب',
      value: negativeBalanceDrivers.length,
      sub: 'تحتاج متابعة تحصيل',
      icon: Wallet,
      tone:
        negativeBalanceDrivers.length > 0
          ? 'bg-red-100 text-[#DC2626]'
          : 'bg-emerald-100 text-[#16A34A]',
      onClick: () => setActiveSection('wallets'),
    },
  ];

  const hasAlerts =
    stats.unverifiedDrivers > 0 ||
    stats.openTickets > 0 ||
    negativeBalanceDrivers.length > 0 ||
    stats.pendingAndActiveTrips > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#1E293B]">نظرة عامة على العمليات</h1>
          <p className="text-sm text-slate-600">
            متابعة مباشرة لأسطول صنعاء والرحلات والمدفوعات والتذاكر.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-[#1E293B] shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          تحديث البيانات
        </button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const clickable = Boolean(card.onClick);
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              disabled={!clickable}
              className={`flex items-start justify-between rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm transition ${
                clickable ? 'hover:border-[#FACC15] hover:shadow-md cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-bold text-slate-500">{card.label}</p>
                <p className="text-xl font-black text-[#1E293B]">
                  {card.isCurrency ? (
                    <span dir="ltr" className="tabular-nums">
                      {card.value}
                    </span>
                  ) : (
                    <span dir="ltr" className="tabular-nums">
                      {card.value}
                    </span>
                  )}
                </p>
                <p className="text-[11px] font-medium text-slate-500">{card.sub}</p>
              </div>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.tone}`}>
                <Icon className="h-5 w-5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Operational Alerts */}
      {hasAlerts ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {stats.unverifiedDrivers > 0 ? (
            <button
              type="button"
              onClick={() => setActiveSection('drivers')}
              className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-right transition hover:bg-amber-100"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-amber-900">
                  {stats.unverifiedDrivers} سائق بانتظار التوثيق
                </p>
                <p className="text-[11px] text-amber-800">انتقل إلى إدارة السائقين للمراجعة</p>
              </div>
            </button>
          ) : null}

          {stats.pendingAndActiveTrips > 0 ? (
            <button
              type="button"
              onClick={() => setActiveSection('trips')}
              className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-right transition hover:bg-blue-100"
            >
              <Car className="h-5 w-5 shrink-0 text-blue-700" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-blue-900">
                  {stats.pendingAndActiveTrips} رحلة نشطة أو معلّقة
                </p>
                <p className="text-[11px] text-blue-800">تابع التفاصيل أو تدخل عند الحاجة</p>
              </div>
            </button>
          ) : null}

          {negativeBalanceDrivers.length > 0 ? (
            <button
              type="button"
              onClick={() => setActiveSection('wallets')}
              className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-right transition hover:bg-red-100"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#DC2626]" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-red-900">
                  {negativeBalanceDrivers.length} محفظة سائق برصيد سالب
                </p>
                <p className="text-[11px] text-red-700">افتح المحافظ لتسوية الأرصدة</p>
              </div>
            </button>
          ) : null}

          {stats.openTickets > 0 ? (
            <button
              type="button"
              onClick={() => setActiveSection('tickets')}
              className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 text-right transition hover:bg-slate-50"
            >
              <LifeBuoy className="h-5 w-5 shrink-0 text-[#1E293B]" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#1E293B]">
                  {stats.openTickets} تذكرة دعم مفتوحة
                </p>
                <p className="text-[11px] text-slate-600">انتقل للرد وحل التذاكر</p>
              </div>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Map + Live Sidebar */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#1E293B]" />
              <h2 className="text-sm font-extrabold text-[#1E293B]">خريطة صنعاء التشغيلية</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600">
              <span>{locatedDrivers.length} سائق بموقع معروف</span>
              <span>{activeTripsList.length} رحلة نشطة</span>
            </div>
          </div>

          <div className="relative h-[380px] w-full bg-slate-100">
            <SanaaMap
              hideDriverMarker
              nearbyDrivers={mapDrivers}
              highlightedDriverId={highlightedDriverId}
              pickupLocation={selectedTrip?.pickup.point ?? null}
              dropoffLocation={selectedTrip?.dropoff.point ?? null}
              routeFitKey={selectedTrip ? `adm-trip-${selectedTrip.id}` : 'adm-overview'}
              controlsPositionClass="bottom-4 left-3"
              fitPaddingTop={40}
              fitPaddingBottom={40}
            />
          </div>

          {selectedTrip ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#1E293B]">الرحلة المعروضة على الخريطة:</span>
                <span dir="ltr" className="font-mono text-slate-700">
                  {selectedTrip.id}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${TRIP_STATUS_STYLES[selectedTrip.status]}`}
                >
                  {TRIP_STATUS_LABELS[selectedTrip.status]}
                </span>
              </div>
              <button
                type="button"
                onClick={() => openTripDetails(selectedTrip.id)}
                className="font-bold text-[#1E293B] underline hover:text-amber-700"
              >
                عرض التفاصيل
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          {/* Drivers Summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#1E293B]">حالة السائقين</h2>
              <button
                type="button"
                onClick={() => setActiveSection('drivers')}
                className="text-xs font-bold text-slate-600 hover:text-[#1E293B]"
              >
                عرض الكل
              </button>
            </div>

            <div className="space-y-2.5">
              {drivers.length === 0 ? (
                <p className="text-xs text-slate-500">لا يوجد سائقون مسجلون حالياً.</p>
              ) : (
                drivers.slice(0, 6).map((driver) => (
                  <div
                    key={driver.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1E293B]">
                        {driver.profile?.fullName ?? 'سائق بدون اسم'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {driver.vehicle ? (
                          <span dir="ltr" className="tabular-nums">
                            {driver.vehicle.plateNumber}
                          </span>
                        ) : (
                          'بدون مركبة نشطة'
                        )}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${DRIVER_STATUS_STYLES[driver.status]}`}
                    >
                      {DRIVER_STATUS_LABELS[driver.status]}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Active Trips */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#1E293B]">الرحلات النشطة والمعلّقة</h2>
              <button
                type="button"
                onClick={() => setActiveSection('trips')}
                className="text-xs font-bold text-slate-600 hover:text-[#1E293B]"
              >
                عرض السجل
              </button>
            </div>

            <div className="space-y-2">
              {activeTripsList.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-500">
                  لا توجد رحلات نشطة أو معلّقة في الوقت الحالي.
                </p>
              ) : (
                activeTripsList.slice(0, 5).map((trip) => {
                  const isSelected = selectedTrip?.id === trip.id;
                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => setSelectedTripId(trip.id)}
                      className={`w-full rounded-xl border p-2.5 text-right transition ${
                        isSelected
                          ? 'border-[#FACC15] bg-amber-50/50'
                          : 'border-slate-100 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#1E293B]">
                          {trip.pickup.address} ← {trip.dropoff.address}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${TRIP_STATUS_STYLES[trip.status]}`}
                        >
                          {TRIP_STATUS_LABELS[trip.status]}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        <span dir="ltr" className="tabular-nums font-semibold">
                          {formatYER(trip.estimatedFareYer)}
                        </span>
                        {' • '}
                        {trip.passengerNameSnapshot ?? 'راكب'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
