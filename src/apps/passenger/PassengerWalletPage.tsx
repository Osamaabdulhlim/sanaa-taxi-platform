import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { usePassengerStore } from '../../store';
import type { WalletTransaction } from '../../types';
import { useFormatYER } from '../../utils/useFormatYER';

const TX_TYPE_LABELS: Record<WalletTransaction['type'], string> = {
  TOP_UP: 'شحن رصيد',
  TRIP_EARNING: 'إيراد رحلة',
  COMMISSION_DEDUCTION: 'عمولة منصة',
  WITHDRAWAL: 'سحب رصيد',
  BONUS: 'مكافأة',
  ADJUSTMENT: 'خصم / تسوية',
};

function formatDateTime(iso: string): string {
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

export default function PassengerWalletPage() {
  const formatYER = useFormatYER();
  const passengerProfile = usePassengerStore((s) => s.passengerProfile);
  const walletTransactions = usePassengerStore((s) => s.walletTransactions);

  const balance = passengerProfile?.walletBalanceYer ?? 0;

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#F3F4F6] pb-24">
      <header className="bg-[#1E293B] px-4 pt-6 pb-8 text-white">
        <h1 className="text-lg font-bold">المحفظة</h1>
        <p className="mt-0.5 text-xs text-slate-300">
          الرصيد المتاح وسجل حركات الدفع والشحن
        </p>

        <div className="mt-5 rounded-3xl border border-slate-600/60 bg-slate-800/90 p-5 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">الرصيد الحالي</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FACC15]/15 text-[#FACC15]">
              <Wallet className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-[#FACC15]">
            <span dir="ltr" className="tabular-nums">
              {formatYER(balance)}
            </span>
          </p>
          <p className="mt-2 text-[11px] text-slate-400">
            يُخصم مبلغ الرحلات المدفوعة بالمحفظة تلقائياً بعد إنهاء الرحلة.
          </p>
        </div>
      </header>

      <main className="-mt-3 px-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="mb-3 text-sm font-bold text-slate-900">سجل الحركات</h2>

          {walletTransactions.length === 0 ? (
            <div className="py-10 text-center">
              <Wallet className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-bold text-slate-600">لا توجد حركات مالية بعد</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {walletTransactions.map((tx) => {
                const isCredit = tx.amountYer >= 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isCredit
                            ? 'bg-green-50 text-[#16A34A]'
                            : 'bg-red-50 text-[#DC2626]'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="h-5 w-5" />
                        ) : (
                          <ArrowUpRight className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {tx.description}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {TX_TYPE_LABELS[tx.type]} • {formatDateTime(tx.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-left">
                      <p
                        className={`text-sm font-extrabold ${
                          isCredit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        <span dir="ltr" className="tabular-nums">
                          {isCredit ? `+${formatYER(tx.amountYer)}` : formatYER(tx.amountYer)}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-400">
                        الرصيد:{' '}
                        <span dir="ltr" className="tabular-nums">
                          {formatYER(tx.balanceAfterYer, { showSymbol: false })}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
