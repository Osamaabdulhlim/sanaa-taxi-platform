import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeDollarSign,
  CheckCircle2,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Route,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getDataMode, isSupabaseReady } from '../../services';
import { useAdminStore, type AdminSectionId } from '../../store';
import AdminDriversPage from './AdminDriversPage';
import AdminOverviewPage from './AdminOverviewPage';
import AdminPricingPage from './AdminPricingPage';
import AdminTicketsPage from './AdminTicketsPage';
import AdminTripsPage from './AdminTripsPage';
import AdminWalletsPage from './AdminWalletsPage';

interface NavItem {
  id: AdminSectionId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'drivers', label: 'السائقون', icon: Users },
  { id: 'trips', label: 'الرحلات', icon: Route },
  { id: 'pricing', label: 'التسعيرة', icon: BadgeDollarSign },
  { id: 'wallets', label: 'المحافظ والمالية', icon: Wallet },
  { id: 'tickets', label: 'تذاكر الدعم', icon: LifeBuoy },
];

export default function AdminApp() {
  const mode = getDataMode();
  const isMockMode = mode === 'mock';

  const activeSection = useAdminStore((s) => s.activeSection);
  const setActiveSection = useAdminStore((s) => s.setActiveSection);
  const initialize = useAdminStore((s) => s.initialize);
  const isAuthChecking = useAdminStore((s) => s.isAuthChecking);
  const authUser = useAdminStore((s) => s.authUser);
  const isAdmin = useAdminStore((s) => s.isAdmin);
  const isSigningIn = useAdminStore((s) => s.isSigningIn);
  const authError = useAdminStore((s) => s.authError);
  const signInAdmin = useAdminStore((s) => s.signInAdmin);
  const signOutAdmin = useAdminStore((s) => s.signOutAdmin);
  const stats = useAdminStore((s) => s.overviewStats);
  const error = useAdminStore((s) => s.error);
  const notice = useAdminStore((s) => s.notice);
  const clearMessages = useAdminStore((s) => s.clearMessages);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      clearMessages();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [notice, clearMessages]);

  const handleSelectSection = (section: AdminSectionId) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInAdmin(loginEmail, loginPassword);
  };

  // Supabase Auth Guard
  if (!isMockMode) {
    if (!isSupabaseReady) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh items-center justify-center bg-[#1E293B] p-6 text-white"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-800/80 p-6 text-center shadow-2xl">
            <ShieldAlert className="mx-auto h-10 w-10 text-[#FACC15]" />
            <h1 className="mt-3 text-lg font-black">إعدادات Supabase غير مكتملة</h1>
            <p className="mt-2 text-sm text-slate-300">
              تحقق من متغيرات البيئة VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY لتشغيل لوحة الإدارة
              في وضع الإنتاج.
            </p>
          </div>
        </div>
      );
    }

    if (isAuthChecking) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#1E293B] text-white"
        >
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-slate-600 border-t-[#FACC15]" />
          <p className="text-sm font-bold text-slate-200">جاري التحقق من صلاحية الإدارة...</p>
        </div>
      );
    }

    if (!authUser) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh items-center justify-center bg-[#1E293B] p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E293B] text-[#FACC15]">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-black text-[#1E293B]">لوحة تحكم تاكسي صنعاء</h1>
                <p className="text-xs text-slate-500">تسجيل دخول المشرفين (Supabase)</p>
              </div>
            </div>

            {authError ? (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
                {authError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleAdminLogin(e)} className="space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">البريد الإلكتروني</span>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">كلمة المرور</span>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <button
                type="submit"
                disabled={isSigningIn}
                className="w-full rounded-xl bg-[#1E293B] py-3 text-sm font-black text-[#FACC15] transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSigningIn ? 'جاري تسجيل الدخول...' : 'دخول إلى لوحة الإدارة'}
              </button>
            </form>
          </div>
        </div>
      );
    }

    if (!isAdmin) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh items-center justify-center bg-[#1E293B] p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-[#DC2626]">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-lg font-black text-[#1E293B]">
              صلاحية الإدارة مطلوبة للوصول إلى هذه اللوحة
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              الحساب الحالي (
              <span dir="ltr" className="font-mono text-xs">
                {authUser.email ?? authUser.id}
              </span>
              ) لا يملك دور <span dir="ltr" className="font-mono">admin</span>.
            </p>
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E293B] py-3 text-sm font-bold text-[#FACC15] hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              تسجيل الخروج
            </button>
          </div>
        </div>
      );
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#1E293B] text-white">
      <div className="flex items-center justify-between border-b border-slate-700/80 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FACC15] text-[#1E293B]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-black leading-tight">تاكسي صنعاء</p>
            <p className="text-[11px] font-medium text-slate-300">لوحة تحكم الإدارة</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const badge =
            item.id === 'drivers' && stats.unverifiedDrivers > 0
              ? stats.unverifiedDrivers
              : item.id === 'tickets' && stats.openTickets > 0
                ? stats.openTickets
                : item.id === 'trips' && stats.pendingAndActiveTrips > 0
                  ? stats.pendingAndActiveTrips
                  : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                active
                  ? 'bg-[#FACC15] text-[#1E293B] shadow-sm'
                  : 'text-slate-200 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {badge > 0 ? (
                <span
                  dir="ltr"
                  className={`tabular-nums rounded-full px-2 py-0.5 text-[10px] font-black ${
                    active ? 'bg-[#1E293B] text-[#FACC15]' : 'bg-red-500 text-white'
                  }`}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-700/80 p-4 text-xs">
        {isMockMode ? (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-center font-bold text-[#FACC15]">
            وضع التجربة
          </div>
        ) : (
          <div className="space-y-2">
            <p className="truncate text-[11px] text-slate-300" dir="ltr">
              {authUser?.email ?? 'مشرف'}
            </p>
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 font-bold text-slate-200 hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              تسجيل الخروج
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div dir="rtl" className="min-h-dvh bg-[#F1F5F9] text-[#1E293B]">
      {/* Desktop Fixed Sidebar (Right side in RTL) */}
      <aside className="fixed inset-y-0 right-0 z-40 hidden w-64 shadow-xl lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Header (trigger placed on the right so it never overlaps RoleSwitcher on the left) */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-[#1E293B] px-4 py-3 text-white shadow-md lg:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="فتح القائمة"
            className="rounded-xl bg-slate-800 p-2 text-[#FACC15] hover:bg-slate-700"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <p className="text-sm font-black leading-tight">لوحة تحكم الإدارة</p>
            <p className="text-[11px] text-slate-300">
              {NAV_ITEMS.find((i) => i.id === activeSection)?.label}
            </p>
          </div>
        </div>
        {isMockMode ? (
          <span className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-[#FACC15]">
            وضع التجربة
          </span>
        ) : null}
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-[950] flex lg:hidden">
          <div className="relative z-10 w-64 max-w-[82vw] shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/60"
          />
        </div>
      ) : null}

      {/* Main Content */}
      <main className="lg:pr-64">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:py-6">
          {/* Notice / Error Banners */}
          {error ? (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-[#DC2626] shadow-sm">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                onClick={clearMessages}
                className="rounded-lg p-1 hover:bg-red-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {notice ? (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-[#16A34A] shadow-sm">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {notice}
              </span>
              <button
                type="button"
                onClick={clearMessages}
                className="rounded-lg p-1 hover:bg-emerald-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {activeSection === 'overview' ? (
            <AdminOverviewPage />
          ) : activeSection === 'drivers' ? (
            <AdminDriversPage />
          ) : activeSection === 'trips' ? (
            <AdminTripsPage />
          ) : activeSection === 'pricing' ? (
            <AdminPricingPage />
          ) : activeSection === 'wallets' ? (
            <AdminWalletsPage />
          ) : (
            <AdminTicketsPage />
          )}
        </div>
      </main>
    </div>
  );
}
