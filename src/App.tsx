import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppShell } from './components';
import {
  HomePage,
  LoginPage,
  MapPage,
  MorePage,
  RideRequestModal,
  SupportPage,
  TripSummaryModal,
} from './features';
import { getDataMode } from './services';
import { useDriverStore, type AppTabId, type MoreSectionId } from './store';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTabId>('home');
  const [moreSection, setMoreSection] = useState<MoreSectionId>('menu');

  const isMockMode = getDataMode() === 'mock';

  const initAuth = useDriverStore((s) => s.initAuth);
  const authUser = useDriverStore((s) => s.authUser);
  const isAuthChecking = useDriverStore((s) => s.isAuthChecking);
  const showDemoLogin = useDriverStore((s) => s.showDemoLogin);
  const initializeDriverApp = useDriverStore((s) => s.initializeDriverApp);
  const incomingRequest = useDriverStore((s) => s.incomingRequest);
  const completedTripSummary = useDriverStore((s) => s.completedTripSummary);
  const driverScreenState = useDriverStore((s) => s.driverScreenState);
  const requestCountdownSec = useDriverStore((s) => s.requestCountdownSec);
  const isHandlingRequest = useDriverStore((s) => s.isHandlingRequest);
  const setRequestCountdownSec = useDriverStore((s) => s.setRequestCountdownSec);
  const acceptIncomingRequest = useDriverStore((s) => s.acceptIncomingRequest);
  const rejectIncomingRequest = useDriverStore((s) => s.rejectIncomingRequest);
  const dismissTripSummary = useDriverStore((s) => s.dismissTripSummary);

  useEffect(() => {
    const cleanupAuth = initAuth();
    if (isMockMode) {
      void initializeDriverApp();
    }
    return cleanupAuth;
  }, [initAuth, initializeDriverApp, isMockMode]);

  if (!isMockMode && isAuthChecking) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center bg-navy-dark text-white">
        <Loader2 size={32} className="animate-spin text-taxi-yellow" />
        <p className="mt-3 text-sm font-semibold text-slate-200">
          جارٍ التحقق من الجلسة...
        </p>
      </div>
    );
  }

  if ((!isMockMode && !authUser) || (isMockMode && showDemoLogin)) {
    return (
      <LoginPage
        onAuthenticated={() => {
          setActiveTab('home');
          if (isMockMode) {
            void initializeDriverApp();
          }
        }}
      />
    );
  }

  const handleSelectTab = (tab: AppTabId) => {
    setActiveTab(tab);
    if (tab === 'more') {
      setMoreSection('menu');
    }
  };

  const handleOpenMoreSection = (section: MoreSectionId) => {
    setMoreSection(section);
    setActiveTab('more');
  };

  const handleAcceptRequest = async () => {
    const accepted = await acceptIncomingRequest();
    if (accepted) {
      setActiveTab('map');
    }
    return accepted;
  };

  const handleDismissTripSummary = () => {
    dismissTripSummary();
    setActiveTab('home');
  };

  const renderActivePage = () => {
    switch (activeTab) {
      case 'home':
        return (
          <HomePage
            onOpenMoreSection={handleOpenMoreSection}
            onOpenMapTab={() => setActiveTab('map')}
          />
        );
      case 'map':
        return <MapPage />;
      case 'support':
        return <SupportPage />;
      case 'more':
        return (
          <MorePage
            section={moreSection}
            onSectionChange={setMoreSection}
          />
        );
    }
  };

  return (
    <>
      <AppShell activeTab={activeTab} onSelectTab={handleSelectTab}>
        {renderActivePage()}
      </AppShell>

      {incomingRequest && driverScreenState === 'REQUEST_RECEIVED' && (
        <RideRequestModal
          request={incomingRequest}
          countdownSec={requestCountdownSec}
          isHandling={isHandlingRequest}
          isDemoMode={isMockMode}
          onTickCountdown={setRequestCountdownSec}
          onAccept={handleAcceptRequest}
          onReject={rejectIncomingRequest}
        />
      )}

      {completedTripSummary && driverScreenState === 'TRIP_SUMMARY' && (
        <TripSummaryModal
          trip={completedTripSummary}
          onDismiss={handleDismissTripSummary}
        />
      )}
    </>
  );
}
