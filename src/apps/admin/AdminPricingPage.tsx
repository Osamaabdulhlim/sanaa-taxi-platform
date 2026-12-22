import { useMemo, useState } from 'react';
import { Calculator, Edit3, Plus, Save, X } from 'lucide-react';
import { useAdminStore } from '../../store';
import type { PricingRule, VehicleCategory } from '../../types';
import { calculateTripSettlement, estimateFareYER, useFormatYER } from '../../utils';
import { VEHICLE_CATEGORY_LABELS } from './adminLabels';

interface PricingFormState {
  id?: string;
  city: string;
  vehicleCategory: VehicleCategory;
  baseFareYer: string;
  perKmYer: string;
  perMinuteYer: string;
  minimumFareYer: string;
  commissionPercent: string;
  roundingStepYer: string;
  isActive: boolean;
}

const DEFAULT_FORM: PricingFormState = {
  city: 'صنعاء',
  vehicleCategory: 'economy',
  baseFareYer: '500',
  perKmYer: '250',
  perMinuteYer: '20',
  minimumFareYer: '1000',
  commissionPercent: '12',
  roundingStepYer: '100',
  isActive: true,
};

function ruleToForm(rule: PricingRule): PricingFormState {
  return {
    id: rule.id,
    city: rule.city,
    vehicleCategory: rule.vehicleCategory,
    baseFareYer: String(rule.baseFareYer),
    perKmYer: String(rule.perKmYer),
    perMinuteYer: String(rule.perMinuteYer),
    minimumFareYer: String(rule.minimumFareYer),
    commissionPercent: String(Number((rule.commissionRate * 100).toFixed(2))),
    roundingStepYer: String(rule.roundingStepYer),
    isActive: rule.isActive,
  };
}

export default function AdminPricingPage() {
  const formatYER = useFormatYER();
  const pricingRules = useAdminStore((s) => s.pricingRules);
  const isMutating = useAdminStore((s) => s.isMutating);
  const upsertPricingRule = useAdminStore((s) => s.upsertPricingRule);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<PricingFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [previewKm, setPreviewKm] = useState('5');
  const [previewMin, setPreviewMin] = useState('15');

  const openCreateModal = () => {
    setForm(DEFAULT_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (rule: PricingRule) => {
    setForm(ruleToForm(rule));
    setFormError(null);
    setIsModalOpen(true);
  };

  const previewRule = useMemo<PricingRule | null>(() => {
    const baseFareYer = Number(form.baseFareYer);
    const perKmYer = Number(form.perKmYer);
    const perMinuteYer = Number(form.perMinuteYer);
    const minimumFareYer = Number(form.minimumFareYer);
    const commissionPct = Number(form.commissionPercent);
    const roundingStepYer = Number(form.roundingStepYer);

    if (
      !Number.isFinite(baseFareYer) ||
      !Number.isFinite(perKmYer) ||
      !Number.isFinite(perMinuteYer) ||
      !Number.isFinite(minimumFareYer) ||
      !Number.isFinite(commissionPct) ||
      !Number.isFinite(roundingStepYer) ||
      baseFareYer < 0 ||
      perKmYer < 0 ||
      perMinuteYer < 0 ||
      minimumFareYer < 0 ||
      commissionPct < 0 ||
      commissionPct > 50 ||
      roundingStepYer <= 0
    ) {
      return null;
    }

    return {
      id: form.id ?? 'preview',
      city: form.city || 'صنعاء',
      vehicleCategory: form.vehicleCategory,
      currency: 'YER',
      baseFareYer: Math.round(baseFareYer),
      perKmYer: Math.round(perKmYer),
      perMinuteYer: Math.round(perMinuteYer),
      minimumFareYer: Math.round(minimumFareYer),
      commissionRate: commissionPct / 100,
      roundingStepYer: Math.max(1, Math.round(roundingStepYer)),
      isActive: form.isActive,
      effectiveFrom: new Date().toISOString(),
    };
  }, [form]);

  const previewEstimate = useMemo(() => {
    if (!previewRule) return null;
    const km = Math.max(0, Number(previewKm) || 0);
    const min = Math.max(0, Number(previewMin) || 0);
    const fare = estimateFareYER(km, min, previewRule);
    const settlement = calculateTripSettlement(fare, previewRule);
    return { fare, settlement, km, min };
  }, [previewRule, previewKm, previewMin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const city = form.city.trim();
    if (!city) {
      setFormError('يرجى إدخال اسم المدينة.');
      return;
    }

    const numericFields = [
      { label: 'أجرة فتح العداد', value: Number(form.baseFareYer) },
      { label: 'سعر الكيلومتر', value: Number(form.perKmYer) },
      { label: 'سعر الدقيقة', value: Number(form.perMinuteYer) },
      { label: 'الحد الأدنى للأجرة', value: Number(form.minimumFareYer) },
    ];

    for (const f of numericFields) {
      if (!Number.isInteger(f.value) || f.value < 0) {
        setFormError(`${f.label} يجب أن يكون عدداً صحيحاً غير سالب.`);
        return;
      }
    }

    const roundingStepYer = Number(form.roundingStepYer);
    if (!Number.isInteger(roundingStepYer) || roundingStepYer <= 0) {
      setFormError('خطوة التقريب يجب أن تكون عدداً صحيحاً أكبر من صفر.');
      return;
    }

    const commissionPct = Number(form.commissionPercent);
    if (!Number.isFinite(commissionPct) || commissionPct < 0 || commissionPct > 50) {
      setFormError('نسبة العمولة يجب أن تكون بين 0% و 50%.');
      return;
    }

    const ok = await upsertPricingRule({
      id: form.id,
      city,
      vehicleCategory: form.vehicleCategory,
      baseFareYer: Number(form.baseFareYer),
      perKmYer: Number(form.perKmYer),
      perMinuteYer: Number(form.perMinuteYer),
      minimumFareYer: Number(form.minimumFareYer),
      commissionRate: Number((commissionPct / 100).toFixed(4)),
      roundingStepYer,
      isActive: form.isActive,
    });

    if (ok) {
      setIsModalOpen(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#1E293B]">إدارة قواعد التسعيرة</h1>
          <p className="text-sm text-slate-600">
            تحديد التعرفة والحد الأدنى وعمولة المنصة لكل مدينة وفئة مركبة (بالريال اليمني الصحيح).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1E293B] px-4 py-2.5 text-sm font-bold text-[#FACC15] shadow-sm transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          إضافة قاعدة تسعيرة
        </button>
      </div>

      {/* Pricing Rules Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {pricingRules.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            لا توجد قواعد تسعيرة مسجلة حالياً.
          </div>
        ) : (
          pricingRules.map((rule) => {
            const sampleFare = estimateFareYER(5, 15, rule);
            const sampleSettlement = calculateTripSettlement(sampleFare, rule);
            return (
              <div
                key={rule.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-black text-[#1E293B]">
                        {rule.city} — {VEHICLE_CATEGORY_LABELS[rule.vehicleCategory]}
                      </h2>
                      <p className="text-[11px] font-medium text-slate-500">
                        خطوة التقريب:{' '}
                        <span dir="ltr" className="tabular-nums">
                          {formatYER(rule.roundingStepYer)}
                        </span>
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        rule.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-[#16A34A]'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {rule.isActive ? 'فعّالة' : 'متوقفة'}
                    </span>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                    <PriceChip label="فتح العداد" value={formatYER(rule.baseFareYer)} />
                    <PriceChip label="لكل كيلومتر" value={formatYER(rule.perKmYer)} />
                    <PriceChip label="لكل دقيقة" value={formatYER(rule.perMinuteYer)} />
                    <PriceChip label="الحد الأدنى" value={formatYER(rule.minimumFareYer)} />
                  </dl>

                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                    <div className="flex items-center justify-between font-bold text-amber-950">
                      <span>نسبة عمولة المنصة</span>
                      <span dir="ltr" className="tabular-nums">
                        {(rule.commissionRate * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-2 border-t border-amber-200/70 pt-2 text-[11px] text-amber-900">
                      <p className="font-bold">معاينة رحلة 5 كم / 15 دقيقة:</p>
                      <div className="mt-1 flex items-center justify-between">
                        <span>الأجرة التقديرية</span>
                        <span dir="ltr" className="tabular-nums font-black">
                          {formatYER(sampleFare)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>العمولة / صافي السائق</span>
                        <span dir="ltr" className="tabular-nums font-semibold">
                          {formatYER(sampleSettlement.commissionYer)} /{' '}
                          {formatYER(sampleSettlement.driverEarningYer)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openEditModal(rule)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#1E293B] transition hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  تعديل القاعدة
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Modal with Live Calculator */}
      {isModalOpen ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
              <h2 className="text-base font-black">
                {form.id ? 'تعديل قاعدة التسعيرة' : 'إضافة قاعدة تسعيرة جديدة'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
              {formError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="المدينة">
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm((s) => ({ ...s, city: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="فئة المركبة">
                  <select
                    value={form.vehicleCategory}
                    onChange={(e) =>
                      setForm((s) => ({
                        ...s,
                        vehicleCategory: e.target.value as VehicleCategory,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                  >
                    <option value="economy">{VEHICLE_CATEGORY_LABELS.economy}</option>
                    <option value="comfort">{VEHICLE_CATEGORY_LABELS.comfort}</option>
                    <option value="family">{VEHICLE_CATEGORY_LABELS.family}</option>
                  </select>
                </Field>

                <Field label="أجرة فتح العداد (ر.ي صحيح)">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    dir="ltr"
                    value={form.baseFareYer}
                    onChange={(e) => setForm((s) => ({ ...s, baseFareYer: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="تكلفة الكيلومتر (ر.ي صحيح)">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    dir="ltr"
                    value={form.perKmYer}
                    onChange={(e) => setForm((s) => ({ ...s, perKmYer: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="تكلفة الدقيقة (ر.ي صحيح)">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    dir="ltr"
                    value={form.perMinuteYer}
                    onChange={(e) => setForm((s) => ({ ...s, perMinuteYer: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="الحد الأدنى للأجرة (ر.ي صحيح)">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    dir="ltr"
                    value={form.minimumFareYer}
                    onChange={(e) => setForm((s) => ({ ...s, minimumFareYer: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="نسبة العمولة % (من 0 إلى 50)">
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    required
                    dir="ltr"
                    value={form.commissionPercent}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, commissionPercent: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>

                <Field label="خطوة التقريب (ر.ي > 0)">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    dir="ltr"
                    value={form.roundingStepYer}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, roundingStepYer: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </Field>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-[#1E293B]">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((s) => ({ ...s, isActive: e.target.checked }))}
                  className="h-4 w-4 accent-[#1E293B]"
                />
                تفعيل هذه القاعدة للرحلات الجديدة
              </label>

              {/* Live Fare Calculator */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                <div className="mb-2.5 flex items-center gap-2 text-xs font-extrabold text-blue-950">
                  <Calculator className="h-4 w-4 text-blue-700" />
                  <span>حاسبة معاينة الأجرة الفورية (estimateFareYER)</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label="المسافة (كم)">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      dir="ltr"
                      value={previewKm}
                      onChange={(e) => setPreviewKm(e.target.value)}
                      className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </Field>
                  <Field label="المدة (دقيقة)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      dir="ltr"
                      value={previewMin}
                      onChange={(e) => setPreviewMin(e.target.value)}
                      className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </Field>
                  <div className="rounded-lg bg-white px-3 py-1.5">
                    <p className="text-[10px] font-bold text-slate-500">الأجرة المقدّرة</p>
                    <p className="text-sm font-black text-[#1E293B]">
                      <span dir="ltr" className="tabular-nums">
                        {previewEstimate ? formatYER(previewEstimate.fare) : '—'}
                      </span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-white px-3 py-1.5">
                    <p className="text-[10px] font-bold text-slate-500">العمولة / السائق</p>
                    <p className="text-xs font-bold text-[#1E293B]">
                      <span dir="ltr" className="tabular-nums">
                        {previewEstimate
                          ? `${formatYER(previewEstimate.settlement.commissionYer)} / ${formatYER(previewEstimate.settlement.driverEarningYer)}`
                          : '—'}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isMutating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-5 py-2 text-xs font-bold text-[#FACC15] hover:bg-slate-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {isMutating ? 'جاري الحفظ...' : 'حفظ القاعدة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PriceChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
      <p className="text-[11px] font-bold text-slate-500">{label}</p>
      <p className="mt-0.5 text-xs font-black text-[#1E293B]">
        <span dir="ltr" className="tabular-nums">
          {value}
        </span>
      </p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-bold text-slate-700">{label}</span>
      {children}
    </label>
  );
}
