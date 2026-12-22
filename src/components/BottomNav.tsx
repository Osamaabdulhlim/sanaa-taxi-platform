import type { LucideIcon } from 'lucide-react';
import { Headphones, Home, Map, MoreHorizontal } from 'lucide-react';
import type { AppTabId } from '../store';

interface NavItem {
  id: AppTabId;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'map', label: 'الخريطة', icon: Map },
  { id: 'support', label: 'الدعم', icon: Headphones },
  { id: 'more', label: 'المزيد', icon: MoreHorizontal },
];

export interface BottomNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed bottom-0 inset-x-0 z-40 mx-auto max-w-md border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-16 grid-cols-4 items-center px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className="group relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-dark focus-visible:ring-offset-1"
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-10 rounded-full bg-taxi-yellow"
                />
              )}
              <Icon
                size={22}
                strokeWidth={isActive ? 2.4 : 1.8}
                className={
                  isActive
                    ? 'text-navy-dark'
                    : 'text-slate-500 transition-colors group-hover:text-navy-dark'
                }
              />
              <span
                className={`whitespace-nowrap text-[11px] leading-none tracking-tight ${
                  isActive
                    ? 'font-bold text-navy-dark'
                    : 'font-medium text-slate-500 group-hover:text-navy-dark'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
