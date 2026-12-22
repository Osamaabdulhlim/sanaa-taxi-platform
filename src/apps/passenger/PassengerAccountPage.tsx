import { Car, Database, LogOut, MapPin, Phone, Star, User } from 'lucide-react';
import { getDataMode } from '../../services';
import { useDriverStore, usePassengerStore } from '../../store';
import { useFormatYER } from '../../utils/useFormatYER';

export default function PassengerAccountPage() {
  const formatYER = useFormatYER();
  const passengerProfile = usePassengerStore((s) => s.passengerProfile);
  const signOutPassenger = usePassengerStore((s) => s.signOutPassenger);
  const useEasternArabicDigits = useDriverStore((s) => s.useEasternArabicDigits);
  const setUseEasternArabicDigits = useDriverStore((s) => s.setUseEasternArabicDigits);
  const dataMode = getDataMode();

  const profile = passengerProfile?.profile;

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#F3F4F6] pb-24">
      <header className="bg-[#1E293B] px-4 pt-6 pb-8 text-white">
        <div className="flex items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#FACC15] text-[#1E293B]">
            <User className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold">
              {profile?.fullName ?? 'راكب تاكسي صنعاء'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-300" dir="ltr">
              {profile?.phone ?? '—'}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-slate-800/90 p-3">
            <p className="text-[10px] text-slate-300">التقييم</p>
            <p className="mt-1 inline-flex items-center gap-1 text-sm font-extrabold text-[#FACC15]">
              <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
              <span dir="ltr" className="tabular-nums">
                {(passengerProfile?.ratingAvg ?? 5).toFixed(1)}
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-slate-800/90 p-3">
            <p className="text-[10px] text-slate-300">الرحلات</p>
            <p className="mt-1 inline-flex items-center gap-1 text-sm font-extrabold text-white">
              <Car className="h-3.5 w-3.5 text-[#FACC15]" />
              <span dir="ltr" className="tabular-nums">
                {passengerProfile?.totalTrips ?? 0}
              </span>
            </p>
          </div>
          <div className="rounded-2xl bg-slate-800/90 p-3">
            <p className="text-[10px] text-slate-300">المحفظة</p>
            <p className="mt-1 truncate text-xs font-extrabold text-[#FACC15]">
              <span dir="ltr" className="tabular-nums">
                {formatYER(passengerProfile?.walletBalanceYer ?? 0, { showSymbol: false })}
              </span>
            </p>
          </div>
        </div>
      </header>

      <main className="-mt-3 space-y-3 px-4">
        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="mb-3 text-sm font-bold text-slate-900">البيانات الأساسية</h2>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <User className="h-4 w-4" />
                الاسم
              </span>
              <span className="font-bold text-slate-900">
                {profile?.fullName ?? 'غير متوفر'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Phone className="h-4 w-4" />
                رقم الهاتف
              </span>
              <span dir="ltr" className="font-bold text-slate-900 tabular-nums">
                {profile?.phone ?? 'غير متوفر'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <MapPin className="h-4 w-4" />
                المدينة
              </span>
              <span className="font-bold text-slate-900">
                {profile?.city ?? 'صنعاء'}
              </span>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">صيغة الأرقام</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                تتزامن مباشرة بين تطبيق الراكب وتطبيق السائق
              </p>
            </div>
            <div className="flex items-center rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setUseEasternArabicDigits(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  !useEasternArabicDigits
                    ? 'bg-[#1E293B] text-[#FACC15]'
                    : 'text-slate-600'
                }`}
              >
                123
              </button>
              <button
                type="button"
                onClick={() => setUseEasternArabicDigits(true)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  useEasternArabicDigits
                    ? 'bg-[#1E293B] text-[#FACC15]'
                    : 'text-slate-600'
                }`}
              >
                ١٢٣
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1E293B]">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-slate-900">
                وضع البيانات:{' '}
                <span className="uppercase">{dataMode}</span>
              </h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                {dataMode === 'mock'
                  ? 'يعمل التطبيق على الحالة المشتركة المحلية (sharedMockState)، لذا تظهر طلباتك فوراً داخل تطبيق السائق عند التبديل إليه.'
                  : 'يعمل التطبيق متصلاً بقاعدة بيانات Supabase عبر دوال RPC المحمية.'}
              </p>
            </div>
          </div>
        </section>

        <button
          type="button"
          onClick={() => void signOutPassenger()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white py-3 text-sm font-bold text-[#DC2626] shadow-xs transition hover:bg-red-50"
        >
          <LogOut className="h-4 w-4" />
          تسجيل الخروج
        </button>
      </main>
    </div>
  );
}
