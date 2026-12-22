import type { ReactNode } from 'react';
import type { AppTabId } from '../store';
import { BottomNav } from './BottomNav';

const TAB_TITLES: Record<AppTabId, string> = {
  home: 'الرئيسية',
  map: 'الخريطة',
  support: 'الدعم',
  more: 'المزيد',
};

export interface AppShellProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  children: ReactNode;
}

export function AppShell({ activeTab, onSelectTab, children }: AppShellProps) {
  const showTopHeader = activeTab !== 'home';
  const isMapTab = activeTab === 'map';

  return (
    <div className="min-h-dvh bg-slate-200/70">
      <div className="relative mx-auto flex min-h-dvh max-w-md flex-col bg-soft-surface text-navy-dark shadow-lg">
        {showTopHeader && (
          <header className="sticky top-0 z-30 h-12 bg-navy-dark text-white">
            <div className="flex h-full items-center justify-between gap-4 px-4">
              <span className="whitespace-nowrap shrink-0 text-base font-bold tracking-wide text-taxi-yellow">
                تاكسي صنعاء
              </span>
              <h1 className="truncate text-sm font-semibold text-white">
                {TAB_TITLES[activeTab]}
              </h1>
              <span className="whitespace-nowrap shrink-0 text-xs font-medium text-slate-300">
                واجهة السائق
              </span>
            </div>
          </header>
        )}

        <main
          className={
            isMapTab
              ? 'relative w-full flex-1 pb-16'
              : `w-full flex-1 px-4 pb-24 ${showTopHeader ? 'pt-5' : 'pt-4'}`
          }
        >
          {children}
        </main>

        <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
      </div>
    </div>
  );
}
