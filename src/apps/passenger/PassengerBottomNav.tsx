import { History, Home, User, Wallet } from 'lucide-react';
import type { PassengerTabId } from '../../store';

interface PassengerBottomNavProps {
  activeTab: PassengerTabId;
  onChangeTab: (tab: PassengerTabId) => void;
  hasActiveTrip?: boolean;
}

const TABS: ReadonlyArray<{
  id: PassengerTabId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'trips', label: 'رحلاتي', icon: History },
  { id: 'wallet', label: 'المحفظة', icon: Wallet },
  { id: 'account', label: 'حسابي', icon: User },
];

export default function PassengerBottomNav({
  activeTab,
  onChangeTab,
  hasActiveTrip = false,
}: PassengerBottomNavProps) {
  return (
    <nav
      aria-label="التنقل الرئيسي لتطبيق الراكب"
      className="fixed right-0 bottom-0 left-0 z-[500] mx-auto max-w-md border-t border-slate-200 bg-white/98 backdrop-blur-sm"
    >
      <div className="grid grid-cols-4 px-1 pb-[env(safe-area-inset-bottom)]">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition-colors ${
                isActive ? 'text-[#1E293B]' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              {isActive ? (
                <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-[#FACC15]" />
              ) : null}
              <div className="relative">
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} />
                {tab.id === 'home' && hasActiveTrip ? (
                  <span className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#16A34A]" />
                ) : null}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
