import {
  BadgeCheck,
  Car,
  ChevronLeft,
  Clock3,
  History,
  LogOut,
  Settings,
  Star,
  Wallet,
} from 'lucide-react';
import { getDataMode } from '../../services';
import { useDriverStore, type MoreSectionId } from '../../store';
import type { VehicleCategory } from '../../types';
import { TripsHistoryPage } from '../history/TripsHistoryPage';
import { SettingsPage } from '../settings/SettingsPage';
import { WalletPage } from '../wallet/WalletPage';

export interface MorePageProps {
  section?: MoreSectionId;
  onSectionChange?: (section: MoreSectionId) => void;
}

const VEHICLE_CATEGORY_LABELS: Record<VehicleCategory, string> = {
  economy: 'اقتصادية',
  comfort: 'مريحة',
  family: 'عائلية',
};

const MENU_ITEMS: Array<{
  id: Exclude<MoreSectionId, 'menu'>;
  title: string;
  subtitle: string;
  icon: typeof History;
}> = [
  {
    id: 'trips',
    title: 'الرحلات السابقة',
    subtitle: 'سجل الرحلات المكتملة والملغاة والتفاصيل المالية',
    icon: History,
  },
  {
    id: 'wallet',
    title: 'المحفظة',
    subtitle: 'الرصيد الحالي وسجل الإيرادات والعمولات',
    icon: Wallet,
  },
  {
    id: 'settings',
    title: 'الإعدادات',
    subtitle: 'وضع البيانات والتفضيلات وسياسة التسعيرة',
    icon: Settings,
  },
];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'س';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`;
}

export function MorePage({ section = 'menu', onSectionChange }: MorePageProps) {
  const driverProfile = useDriverStore((s) => s.driverProfile);
  const signOut = useDriverStore((s) => s.signOut);
  const isMockMode = getDataMode() === 'mock';

  if (section === 'trips') {
    return <TripsHistoryPage onBack={() => onSectionChange?.('menu')} />;
  }

  if (section === 'wallet') {
    return <WalletPage onBack={() => onSectionChange?.('menu')} />;
  }

  if (section === 'settings') {
    return <SettingsPage onBack={() => onSectionChange?.('menu')} />;
  }

  const fullName = driverProfile?.profile?.fullName ?? 'سائق تاكسي صنعاء';
  const phone = driverProfile?.profile?.phone ?? '';
  const vehicle = driverProfile?.vehicle ?? null;

  return (
    <div className="space-y-4">
      {/* بطاقة ملف السائق والمركبة */}
      {driverProfile && (
        <section
          aria-label="بيانات السائق والمركبة"
          className="rounded-2xl bg-navy-dark p-4 text-white shadow-sm space-y-4"
        >
          <div className="flex items-start gap-3">
            {driverProfile.profile?.avatarUrl ? (
              <img
                src={driverProfile.profile.avatarUrl}
                alt={fullName}
                referrerPolicy="no-referrer"
                className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-2 ring-taxi-yellow/60"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-lg font-extrabold text-taxi-yellow ring-1 ring-taxi-yellow/40"
              >
                {getInitials(fullName)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-extrabold text-white">
                  {fullName}
                </h2>
                {driverProfile.isVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-950/70 border border-green-500/40 px-2 py-0.5 text-[10px] font-bold text-green-300">
                    <BadgeCheck size={12} />
                    موثّق
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-950/70 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    <Clock3 size={12} />
                    بانتظار التوثيق
                  </span>
                )}
              </div>

              {phone && (
                <p
                  dir="ltr"
                  className="mt-1 text-right text-xs font-medium text-slate-300 tabular-nums"
                >
                  {phone}
                </p>
              )}

              <div className="mt-2 flex items-center gap-3 text-xs text-slate-200">
                <span className="inline-flex items-center gap-1 font-bold tabular-nums">
                  <Star
                    size={13}
                    className="fill-taxi-yellow text-taxi-yellow"
                  />
                  {driverProfile.ratingAvg.toFixed(2)}
                </span>
                <span className="text-slate-500">·</span>
                <span className="tabular-nums">
                  {driverProfile.totalTrips} رحلة
                </span>
              </div>
            </div>
          </div>

          {vehicle && (
            <div className="rounded-xl bg-slate-800/80 border border-slate-700/70 px-3.5 py-3 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-dark text-taxi-yellow">
                <Car size={18} />
              </div>
              <div className="min-w-0 flex-1 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div>
                  <p className="text-slate-400">المركبة</p>
                  <p className="truncate font-bold text-white">
                    {vehicle.brand} {vehicle.model} ({vehicle.year})
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">رقم اللوحة</p>
                  <p className="truncate font-bold text-taxi-yellow">
                    {vehicle.plateNumber}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">اللون</p>
                  <p className="truncate font-semibold text-slate-200">
                    {vehicle.color}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">الفئة</p>
                  <p className="truncate font-semibold text-slate-200">
                    {VEHICLE_CATEGORY_LABELS[vehicle.category]}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* قائمة الصفحات الفرعية */}
      <section
        aria-label="قائمة المزيد"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100"
      >
        {MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSectionChange?.(item.id)}
              className="flex min-h-[62px] w-full items-center justify-between gap-3 px-4 py-3 text-right transition-colors hover:bg-slate-50 active:bg-slate-100"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-surface text-navy-dark">
                  <Icon size={20} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-navy-dark">
                    {item.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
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

        <button
          type="button"
          onClick={() => void signOut()}
          className="flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-3 text-right transition-colors hover:bg-slate-50 active:bg-slate-100"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-danger-red">
              <LogOut size={19} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-danger-red">
                {isMockMode ? 'معاينة شاشة تسجيل الدخول' : 'تسجيل الخروج'}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {isMockMode
                  ? 'عرض واجهة الدخول بوضع التجربة'
                  : 'إنهاء الجلسة الحالية على هذا الجهاز'}
              </p>
            </div>
          </div>
          <ChevronLeft
            size={18}
            className="shrink-0 text-slate-400"
            aria-hidden="true"
          />
        </button>
      </section>
    </div>
  );
}
