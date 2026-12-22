import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, LogOut, ShieldAlert, X } from 'lucide-react';
import { getDataMode } from '../../services';
import { usePassengerStore, type PassengerTabId } from '../../store';
import PassengerAccountPage from './PassengerAccountPage';
import PassengerAuthView from './PassengerAuthView';
import PassengerBottomNav from './PassengerBottomNav';
import PassengerHomePage from './PassengerHomePage';
import PassengerTripsPage from './PassengerTripsPage';
import PassengerWalletPage from './PassengerWalletPage';

export default function PassengerApp() {
  const isMockMode = getDataMode() === 'mock';
  const [activeTab, setActiveTab] = useState<PassengerTabId>('home');
  const hasInitialized = usePassengerStore((s) => s.hasInitialized);
  const isLoading = usePassengerStore((s) => s.isLoading);
  const isAuthChecking = usePassengerStore((s) => s.isAuthChecking);
  const authUser = usePassengerStore((s) => s.authUser);
  const authRole = usePassengerStore((s) => s.authRole);
  const isMockAuthenticated = usePassengerStore((s) => s.isMockAuthenticated);
  const signOutPassenger = usePassengerStore((s) => s.signOutPassenger);
  const activeTrip = usePassengerStore((s) => s.activeTrip);
  const error = usePassengerStore((s) => s.error);
  const notice = usePassengerStore((s) => s.notice);
  const initializePassengerApp = usePassengerStore((s) => s.initializePassengerApp);
  const startLiveSync = usePassengerStore((s) => s.startLiveSync);
  const stopLiveSync = usePassengerStore((s) => s.stopLiveSync);
  const clearError = usePassengerStore((s) => s.clearError);
  const clearNotice = usePassengerStore((s) => s.clearNotice);

  const isAuthenticated = isMockMode ? isMockAuthenticated : Boolean(authUser);

  useEffect(() => {
    void initializePassengerApp();
  }, [initializePassengerApp]);

  useEffect(() => {
    if (!isAuthenticated || (!isMockMode && authRole !== 'passenger')) return;
    startLiveSync();
    return () => {
      stopLiveSync();
    };
  }, [isAuthenticated, isMockMode, authRole, startLiveSync, stopLiveSync]);

  // إخفاء تنبيه النجاح تلقائياً بعد 4 ثوانٍ
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => clearNotice(), 4000);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  if (!isMockMode && isAuthChecking) {
    return (
      <div
        dir="rtl"
        className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#1E293B] text-white"
      >
        <Loader2 className="h-9 w-9 animate-spin text-[#FACC15]" />
        <p className="text-sm font-semibold text-slate-200">
          جاري التحقق من الجلسة...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <PassengerAuthView />;
  }

  if (!isMockMode && authRole && authRole !== 'passenger') {
    const roleLabel = authRole === 'driver' ? 'سائق (driver)' : 'مدير (admin)';
    return (
      <div
        dir="rtl"
        className="flex min-h-dvh items-center justify-center bg-[#1E293B] p-4"
      >
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-base font-black text-[#1E293B]">
            هذا الحساب ليس حساب راكب
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            الحساب الحالي مسجّل بدور <strong>{roleLabel}</strong>. لاستخدام تطبيق الراكب
            في وضع الإنتاج، سجّل الدخول بحساب راكب أو أنشئ حساباً جديداً.
          </p>
          <button
            type="button"
            onClick={() => void signOutPassenger()}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E293B] py-2.5 text-sm font-bold text-[#FACC15]"
          >
            <LogOut className="h-4 w-4" />
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  if (!hasInitialized && isLoading) {
    return (
      <div
        dir="rtl"
        className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#1E293B] text-white"
      >
        <Loader2 className="h-9 w-9 animate-spin text-[#FACC15]" />
        <p className="text-sm font-semibold text-slate-200">
          جاري تحميل تطبيق الراكب...
        </p>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-dvh bg-[#E5E7EB]">
      <div className="relative mx-auto min-h-dvh max-w-md bg-[#F3F4F6] shadow-lg">
        {/* تنبيهات الأخطاء والرسائل السريعة */}
        {error ? (
          <div className="fixed top-3 right-3 left-3 z-[800] mx-auto max-w-[calc(28rem-1.5rem)]">
            <div className="flex items-start gap-2 rounded-2xl bg-[#DC2626] px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={clearError} aria-label="إغلاق التنبيه">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : notice ? (
          <div className="fixed top-3 right-3 left-3 z-[800] mx-auto max-w-[calc(28rem-1.5rem)]">
            <div className="flex items-start gap-2 rounded-2xl bg-[#16A34A] px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={clearNotice} aria-label="إغلاق التنبيه">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        {activeTab === 'home' ? (
          <PassengerHomePage />
        ) : activeTab === 'trips' ? (
          <PassengerTripsPage />
        ) : activeTab === 'wallet' ? (
          <PassengerWalletPage />
        ) : (
          <PassengerAccountPage />
        )}

        <PassengerBottomNav
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          hasActiveTrip={Boolean(activeTrip)}
        />
      </div>
    </div>
  );
}
