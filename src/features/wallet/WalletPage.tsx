import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Gift,
  PlusCircle,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useDriverStore } from '../../store';
import type { WalletTransactionType } from '../../types';
import { useFormatYER } from '../../utils';

export interface WalletPageProps {
  onBack?: () => void;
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

function formatDateTime(
  isoDate: string,
  useEasternArabicDigits: boolean,
): string {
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

const TX_META: Record<
  WalletTransactionType,
  {
    label: string;
    icon: typeof Wallet;
    iconBgClass: string;
    iconTextClass: string;
  }
> = {
  TRIP_EARNING: {
    label: 'إيراد رحلة',
    icon: ArrowDownLeft,
    iconBgClass: 'bg-green-50',
    iconTextClass: 'text-action-green',
  },
  COMMISSION_DEDUCTION: {
    label: 'خصم عمولة',
    icon: ArrowUpRight,
    iconBgClass: 'bg-red-50',
    iconTextClass: 'text-danger-red',
  },
  TOP_UP: {
    label: 'شحن رصيد',
    icon: PlusCircle,
    iconBgClass: 'bg-green-50',
    iconTextClass: 'text-action-green',
  },
  WITHDRAWAL: {
    label: 'سحب',
    icon: ArrowUpRight,
    iconBgClass: 'bg-amber-50',
    iconTextClass: 'text-amber-700',
  },
  BONUS: {
    label: 'مكافأة',
    icon: Gift,
    iconBgClass: 'bg-amber-50',
    iconTextClass: 'text-amber-600',
  },
  ADJUSTMENT: {
    label: 'تسوية',
    icon: SlidersHorizontal,
    iconBgClass: 'bg-slate-100',
    iconTextClass: 'text-navy-dark',
  },
};

export function WalletPage({ onBack }: WalletPageProps) {
  const driverProfile = useDriverStore((s) => s.driverProfile);
  const trips = useDriverStore((s) => s.trips);
  const walletTransactions = useDriverStore((s) => s.walletTransactions);
  const useEasternArabicDigits = useDriverStore((s) => s.useEasternArabicDigits);

  const balanceYer = driverProfile?.walletBalanceYer ?? 0;
  const isNegativeBalance = balanceYer < 0;

  const todaySummary = useMemo(() => {
    const now = new Date();
    let earningsYer = 0;
    let commissionsYer = 0;

    for (const trip of trips) {
      if (trip.status === 'COMPLETED' && isSameLocalDay(trip.completedAt, now)) {
        earningsYer += Math.round(trip.driverEarningYer ?? 0);
        commissionsYer += Math.round(trip.commissionYer ?? 0);
      }
    }

    return { earningsYer, commissionsYer };
  }, [trips]);

  const sortedTransactions = useMemo(
    () =>
      [...walletTransactions].sort((a, b) => {
        const aTime = Date.parse(a.createdAt);
        const bTime = Date.parse(b.createdAt);
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      }),
    [walletTransactions],
  );

  const formatMoney = useFormatYER();

  const formatSignedYER = (amount: number) => {
    const formatted = formatMoney(amount);
    return amount > 0 ? `+${formatted}` : formatted;
  };

  return (
    <div className="space-y-4">
      {/* الترويسة */}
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
          <h2 className="text-lg font-extrabold text-navy-dark">المحفظة</h2>
          <p className="text-xs text-slate-500">
            الرصيد التشغيلي وحركات الأرباح والعمولات بالريال اليمني
          </p>
        </div>
      </div>

      {/* بطاقة الرصيد الكحلية */}
      <section
        aria-label="رصيد المحفظة الحالي"
        className="rounded-2xl bg-navy-dark p-5 text-white shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-300">
              الرصيد الحالي في المحفظة
            </p>
            <p
              className={`mt-2 text-3xl font-extrabold ${
                isNegativeBalance ? 'text-red-300' : 'text-taxi-yellow'
              }`}
            >
              <span dir="ltr" className="tabular-nums whitespace-nowrap">
                {formatMoney(balanceYer)}
              </span>
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-taxi-yellow">
            <Wallet size={22} />
          </div>
        </div>

        {isNegativeBalance ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-red-950/60 border border-red-400/30 px-3 py-2.5 text-xs text-red-100">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-300" />
            <span className="leading-relaxed">
              رصيدك مدين بسبب عمولات الرحلات النقدية؛ يرجى تسوية المبلغ أو شحن المحفظة للاستمرار دون قيود.
            </span>
          </div>
        ) : (
          <p className="mt-3 text-[11px] text-slate-300">
            تُخصم عمولة الرحلات النقدية تلقائياً وتُضاف إيرادات رحلات المحفظة مباشرة هنا.
          </p>
        )}
      </section>

      {/* ملخص اليوم */}
      <section
        aria-label="ملخص اليوم المالي"
        className="grid grid-cols-2 gap-3"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <TrendingUp size={14} className="text-action-green" />
            <span>أرباح اليوم</span>
          </div>
          <p className="mt-1.5 text-base font-extrabold text-action-green">
            <span dir="ltr" className="tabular-nums whitespace-nowrap">
              {formatMoney(todaySummary.earningsYer)}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <TrendingDown size={14} className="text-danger-red" />
            <span>عمولات اليوم</span>
          </div>
          <p className="mt-1.5 text-base font-extrabold text-danger-red">
            <span dir="ltr" className="tabular-nums whitespace-nowrap">
              {formatMoney(todaySummary.commissionsYer)}
            </span>
          </p>
        </div>
      </section>

      {/* سجل الحركات */}
      <section aria-label="سجل حركات المحفظة" className="space-y-2.5">
        <h3 className="text-sm font-extrabold text-navy-dark">
          سجل الحركات المالية
        </h3>

        {sortedTransactions.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center">
            <p className="text-sm font-bold text-navy-dark">
              لا توجد حركات مالية بعد
            </p>
            <p className="mt-1 text-xs text-slate-500">
              ستظهر جميع الإيرادات والعمولات وعمليات الشحن هنا فور تسجيلها.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {sortedTransactions.map((tx) => {
              const meta = TX_META[tx.type];
              const Icon = meta.icon;
              const isPositive = tx.amountYer > 0;
              const isNegative = tx.amountYer < 0;

              return (
                <div key={tx.id} className="p-3.5 flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBgClass} ${meta.iconTextClass}`}
                  >
                    <Icon size={18} />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-navy-dark">
                          {meta.label}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {tx.description}
                        </p>
                      </div>

                      <p
                        className={`shrink-0 text-sm font-extrabold ${
                          isPositive
                            ? 'text-action-green'
                            : isNegative
                              ? 'text-danger-red'
                              : 'text-navy-dark'
                        }`}
                      >
                        <span
                          dir="ltr"
                          className="tabular-nums whitespace-nowrap"
                        >
                          {formatSignedYER(tx.amountYer)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 pt-0.5 text-[10px] font-medium text-slate-400">
                      <span className="tabular-nums">
                        {formatDateTime(tx.createdAt, useEasternArabicDigits)}
                        {tx.referenceCode ? ` · ${tx.referenceCode}` : ''}
                      </span>
                      <span>
                        الرصيد بعد الحركة:{' '}
                        <span
                          dir="ltr"
                          className="font-bold text-slate-600 tabular-nums"
                        >
                          {formatMoney(tx.balanceAfterYer)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
