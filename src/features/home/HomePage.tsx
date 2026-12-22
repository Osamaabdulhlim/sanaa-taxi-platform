import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  ChevronLeft,
  History,
  Info,
  Navigation,
  RefreshCw,
  Settings,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { getDataMode } from '../../services';
import { useDriverStore, type MoreSectionId } from '../../store';
import type { Trip } from '../../types';
import { useFormatYER } from '../../utils';
import { SanaaTaxiBanner } from './SanaaTaxiBanner';

export interface HomePageProps {
  onOpenMoreSection: (section: MoreSectionId) => void;
  onOpenMapTab: () => void;
}

function isSameLocalDay(isoDate: string | null | undefined, now: Date): boolean {
  if (!isoDate) return false;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate()
  );
}

function computeTodayEarningsYer(trips: Trip[]): number {
  const now = new Date();
  return trips.reduce((sum, trip) => {
    if (trip.status !== 'COMPLETED' || !isSameLocalDay(trip.completedAt, now)) {
      return sum;
    }
    return sum + Math.round(trip.driverEarningYer ?? 0);
  }, 0);
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'س';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`;
}

function getActiveTripStatusLabel(status: Trip['status']): string {
  if (status === 'EN_ROUTE_TO_PICKUP') return 'في الطريق إلى العميل';
  if (status === 'ARRIVED_AT_PICKUP') return 'تم الوصول لنقطة الالتقاء';
  if (status === 'IN_PROGRESS') return 'الرحلة جارية';
  return status;
}

function HomeSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="جاري تحميل بيانات السائق">
      <div className="flex items-center justify-between py-1">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-full bg-slate-200" />
          <div className="space-y-2">
            <div className="h-3 w-20 rounded bg-slate-200" />
            <div className="h-4 w-32 rounded bg-slate-200" />
          </div>
        </div>
        <div className="h-11 w-11 rounded-full bg-slate-200" />
      </div>

      <div className="h-24 rounded-2xl bg-slate-300" />
      <div className="h-24 rounded-2xl bg-white" />
      <div className="h-32 rounded-2xl bg-slate-300" />
      <div className="h-13 rounded-2xl bg-slate-200" />
      <div className="h-40 rounded-2xl bg-white" />
    </div>
  );
}

export function HomePage({ onOpenMoreSection, onOpenMapTab }: HomePageProps) {
  const driverProfile = useDriverStore((s) => s.driverProfile);
  const activeTrip = useDriverStore((s) => s.activeTrip);
  const trips = useDriverStore((s) => s.trips);
  const notifications = useDriverStore((s) => s.notifications);
  const isLoading = useDriverStore((s) => s.isLoading);
  const isUpdatingStatus = useDriverStore((s) => s.isUpdatingStatus);
  const isHandlingRequest = useDriverStore((s) => s.isHandlingRequest);
  const tripNotice = useDriverStore((s) => s.tripNotice);
  const clearTripNotice = useDriverStore((s) => s.clearTripNotice);
  const error = useDriverStore((s) => s.error);
  const initializeDriverApp = useDriverStore((s) => s.initializeDriverApp);
  const toggleOnlineStatus = useDriverStore((s) => s.toggleOnlineStatus);
  const triggerSimulatedRequest = useDriverStore((s) => s.triggerSimulatedRequest);
  const markNotificationRead = useDriverStore((s) => s.markNotificationRead);
  const clearError = useDriverStore((s) => s.clearError);
  const formatMoney = useFormatYER();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const isMockMode = getDataMode() === 'mock';

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const todayEarningsYer = useMemo(
    () => computeTodayEarningsYer(trips),
    [trips],
  );

  if (isLoading && !driverProfile) {
    return <HomeSkeleton />;
  }

  if (!driverProfile) {
    return (
      <section
        role="alert"
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-danger-red">
          <AlertCircle size={24} />
        </div>
        <h2 className="mt-3 text-base font-bold text-navy-dark">
          تعذّر تحميل بيانات السائق
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          {error ?? 'حدث خطأ غير متوقع أثناء جلب البيانات. يرجى المحاولة مرة أخرى.'}
        </p>
        <button
          type="button"
          onClick={() => void initializeDriverApp({ force: true })}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-navy-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 active:scale-[0.98]"
        >
          <RefreshCw size={16} />
          إعادة المحاولة
        </button>
      </section>
    );
  }

  const isOnline = driverProfile.status === 'ONLINE_IDLE';
  const isBusy = driverProfile.status === 'BUSY' || Boolean(activeTrip);
  const isSuspended = driverProfile.status === 'SUSPENDED';
  const isUnverified = !driverProfile.isVerified;
  const driverName = driverProfile.profile?.fullName ?? 'كابتن صنعاء';

  const statusLabel = isSuspended
    ? 'الحساب موقوف'
    : isBusy
      ? 'في رحلة نشطة'
      : isOnline
        ? 'متصل الآن'
        : 'غير متصل';

  const statusSubtitle = isSuspended
    ? 'يرجى التواصل مع الدعم الفني لإعادة تفعيل الحساب'
    : isUnverified
      ? 'حسابك بانتظار التوثيق قبل بدء استقبال الطلبات'
      : isBusy
        ? 'أكمل رحلتك الحالية قبل العودة لاستقبال طلبات جديدة'
        : isOnline
          ? 'جاهز لاستقبال طلبات الركاب القريبة في صنعاء'
          : 'فعّل الاتصال لبدء استقبال طلبات الركاب';

  const handlePrimaryAction = () => {
    if (isSuspended || isHandlingRequest) return;
    if (activeTrip) {
      onOpenMapTab();
      return;
    }
    if (isOnline) {
      if (isMockMode) {
        setInfoMessage(null);
        void triggerSimulatedRequest();
      } else {
        setInfoMessage('استقبال الطلبات الفورية من الخادم قيد الانتظار.');
      }
      return;
    }
    setInfoMessage(null);
    void toggleOnlineStatus();
  };

  const quickMenuItems: Array<{
    id: MoreSectionId;
    title: string;
    subtitle: string;
    icon: typeof History;
  }> = [
    {
      id: 'trips',
      title: 'الرحلات السابقة',
      subtitle: 'استعراض سجل الرحلات والتفاصيل',
      icon: History,
    },
    {
      id: 'wallet',
      title: 'المحفظة',
      subtitle: 'الرصيد وحركات العمولات والأرباح',
      icon: Wallet,
    },
    {
      id: 'settings',
      title: 'الإعدادات',
      subtitle: 'بيانات الحساب والمركبة والتنبيهات',
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1. الترويسة الفاتحة */}
      <header className="flex items-center justify-between gap-3 py-1">
        <div className="flex min-w-0 items-center gap-3">
          {driverProfile.profile?.avatarUrl ? (
            <img
              src={driverProfile.profile.avatarUrl}
              alt={driverName}
              referrerPolicy="no-referrer"
              className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-white shadow-sm"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy-dark text-sm font-bold text-taxi-yellow shadow-sm"
            >
              {getInitials(driverName)}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">مرحباً يا سائق</p>
            <h1 className="truncate text-base font-bold text-navy-dark">
              {driverName}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsNotifOpen(true)}
          aria-label={
            unreadCount > 0
              ? `الإشعارات (${unreadCount} غير مقروء)`
              : 'الإشعارات'
          }
          className="relative flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-navy-dark shadow-xs transition-colors hover:bg-slate-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-dark"
        >
          <Bell size={20} strokeWidth={2} />
          {unreadCount > 0 && (
            <span className="tabular-nums absolute -top-0.5 -left-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger-red px-1 text-[10px] font-bold leading-none text-white ring-2 ring-soft-surface">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </header>

      {/* شريط الرحلة النشطة الحالية (مؤقتاً لحين بناء المهمتين 5 و6) */}
      {activeTrip && (
        <button
          type="button"
          onClick={onOpenMapTab}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-right transition-colors hover:bg-green-100/70"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-action-green">
              {getActiveTripStatusLabel(activeTrip.status)} · {activeTrip.status}
            </p>
            <p className="mt-0.5 truncate text-sm font-bold text-navy-dark">
              {activeTrip.passengerNameSnapshot ?? 'راكب'} — {activeTrip.pickup.address}
            </p>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-action-green text-white">
            <Navigation size={16} />
          </div>
        </button>
      )}

      {/* إشعار إلغاء الرحلة أو التحديثات الهامة */}
      {tripNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900"
        >
          <span className="leading-relaxed">{tripNotice}</span>
          <button
            type="button"
            onClick={clearTripNotice}
            aria-label="إغلاق التنبيه"
            className="shrink-0 p-0.5 text-amber-800 hover:text-amber-950"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* تنبيه خطأ إن وجد */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-danger-red"
        >
          <span className="leading-relaxed">{error}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="إغلاق رسالة الخطأ"
            className="shrink-0 p-0.5 text-danger-red/80 hover:text-danger-red"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 2. بطاقة حالة الاتصال الكحلية */}
      <section
        aria-label="حالة الاتصال"
        className="rounded-2xl bg-navy-dark p-4 text-white shadow-sm"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  isSuspended
                    ? 'bg-danger-red'
                    : isOnline || isBusy
                      ? 'bg-action-green'
                      : 'bg-slate-400'
                }`}
              />
              <span className="text-base font-bold">{statusLabel}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {statusSubtitle}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            dir="ltr"
            aria-checked={isOnline}
            aria-label={isOnline ? 'إيقاف الاتصال' : 'تفعيل الاتصال'}
            disabled={isSuspended || isBusy || isUpdatingStatus || isHandlingRequest}
            onClick={() => {
              setInfoMessage(null);
              void toggleOnlineStatus();
            }}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi-yellow focus-visible:ring-offset-2 focus-visible:ring-offset-navy-dark disabled:cursor-not-allowed disabled:opacity-50 ${
              isOnline ? 'bg-action-green' : 'bg-slate-600'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                isOnline ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* 3. بطاقة الإحصائيات الثلاثية */}
      <section
        aria-label="ملخص الأداء"
        className="rounded-2xl border border-slate-200 bg-white px-2 py-4"
      >
        <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-100 text-center">
          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500">أرباح اليوم</p>
            <p className="mt-1.5 text-sm font-extrabold text-navy-dark">
              <span dir="ltr" className="tabular-nums whitespace-nowrap">
                {formatMoney(todayEarningsYer)}
              </span>
            </p>
          </div>

          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500">إجمالي الرحلات</p>
            <p className="mt-1.5 text-base font-extrabold text-navy-dark tabular-nums">
              {driverProfile.totalTrips}
            </p>
          </div>

          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500">التقييم</p>
            <p className="mt-1.5 inline-flex items-center justify-center gap-1 text-base font-extrabold text-navy-dark tabular-nums">
              <Star
                size={15}
                className="fill-taxi-yellow text-taxi-yellow"
                aria-hidden="true"
              />
              {driverProfile.ratingAvg.toFixed(2)}
            </p>
          </div>
        </div>
      </section>

      {/* 4. بانر تاكسي صنعاء المحلي */}
      <SanaaTaxiBanner />

      {/* 5. الزر الأساسي الأصفر */}
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={isSuspended || isUpdatingStatus || isHandlingRequest}
          onClick={handlePrimaryAction}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-taxi-yellow px-4 py-3 text-sm font-extrabold text-navy-dark shadow-sm transition-transform duration-150 hover:brightness-95 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-dark focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>
            {isSuspended
              ? 'الحساب موقوف حالياً'
              : activeTrip
                ? 'العودة إلى الرحلة الحالية'
                : isOnline
                  ? 'جاهز لاستقبال الطلبات'
                  : 'اتصل أولاً لاستقبال الطلبات'}
          </span>
          {isOnline && !activeTrip && isMockMode && (
            <span className="text-[11px] font-semibold text-navy-dark/70">
              · طلب تجريبي
            </span>
          )}
        </button>

        {infoMessage && (
          <div
            role="status"
            className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700"
          >
            <div className="flex items-start gap-2">
              <Info size={16} className="mt-0.5 shrink-0 text-navy-dark" />
              <span className="leading-relaxed">{infoMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setInfoMessage(null)}
              aria-label="إغلاق التنبيه"
              className="shrink-0 p-0.5 text-slate-400 hover:text-navy-dark"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {/* 6. قائمة الوصول السريع */}
      <section
        aria-label="روابط سريعة"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100"
      >
        {quickMenuItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenMoreSection(item.id)}
              className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-right transition-colors hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-dark"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-surface text-navy-dark">
                  <Icon size={20} strokeWidth={1.9} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-navy-dark">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {item.subtitle}
                  </p>
                </div>
              </div>
              <ChevronLeft
                size={18}
                className="shrink-0 text-slate-400"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </section>

      {/* نافذة الإشعارات */}
      {isNotifOpen && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setIsNotifOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="notifications-dialog-title"
            className="w-full max-h-[75dvh] overflow-hidden rounded-t-3xl bg-white shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h2
                id="notifications-dialog-title"
                className="text-base font-bold text-navy-dark"
              >
                الإشعارات
                {unreadCount > 0 && (
                  <span className="mr-2 text-xs font-medium text-slate-500 tabular-nums">
                    ({unreadCount} غير مقروء)
                  </span>
                )}
              </h2>
              <button
                type="button"
                onClick={() => setIsNotifOpen(false)}
                aria-label="إغلاق الإشعارات"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-navy-dark"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4 py-2 pb-6">
              {notifications.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  لا توجد إشعارات حالياً.
                </p>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`rounded-xl px-2 py-3.5 ${
                      notif.isRead ? 'bg-white' : 'bg-amber-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-navy-dark">
                        {notif.title}
                      </p>
                      {!notif.isRead && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(notif.id)}
                          className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-semibold text-action-green hover:bg-green-50"
                        >
                          تحديد كمقروء
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {notif.body}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
