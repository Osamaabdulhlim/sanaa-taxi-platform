import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, Search, Wallet, X } from 'lucide-react';
import { useAdminStore } from '../../store';
import type { WalletTransactionType } from '../../types';
import { useFormatYER } from '../../utils';
import {
  formatDateTimeAr,
  WALLET_TX_TYPE_LABELS,
  WALLET_TX_TYPE_STYLES,
} from './adminLabels';

const ADJUSTABLE_TYPES: WalletTransactionType[] = [
  'TOP_UP',
  'BONUS',
  'WITHDRAWAL',
  'COMMISSION_DEDUCTION',
  'ADJUSTMENT',
];

function computeSignedAmount(
  type: WalletTransactionType,
  rawPositiveAmount: number,
  adjustmentDirection: 'add' | 'deduct',
): number {
  const absAmount = Math.abs(Math.round(rawPositiveAmount));
  if (type === 'TOP_UP' || type === 'BONUS' || type === 'TRIP_EARNING') {
    return absAmount;
  }
  if (type === 'WITHDRAWAL' || type === 'COMMISSION_DEDUCTION') {
    return -absAmount;
  }
  return adjustmentDirection === 'deduct' ? -absAmount : absAmount;
}

export default function AdminWalletsPage() {
  const formatYER = useFormatYER();
  const drivers = useAdminStore((s) => s.drivers);
  const passengers = useAdminStore((s) => s.passengers);
  const walletTransactions = useAdminStore((s) => s.walletTransactions);
  const isMutating = useAdminStore((s) => s.isMutating);
  const adjustWallet = useAdminStore((s) => s.adjustWallet);
  const walletShortcutTarget = useAdminStore((s) => s.walletShortcutTarget);
  const clearWalletShortcut = useAdminStore((s) => s.clearWalletShortcut);

  const [tab, setTab] = useState<'drivers' | 'passengers'>('drivers');
  const [onlyNegativeDrivers, setOnlyNegativeDrivers] = useState(false);

  const [txQuery, setTxQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | WalletTransactionType>('ALL');

  const [modalTarget, setModalTarget] = useState<{
    target: 'driver' | 'passenger';
    profileId: string;
    name: string;
    currentBalanceYer: number;
  } | null>(null);
  const [txType, setTxType] = useState<WalletTransactionType>('TOP_UP');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'add' | 'deduct'>('add');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!walletShortcutTarget) return;
    if (walletShortcutTarget.target === 'driver') {
      const drv = drivers.find((d) => d.id === walletShortcutTarget.profileId);
      if (drv) {
        setTab('drivers');
        setModalTarget({
          target: 'driver',
          profileId: drv.id,
          name: drv.profile?.fullName ?? 'سائق',
          currentBalanceYer: drv.walletBalanceYer,
        });
        setTxType('TOP_UP');
        setAdjustmentDirection('add');
        setAmountInput('');
        setDescription('');
        setModalError(null);
      }
    } else {
      const pass = passengers.find((p) => p.id === walletShortcutTarget.profileId);
      if (pass) {
        setTab('passengers');
        setModalTarget({
          target: 'passenger',
          profileId: pass.id,
          name: pass.profile?.fullName ?? 'راكب',
          currentBalanceYer: pass.walletBalanceYer,
        });
        setTxType('TOP_UP');
        setAdjustmentDirection('add');
        setAmountInput('');
        setDescription('');
        setModalError(null);
      }
    }
    clearWalletShortcut();
  }, [walletShortcutTarget, drivers, passengers, clearWalletShortcut]);

  const profileNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of drivers) {
      map.set(d.id, `${d.profile?.fullName ?? 'سائق'} (سائق)`);
    }
    for (const p of passengers) {
      map.set(p.id, `${p.profile?.fullName ?? 'راكب'} (راكب)`);
    }
    return map;
  }, [drivers, passengers]);

  const visibleDrivers = useMemo(
    () => (onlyNegativeDrivers ? drivers.filter((d) => d.walletBalanceYer < 0) : drivers),
    [drivers, onlyNegativeDrivers],
  );

  const negativeCount = useMemo(
    () => drivers.filter((d) => d.walletBalanceYer < 0).length,
    [drivers],
  );

  const filteredTx = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    return walletTransactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;
      if (!q) return true;
      const ownerName = profileNameMap.get(tx.profileId) ?? '';
      return [tx.referenceCode ?? '', tx.description, ownerName, tx.tripId ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [walletTransactions, txTypeFilter, txQuery, profileNameMap]);

  const parsedAmount = Number(amountInput);
  const isAmountValid =
    amountInput.trim() !== '' && Number.isInteger(parsedAmount) && parsedAmount > 0;
  const signedPreview = isAmountValid
    ? computeSignedAmount(txType, parsedAmount, adjustmentDirection)
    : 0;
  const nextBalancePreview = modalTarget
    ? modalTarget.currentBalanceYer + signedPreview
    : 0;
  const passengerWouldBeNegative =
    modalTarget?.target === 'passenger' && isAmountValid && nextBalancePreview < 0;

  const openAdjustModal = (target: {
    target: 'driver' | 'passenger';
    profileId: string;
    name: string;
    currentBalanceYer: number;
  }) => {
    setModalTarget(target);
    setTxType('TOP_UP');
    setAdjustmentDirection('add');
    setAmountInput('');
    setDescription('');
    setModalError(null);
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTarget) return;
    setModalError(null);

    if (!isAmountValid) {
      setModalError('أدخل مبلغاً صحيحاً موجباً أكبر من صفر (بدون كسور عشرية).');
      return;
    }
    if (passengerWouldBeNegative) {
      setModalError('لا يمكن أن يصبح رصيد محفظة الراكب سالباً.');
      return;
    }
    if (!description.trim()) {
      setModalError('يرجى كتابة سبب أو وصف واضح للحركة المالية.');
      return;
    }

    const ok = await adjustWallet({
      profileId: modalTarget.profileId,
      target: modalTarget.target,
      type: txType,
      amountYer: signedPreview,
      description: description.trim(),
    });

    if (ok) {
      setModalTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-black text-[#1E293B]">المحافظ والدفتر المالي</h1>
        <p className="text-sm text-slate-600">
          إدارة أرصدة السائقين والركاب وتنفيذ التسويات المالية ومراجعة دفتر الحركات الثابت.
        </p>
      </div>

      {/* Wallets Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('drivers')}
              className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                tab === 'drivers'
                  ? 'bg-[#1E293B] text-[#FACC15]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              محافظ السائقين ({drivers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('passengers')}
              className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                tab === 'passengers'
                  ? 'bg-[#1E293B] text-[#FACC15]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              محافظ الركاب ({passengers.length})
            </button>
          </div>

          {tab === 'drivers' ? (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-[#DC2626]">
              <input
                type="checkbox"
                checked={onlyNegativeDrivers}
                onChange={(e) => setOnlyNegativeDrivers(e.target.checked)}
                className="accent-[#DC2626]"
              />
              أرصدة سالبة فقط ({negativeCount})
            </label>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          {tab === 'drivers' ? (
            <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
              <thead className="bg-slate-50 text-xs font-extrabold text-slate-600">
                <tr>
                  <th className="px-4 py-3">السائق</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3">الرصيد الحالي</th>
                  <th className="px-4 py-3 text-left">تعديل الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleDrivers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      لا يوجد سائقون ضمن هذا الفلتر.
                    </td>
                  </tr>
                ) : (
                  visibleDrivers.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#1E293B]">
                        {d.profile?.fullName ?? 'سائق'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <span dir="ltr" className="tabular-nums">
                          {d.profile?.phone ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          dir="ltr"
                          className={`tabular-nums text-sm font-black ${
                            d.walletBalanceYer < 0
                              ? 'text-[#DC2626]'
                              : 'text-[#16A34A]'
                          }`}
                        >
                          {formatYER(d.walletBalanceYer)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-left">
                        <button
                          type="button"
                          onClick={() =>
                            openAdjustModal({
                              target: 'driver',
                              profileId: d.id,
                              name: d.profile?.fullName ?? 'سائق',
                              currentBalanceYer: d.walletBalanceYer,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-slate-800"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          شحن / تسوية
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
              <thead className="bg-slate-50 text-xs font-extrabold text-slate-600">
                <tr>
                  <th className="px-4 py-3">الراكب</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3">الرصيد الحالي</th>
                  <th className="px-4 py-3 text-left">تعديل الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {passengers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      لا يوجد ركاب مسجلون حالياً.
                    </td>
                  </tr>
                ) : (
                  passengers.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#1E293B]">
                        {p.profile?.fullName ?? 'راكب'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <span dir="ltr" className="tabular-nums">
                          {p.profile?.phone ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          dir="ltr"
                          className="tabular-nums text-sm font-black text-[#16A34A]"
                        >
                          {formatYER(p.walletBalanceYer)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-left">
                        <button
                          type="button"
                          onClick={() =>
                            openAdjustModal({
                              target: 'passenger',
                              profileId: p.id,
                              name: p.profile?.fullName ?? 'راكب',
                              currentBalanceYer: p.walletBalanceYer,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-slate-800"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          شحن / تسوية
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Transactions Ledger */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#1E293B]" />
            <h2 className="text-sm font-extrabold text-[#1E293B]">
              دفتر حركات المحفظة ({filteredTx.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={txQuery}
                onChange={(e) => setTxQuery(e.target.value)}
                placeholder="بحث برمز المرجع TRIP / ADM..."
                className="rounded-xl border border-slate-300 py-1.5 pr-8 pl-3 text-xs text-[#1E293B] outline-none focus:border-[#1E293B]"
              />
            </div>

            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value as 'ALL' | WalletTransactionType)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
            >
              <option value="ALL">جميع أنواع الحركات</option>
              {(Object.keys(WALLET_TX_TYPE_LABELS) as WalletTransactionType[]).map((t) => (
                <option key={t} value={t}>
                  {WALLET_TX_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-right text-xs">
            <thead className="bg-slate-50 font-extrabold text-slate-600">
              <tr>
                <th className="px-4 py-3">المرجع</th>
                <th className="px-4 py-3">الحساب</th>
                <th className="px-4 py-3">النوع</th>
                <th className="px-4 py-3">الوصف</th>
                <th className="px-4 py-3">المبلغ</th>
                <th className="px-4 py-3">الرصيد بعد</th>
                <th className="px-4 py-3">التاريخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    لا توجد حركات مالية مطابقة.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-[#1E293B]">
                      <span dir="ltr">{tx.referenceCode ?? '—'}</span>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-[#1E293B]">
                      {profileNameMap.get(tx.profileId) ?? tx.profileId.slice(0, 8)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${WALLET_TX_TYPE_STYLES[tx.type]}`}
                      >
                        {WALLET_TX_TYPE_LABELS[tx.type]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{tx.description}</td>
                    <td className="px-4 py-2.5">
                      <span
                        dir="ltr"
                        className={`inline-flex items-center gap-0.5 tabular-nums font-black ${
                          tx.amountYer >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {tx.amountYer >= 0 ? (
                          <ArrowDownLeft className="h-3 w-3" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                        {tx.amountYer >= 0 ? `+${formatYER(tx.amountYer)}` : formatYER(tx.amountYer)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-bold">
                      <span
                        dir="ltr"
                        className={`tabular-nums ${
                          tx.balanceAfterYer < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'
                        }`}
                      >
                        {formatYER(tx.balanceAfterYer)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500">
                      {formatDateTimeAr(tx.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Wallet Modal */}
      {modalTarget ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-black">تعديل محفظة {modalTarget.name}</h2>
                <p className="text-xs text-slate-300">
                  {modalTarget.target === 'driver' ? 'محفظة سائق' : 'محفظة راكب'} • الرصيد الحالي:{' '}
                  <span dir="ltr" className="tabular-nums font-bold text-[#FACC15]">
                    {formatYER(modalTarget.currentBalanceYer)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitAdjustment(e)} className="space-y-4 p-5">
              {modalError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-[#DC2626]">
                  {modalError}
                </div>
              ) : null}

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">نوع الحركة المالية</span>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as WalletTransactionType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#1E293B] outline-none focus:border-[#1E293B]"
                >
                  {ADJUSTABLE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {WALLET_TX_TYPE_LABELS[type]} ({type})
                    </option>
                  ))}
                </select>
              </label>

              {txType === 'ADJUSTMENT' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustmentDirection('add')}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      adjustmentDirection === 'add'
                        ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    + إضافة إلى الرصيد
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustmentDirection('deduct')}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      adjustmentDirection === 'deduct'
                        ? 'border-[#DC2626] bg-red-50 text-[#DC2626]'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    − خصم من الرصيد
                  </button>
                </div>
              ) : null}

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">
                  المبلغ (عدد صحيح موجب بالريال اليمني — تُحدَّد الإشارة تلقائياً)
                </span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  dir="ltr"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="مثال: 5000"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm tabular-nums font-bold text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">وصف / سبب الحركة (مطلوب)</span>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="مثال: إيداع نقدي رقم الإيصال #441 أو تسوية عمولة..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              {/* Balance Preview */}
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  passengerWouldBeNegative
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>قيمة الأثر على المحفظة:</span>
                  <span
                    dir="ltr"
                    className={`tabular-nums font-black ${
                      signedPreview >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {isAmountValid
                      ? signedPreview >= 0
                        ? `+${formatYER(signedPreview)}`
                        : formatYER(signedPreview)
                      : '—'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between border-t border-slate-200/80 pt-1.5">
                  <span className="font-bold">الرصيد المتوقع بعد العملية:</span>
                  <span
                    dir="ltr"
                    className={`tabular-nums text-sm font-black ${
                      nextBalancePreview < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'
                    }`}
                  >
                    {isAmountValid
                      ? formatYER(nextBalancePreview)
                      : formatYER(modalTarget.currentBalanceYer)}
                  </span>
                </div>
                {passengerWouldBeNegative ? (
                  <p className="mt-1.5 font-bold text-[#DC2626]">
                    غير مسموح: لا يمكن أن يصبح رصيد محفظة الراكب سالباً.
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isMutating || !isAmountValid || passengerWouldBeNegative || !description.trim()}
                  className="rounded-xl bg-[#1E293B] px-5 py-2 text-xs font-bold text-[#FACC15] hover:bg-slate-800 disabled:opacity-50"
                >
                  {isMutating ? 'جاري التنفيذ...' : 'اعتماد الحركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
