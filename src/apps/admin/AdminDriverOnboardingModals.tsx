import { useState } from 'react';
import { Car, Save, ShieldCheck, UserPlus, X } from 'lucide-react';
import { getDataMode } from '../../services';
import { useAdminStore } from '../../store';
import type { DriverProfile, VehicleCategory } from '../../types';
import { normalizeYemenPhone } from '../../utils/phone';
import { VEHICLE_CATEGORY_LABELS } from './adminLabels';

interface VehicleFormFields {
  plateNumber: string;
  brand: string;
  model: string;
  year: string;
  color: string;
  category: VehicleCategory;
  seatsCount: string;
}

const DEFAULT_VEHICLE_FORM: VehicleFormFields = {
  plateNumber: '',
  brand: '',
  model: '',
  year: String(new Date().getFullYear()),
  color: '',
  category: 'economy',
  seatsCount: '4',
};

export function AddDriverModal({ onClose }: { onClose: () => void }) {
  const isMockMode = getDataMode() === 'mock';
  const isMutating = useAdminStore((s) => s.isMutating);
  const createDriverAccount = useAdminStore((s) => s.createDriverAccount);
  const onboardExistingUserAsDriver = useAdminStore(
    (s) => s.onboardExistingUserAsDriver,
  );

  const [mode, setMode] = useState<'create' | 'upgrade'>('create');
  const [formError, setFormError] = useState<string | null>(null);

  // Account & Profile
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('صنعاء');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Driver info
  const [licenseNumber, setLicenseNumber] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [isVerified, setIsVerified] = useState(true);

  // Vehicle info
  const [vehicle, setVehicle] = useState<VehicleFormFields>(DEFAULT_VEHICLE_FORM);

  const normalizedPreview = phone.trim() ? normalizeYemenPhone(phone) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const year = Number(vehicle.year);
    const seatsCount = Number(vehicle.seatsCount);

    if (!licenseNumber.trim()) {
      setFormError('رقم رخصة القيادة مطلوب.');
      return;
    }
    if (
      !vehicle.plateNumber.trim() ||
      !vehicle.brand.trim() ||
      !vehicle.model.trim() ||
      !vehicle.color.trim()
    ) {
      setFormError('يرجى تعبئة بيانات المركبة كاملة (اللوحة، الماركة، الموديل، اللون).');
      return;
    }
    if (!Number.isInteger(year) || year < 1990 || year > 2035) {
      setFormError('سنة صنع المركبة يجب أن تكون بين 1990 و 2035.');
      return;
    }
    if (!Number.isInteger(seatsCount) || seatsCount < 2 || seatsCount > 12) {
      setFormError('عدد المقاعد يجب أن يكون بين 2 و 12.');
      return;
    }

    if (mode === 'create') {
      if (fullName.trim().length < 2) {
        setFormError('الاسم الكامل يجب أن يكون حرفين على الأقل.');
        return;
      }
      const normPhone = normalizeYemenPhone(phone);
      if (!normPhone) {
        setFormError('رقم الهاتف اليمني غير صالح (77/78/73/71/70 — 9 أرقام).');
        return;
      }
      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setFormError('يرجى إدخال بريد إلكتروني صحيح.');
        return;
      }
      if (password.length < 8) {
        setFormError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
        return;
      }

      const ok = await createDriverAccount({
        fullName: fullName.trim(),
        phone: normPhone,
        city: city.trim() || 'صنعاء',
        email: email.trim().toLowerCase(),
        password,
        licenseNumber: licenseNumber.trim(),
        nationalId: nationalId.trim() || null,
        isVerified,
        vehicle: {
          plateNumber: vehicle.plateNumber.trim(),
          brand: vehicle.brand.trim(),
          model: vehicle.model.trim(),
          year,
          color: vehicle.color.trim(),
          category: vehicle.category,
          seatsCount,
        },
      });
      if (ok) onClose();
      return;
    }

    // Upgrade existing account mode
    if (!email.trim() && !phone.trim()) {
      setFormError('أدخل البريد الإلكتروني أو رقم الهاتف اليمني للحساب المراد ترقيته.');
      return;
    }
    if (phone.trim() && !normalizeYemenPhone(phone)) {
      setFormError('رقم الهاتف اليمني غير صالح.');
      return;
    }

    const ok = await onboardExistingUserAsDriver({
      email: email.trim().toLowerCase() || undefined,
      phone: phone.trim() ? normalizeYemenPhone(phone) ?? undefined : undefined,
      fullName: fullName.trim() || undefined,
      city: city.trim() || undefined,
      licenseNumber: licenseNumber.trim(),
      nationalId: nationalId.trim() || null,
      isVerified,
      vehicle: {
        plateNumber: vehicle.plateNumber.trim(),
        brand: vehicle.brand.trim(),
        model: vehicle.model.trim(),
        year,
        color: vehicle.color.trim(),
        category: vehicle.category,
        seatsCount,
      },
    });
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-900/65 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-[#FACC15]" />
            <div>
              <h2 className="text-base font-black">إضافة / إلحاق سائق جديد</h2>
              <p className="text-[11px] text-slate-300">
                {isMockMode
                  ? 'وضع التجربة — يُحفظ مباشرة داخل الحالة المشتركة ويظهر فوراً في الخرائط'
                  : 'وضع الإنتاج — إنشاء آمن عبر Edge Function أو ترقية حساب موجود'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 p-5">
          {!isMockMode ? (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setFormError(null);
                }}
                className={`rounded-xl py-2 text-xs font-extrabold transition ${
                  mode === 'create'
                    ? 'bg-[#1E293B] text-[#FACC15] shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                إنشاء حساب سائق جديد
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('upgrade');
                  setFormError(null);
                }}
                className={`rounded-xl py-2 text-xs font-extrabold transition ${
                  mode === 'upgrade'
                    ? 'bg-[#1E293B] text-[#FACC15] shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                ترقية حساب موجود
              </button>
            </div>
          ) : null}

          {formError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
              {formError}
            </div>
          ) : null}

          {/* Section 1: Account & Login */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-black text-[#1E293B]">
              1. {mode === 'create' ? 'بيانات الحساب والدخول' : 'البحث عن الحساب الموجود وتحديثه'}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={mode === 'create' ? 'الاسم الكامل *' : 'الاسم الكامل (اختياري للتحديث)'}>
                <input
                  type="text"
                  required={mode === 'create'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: علي الحميري"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
                />
              </FormField>

              <FormField label={mode === 'create' ? 'رقم الهاتف اليمني *' : 'رقم الهاتف اليمني (للبحث أو التحديث)'}>
                <input
                  type="tel"
                  required={mode === 'create'}
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="771234567"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1E293B]"
                />
                {phone.trim() ? (
                  <p
                    className={`mt-1 text-[10px] font-bold ${
                      normalizedPreview ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {normalizedPreview ? (
                      <span dir="ltr" className="tabular-nums">
                        {normalizedPreview}
                      </span>
                    ) : (
                      'صيغة هاتف يمني غير صالحة'
                    )}
                  </p>
                ) : null}
              </FormField>

              <FormField label={mode === 'create' ? 'البريد الإلكتروني *' : 'البريد الإلكتروني (للبحث)'}>
                <input
                  type="email"
                  required={mode === 'create'}
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="driver@example.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
                />
              </FormField>

              <FormField label="المدينة">
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="صنعاء"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
                />
              </FormField>

              {mode === 'create' ? (
                <FormField label="كلمة المرور * (8 أحرف فأكثر)">
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
                  />
                </FormField>
              ) : null}
            </div>
          </section>

          {/* Section 2: Driver ID & License */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-black text-[#1E293B]">
              2. بيانات السائق والهوية والرخصة
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="رقم رخصة القيادة *">
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="SN-DRV-2026-001"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1E293B]"
                />
              </FormField>
              <FormField label="رقم الهوية الوطنية (اختياري)">
                <input
                  type="text"
                  dir="ltr"
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  placeholder="010100112233"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1E293B]"
                />
              </FormField>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#16A34A]">
              <input
                type="checkbox"
                checked={isVerified}
                onChange={(e) => setIsVerified(e.target.checked)}
                className="h-4 w-4 accent-[#16A34A]"
              />
              <ShieldCheck className="h-4 w-4" />
              توثيق حساب السائق مباشرةً بعد الإضافة (is_verified)
            </label>
          </section>

          {/* Section 3: First Vehicle */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-black text-[#1E293B]">
              <Car className="h-4 w-4" />
              3. بيانات المركبة الأولى والفئة
            </h3>
            <VehicleFields value={vehicle} onChange={setVehicle} />
          </section>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-5 py-2.5 text-xs font-black text-[#FACC15] hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {isMutating
                ? 'جاري الحفظ...'
                : mode === 'create'
                  ? 'إنشاء وحفظ السائق'
                  : 'ترقية الحساب إلى سائق'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function VehicleModal({
  driver,
  onClose,
}: {
  driver: DriverProfile;
  onClose: () => void;
}) {
  const isMutating = useAdminStore((s) => s.isMutating);
  const upsertDriverVehicle = useAdminStore((s) => s.upsertDriverVehicle);

  const [action, setAction] = useState<'edit' | 'add'>(
    driver.vehicle ? 'edit' : 'add',
  );
  const [setActive, setSetActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<VehicleFormFields>(
    driver.vehicle
      ? {
          plateNumber: driver.vehicle.plateNumber,
          brand: driver.vehicle.brand,
          model: driver.vehicle.model,
          year: String(driver.vehicle.year),
          color: driver.vehicle.color,
          category: driver.vehicle.category,
          seatsCount: String(driver.vehicle.seatsCount),
        }
      : DEFAULT_VEHICLE_FORM,
  );

  const switchAction = (next: 'edit' | 'add') => {
    setAction(next);
    setFormError(null);
    if (next === 'add') {
      setVehicle(DEFAULT_VEHICLE_FORM);
    } else if (driver.vehicle) {
      setVehicle({
        plateNumber: driver.vehicle.plateNumber,
        brand: driver.vehicle.brand,
        model: driver.vehicle.model,
        year: String(driver.vehicle.year),
        color: driver.vehicle.color,
        category: driver.vehicle.category,
        seatsCount: String(driver.vehicle.seatsCount),
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const year = Number(vehicle.year);
    const seatsCount = Number(vehicle.seatsCount);
    if (
      !vehicle.plateNumber.trim() ||
      !vehicle.brand.trim() ||
      !vehicle.model.trim() ||
      !vehicle.color.trim()
    ) {
      setFormError('يرجى تعبئة كافة بيانات المركبة.');
      return;
    }
    if (!Number.isInteger(year) || year < 1990 || year > 2035) {
      setFormError('سنة صنع المركبة يجب أن تكون بين 1990 و 2035.');
      return;
    }
    if (!Number.isInteger(seatsCount) || seatsCount < 2 || seatsCount > 12) {
      setFormError('عدد المقاعد يجب أن يكون بين 2 و 12.');
      return;
    }

    const ok = await upsertDriverVehicle({
      driverId: driver.id,
      vehicleId: action === 'edit' && driver.vehicle ? driver.vehicle.id : null,
      plateNumber: vehicle.plateNumber.trim(),
      brand: vehicle.brand.trim(),
      model: vehicle.model.trim(),
      year,
      color: vehicle.color.trim(),
      category: vehicle.category,
      seatsCount,
      setActive,
    });

    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-[1080] flex items-center justify-center bg-slate-900/70 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
          <div>
            <h3 className="text-base font-black">إدارة مركبة السائق</h3>
            <p className="text-xs text-slate-300">{driver.profile?.fullName ?? 'سائق'}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {driver.vehicle ? (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchAction('edit')}
                className={`rounded-xl py-2 text-xs font-extrabold transition ${
                  action === 'edit'
                    ? 'bg-[#1E293B] text-[#FACC15]'
                    : 'text-slate-600'
                }`}
              >
                تعديل المركبة الحالية
              </button>
              <button
                type="button"
                onClick={() => switchAction('add')}
                className={`rounded-xl py-2 text-xs font-extrabold transition ${
                  action === 'add'
                    ? 'bg-[#1E293B] text-[#FACC15]'
                    : 'text-slate-600'
                }`}
              >
                إضافة مركبة جديدة
              </button>
            </div>
          ) : null}

          {formError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-[#DC2626]">
              {formError}
            </div>
          ) : null}

          <VehicleFields value={vehicle} onChange={setVehicle} />

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-[#1E293B]">
            <input
              type="checkbox"
              checked={setActive}
              onChange={(e) => setSetActive(e.target.checked)}
              className="h-4 w-4 accent-[#1E293B]"
            />
            تعيين هذه المركبة كمركبة نشطة للسائق (active_vehicle_id)
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-5 py-2 text-xs font-black text-[#FACC15] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {isMutating ? 'جاري الحفظ...' : 'حفظ بيانات المركبة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VehicleFields({
  value,
  onChange,
}: {
  value: VehicleFormFields;
  onChange: (next: VehicleFormFields) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <FormField label="رقم اللوحة *">
        <input
          type="text"
          required
          value={value.plateNumber}
          onChange={(e) => onChange({ ...value, plateNumber: e.target.value })}
          placeholder="مثال: صنعاء 14-99001"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
        />
      </FormField>

      <FormField label="الفئة *">
        <select
          value={value.category}
          onChange={(e) =>
            onChange({ ...value, category: e.target.value as VehicleCategory })
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#1E293B] outline-none focus:border-[#1E293B]"
        >
          <option value="economy">{VEHICLE_CATEGORY_LABELS.economy}</option>
          <option value="comfort">{VEHICLE_CATEGORY_LABELS.comfort}</option>
          <option value="family">{VEHICLE_CATEGORY_LABELS.family}</option>
        </select>
      </FormField>

      <FormField label="الماركة *">
        <input
          type="text"
          required
          value={value.brand}
          onChange={(e) => onChange({ ...value, brand: e.target.value })}
          placeholder="تويوتا"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
        />
      </FormField>

      <FormField label="الموديل *">
        <input
          type="text"
          required
          value={value.model}
          onChange={(e) => onChange({ ...value, model: e.target.value })}
          placeholder="كورولا"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
        />
      </FormField>

      <FormField label="سنة الصنع *">
        <input
          type="number"
          required
          min={1990}
          max={2035}
          dir="ltr"
          value={value.year}
          onChange={(e) => onChange({ ...value, year: e.target.value })}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1E293B]"
        />
      </FormField>

      <FormField label="اللون *">
        <input
          type="text"
          required
          value={value.color}
          onChange={(e) => onChange({ ...value, color: e.target.value })}
          placeholder="أبيض / أصفر"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1E293B]"
        />
      </FormField>

      <FormField label="عدد المقاعد (2-12)">
        <input
          type="number"
          required
          min={2}
          max={12}
          dir="ltr"
          value={value.seatsCount}
          onChange={(e) => onChange({ ...value, seatsCount: e.target.value })}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1E293B]"
        />
      </FormField>
    </div>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-bold text-slate-700">{label}</span>
      {children}
    </label>
  );
}
