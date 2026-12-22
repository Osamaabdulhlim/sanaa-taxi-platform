import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import RoleSwitcher from './components/common/RoleSwitcher';
import { getDataMode } from './services/config';

export type AppRole = 'driver' | 'passenger' | 'admin';

const DriverApp = lazy(() => import('./App'));
const PassengerApp = lazy(() => import('./apps/passenger/PassengerApp'));
const AdminApp = lazy(() => import('./apps/admin/AdminApp'));

function parseHashRole(hash: string): AppRole {
  const normalized = hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (normalized === 'passenger' || normalized.startsWith('passenger/')) {
    return 'passenger';
  }
  if (normalized === 'admin' || normalized.startsWith('admin/')) {
    return 'admin';
  }
  return 'driver';
}

function RouteFallback() {
  return (
    <div
      dir="rtl"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#1E293B] px-4 text-white"
    >
      <div className="h-9 w-9 animate-spin rounded-full border-3 border-slate-600 border-t-[#FACC15]" />
      <p className="text-sm font-semibold text-slate-200">جاري تحميل الواجهة...</p>
    </div>
  );
}

export default function RootRouter() {
  const [activeRole, setActiveRole] = useState<AppRole>(() => parseHashRole(window.location.hash));
  const isMockMode = getDataMode() === 'mock';

  useEffect(() => {
    const syncFromHash = () => {
      setActiveRole(parseHashRole(window.location.hash));
    };

    if (!window.location.hash) {
      window.location.replace('#/driver');
    }

    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const navigateToRole = useCallback((role: AppRole) => {
    const nextHash = `#/${role}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setActiveRole(role);
    }
  }, []);

  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        {activeRole === 'passenger' ? (
          <PassengerApp />
        ) : activeRole === 'admin' ? (
          <AdminApp />
        ) : (
          <DriverApp />
        )}
      </Suspense>

      {isMockMode ? <RoleSwitcher activeRole={activeRole} onNavigate={navigateToRole} /> : null}
    </>
  );
}
