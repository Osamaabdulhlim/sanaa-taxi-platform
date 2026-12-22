import { create } from 'zustand';
import {
  clearRouteCache,
  getAvailablePendingTrips,
  getCurrentSessionUser,
  getDataMode,
  getSharedMockState,
  isPassengerBoardedInMock,
  reloadSharedMockStateFromStorage,
  repository,
  resetMockData,
  SHARED_MOCK_STORAGE_KEY,
  signInDriverWithPassword,
  signOutDriver,
  subscribeSharedMockState,
  subscribeToAuthState,
  subscribeToDriverRealtime,
  type AuthSessionUser,
  type CreateSupportTicketInput,
} from '../services';
import { playNewRequestChime } from '../utils/sound';
import type {
  AppNotification,
  DriverProfile,
  DriverScreenState,
  PricingRule,
  SupportTicket,
  Trip,
  WalletTransaction,
} from '../types';

export const REQUEST_TIMEOUT_SEC = 15;
const PENDING_POLL_INTERVAL_MS = 7000;
const ACTIVE_TRIP_POLL_INTERVAL_MS = 5000;
const CANCELLED_TRIP_NOTICE =
  'تم إلغاء هذه الرحلة، عدتَ الآن لاستقبال الطلبات الجديدة.';
const PREFS_STORAGE_KEY = 'sanaa_driver_prefs_v1';

interface DriverUiPrefs {
  useEasternArabicDigits: boolean;
  soundAlertsEnabled: boolean;
}

function loadUiPrefs(): DriverUiPrefs {
  if (typeof window === 'undefined') {
    return { useEasternArabicDigits: false, soundAlertsEnabled: true };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { useEasternArabicDigits: false, soundAlertsEnabled: true };
    }
    const parsed = JSON.parse(raw) as Partial<DriverUiPrefs>;
    return {
      useEasternArabicDigits: Boolean(parsed.useEasternArabicDigits),
      soundAlertsEnabled:
        typeof parsed.soundAlertsEnabled === 'boolean'
          ? parsed.soundAlertsEnabled
          : true,
    };
  } catch {
    return { useEasternArabicDigits: false, soundAlertsEnabled: true };
  }
}

function saveUiPrefs(prefs: DriverUiPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // تجاهل خطأ التخزين في وضع التصفح الخاص
  }
}

export interface InitializeOptions {
  force?: boolean;
}

export interface DriverStoreState {
  driverProfile: DriverProfile | null;
  pricingRule: PricingRule | null;
  activeTrip: Trip | null;
  completedTripSummary: Trip | null;
  incomingRequest: Trip | null;
  dismissedTripIds: string[];
  requestCountdownSec: number;
  isHandlingRequest: boolean;
  isUpdatingTrip: boolean;
  trips: Trip[];
  walletTransactions: WalletTransaction[];
  notifications: AppNotification[];
  supportTickets: SupportTicket[];
  driverScreenState: DriverScreenState;
  hasInitialized: boolean;
  isLoading: boolean;
  isUpdatingStatus: boolean;
  isSubmittingTicket: boolean;
  useEasternArabicDigits: boolean;
  soundAlertsEnabled: boolean;
  authUser: AuthSessionUser | null;
  isAuthChecking: boolean;
  isAuthBusy: boolean;
  authError: string | null;
  showDemoLogin: boolean;
  passengerBoardedConfirmed: boolean;
  tripNotice: string | null;
  error: string | null;

  initAuth: () => () => void;
  signIn: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  setShowDemoLogin: (show: boolean) => void;
  clearAuthError: () => void;
  startRealtime: () => void;
  stopRealtime: () => void;
  syncActiveTripState: () => Promise<void>;
  initializeDriverApp: (options?: InitializeOptions) => Promise<void>;
  toggleOnlineStatus: () => Promise<void>;
  triggerSimulatedRequest: () => Promise<void>;
  acceptIncomingRequest: () => Promise<boolean>;
  rejectIncomingRequest: (reason?: 'manual' | 'timeout') => Promise<void>;
  markArrivedAtPickup: () => Promise<boolean>;
  startTrip: () => Promise<boolean>;
  cancelActiveTrip: (reason: string) => Promise<boolean>;
  completeActiveTrip: (
    actualDistanceKm: number,
    actualDurationMin: number,
  ) => Promise<boolean>;
  dismissTripSummary: () => void;
  setRequestCountdownSec: (seconds: number) => void;
  markNotificationRead: (id: string) => Promise<void>;
  createSupportTicket: (
    input: CreateSupportTicketInput,
  ) => Promise<SupportTicket | null>;
  resetDemoData: () => Promise<void>;
  setUseEasternArabicDigits: (enabled: boolean) => void;
  setSoundAlertsEnabled: (enabled: boolean) => void;
  clearTripNotice: () => void;
  clearError: () => void;
}

function deriveScreenState(
  driver: DriverProfile,
  activeTrip: Trip | null,
  incomingRequest: Trip | null = null,
  completedTripSummary: Trip | null = null,
): DriverScreenState {
  if (completedTripSummary) {
    return 'TRIP_SUMMARY';
  }
  if (activeTrip) {
    if (activeTrip.status === 'EN_ROUTE_TO_PICKUP') return 'EN_ROUTE_TO_PICKUP';
    if (activeTrip.status === 'ARRIVED_AT_PICKUP') return 'ARRIVED_AT_PICKUP';
    if (activeTrip.status === 'IN_PROGRESS') return 'IN_PROGRESS';
  }
  if (incomingRequest) {
    return 'REQUEST_RECEIVED';
  }
  return driver.status === 'ONLINE_IDLE' ? 'ONLINE_IDLE' : 'OFFLINE';
}

function upsertTrip(trips: Trip[], target: Trip): Trip[] {
  const exists = trips.some((t) => t.id === target.id);
  return exists
    ? trips.map((t) => (t.id === target.id ? target : t))
    : [target, ...trips];
}

function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function isCancelledTripError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /CANCELLED|ملغاة|تم إلغاء/i.test(msg);
}

function isDriverHash(): boolean {
  if (typeof window === 'undefined') return true;
  const hash = window.location.hash;
  return !hash || hash === '#' || hash === '#/' || hash.startsWith('#/driver');
}

function computeMockBoardedFlag(activeTrip: Trip | null): boolean {
  if (getDataMode() !== 'mock') return false;
  if (!activeTrip || activeTrip.status !== 'ARRIVED_AT_PICKUP') return false;
  return isPassengerBoardedInMock(activeTrip.id);
}

function cloneDriverTrips(driverId: string, trips: Trip[]): Trip[] {
  return structuredClone(
    trips.filter((t) => t.driverId === driverId || (t.status === 'PENDING' && !t.driverId)),
  );
}

function findMockActiveTrip(driverId: string, trips: Trip[]): Trip | null {
  const active = trips.find(
    (t) =>
      t.driverId === driverId &&
      (t.status === 'EN_ROUTE_TO_PICKUP' ||
        t.status === 'ARRIVED_AT_PICKUP' ||
        t.status === 'IN_PROGRESS'),
  );
  return active ? structuredClone(active) : null;
}

const initialPrefs = loadUiPrefs();
let unsubscribeRealtime: (() => void) | null = null;
let unsubscribeMockState: (() => void) | null = null;
let cleanupWindowListeners: (() => void) | null = null;
let realtimeDriverId: string | null = null;
let pendingPollTimer: number | null = null;
let activeTripPollTimer: number | null = null;
let isPollingPending = false;
let isSyncingActiveTrip = false;

function stopPendingPolling(): void {
  if (pendingPollTimer !== null) {
    window.clearInterval(pendingPollTimer);
    pendingPollTimer = null;
  }
}

function stopActiveTripPolling(): void {
  if (activeTripPollTimer !== null) {
    window.clearInterval(activeTripPollTimer);
    activeTripPollTimer = null;
  }
}

function canPollPendingTrips(state: DriverStoreState): boolean {
  return Boolean(
    getDataMode() === 'supabase' &&
      state.driverProfile &&
      state.driverProfile.isVerified &&
      state.driverProfile.status === 'ONLINE_IDLE' &&
      !state.activeTrip &&
      !state.incomingRequest &&
      !state.completedTripSummary,
  );
}

export const useDriverStore = create<DriverStoreState>((set, get) => {
  const checkPendingTripsOnce = async () => {
    if (isPollingPending || !canPollPendingTrips(get())) {
      return;
    }

    isPollingPending = true;
    try {
      const pendingTrips = await getAvailablePendingTrips();
      const latest = get();
      if (!canPollPendingTrips(latest) || pendingTrips.length === 0) {
        return;
      }

      const candidate = pendingTrips.find(
        (trip) => !latest.dismissedTripIds.includes(trip.id),
      );
      if (!candidate) {
        return;
      }

      if (latest.soundAlertsEnabled) {
        playNewRequestChime();
      }
      stopPendingPolling();
      set({
        incomingRequest: candidate,
        requestCountdownSec: REQUEST_TIMEOUT_SEC,
        driverScreenState: 'REQUEST_RECEIVED',
      });
    } catch {
      // تجاهل الأخطاء العابرة أثناء الاستعلام الدوري وإعادة المحاولة في الدورة التالية
    } finally {
      isPollingPending = false;
    }
  };

  const syncPendingPolling = () => {
    if (!canPollPendingTrips(get())) {
      stopPendingPolling();
      return;
    }

    if (pendingPollTimer !== null) {
      return;
    }

    void checkPendingTripsOnce();
    pendingPollTimer = window.setInterval(() => {
      void checkPendingTripsOnce();
    }, PENDING_POLL_INTERVAL_MS);
  };

  const syncActiveTripPolling = () => {
    if (getDataMode() !== 'supabase' || !get().activeTrip) {
      stopActiveTripPolling();
      return;
    }
    if (activeTripPollTimer !== null) {
      return;
    }
    activeTripPollTimer = window.setInterval(() => {
      if (!get().activeTrip) {
        stopActiveTripPolling();
        return;
      }
      void get().syncActiveTripState();
    }, ACTIVE_TRIP_POLL_INTERVAL_MS);
  };

  const resetCancelledActiveTrip = (
    cancelledTrip?: Trip | null,
    overrideDriver?: DriverProfile | null,
  ) => {
    const state = get();
    const baseDriver = overrideDriver ?? state.driverProfile;
    const nextDriver: DriverProfile | null = baseDriver
      ? {
          ...baseDriver,
          status:
            baseDriver.status === 'SUSPENDED' ? 'SUSPENDED' : 'ONLINE_IDLE',
        }
      : null;

    set({
      driverProfile: nextDriver,
      activeTrip: null,
      passengerBoardedConfirmed: false,
      trips: cancelledTrip ? upsertTrip(state.trips, cancelledTrip) : state.trips,
      driverScreenState: nextDriver
        ? deriveScreenState(
            nextDriver,
            null,
            state.incomingRequest,
            state.completedTripSummary,
          )
        : 'OFFLINE',
      isUpdatingTrip: false,
      error: null,
      tripNotice: CANCELLED_TRIP_NOTICE,
    });
    stopActiveTripPolling();
    syncPendingPolling();
  };

  return {
  driverProfile: null,
  pricingRule: null,
  activeTrip: null,
  completedTripSummary: null,
  incomingRequest: null,
  dismissedTripIds: [],
  requestCountdownSec: REQUEST_TIMEOUT_SEC,
  isHandlingRequest: false,
  isUpdatingTrip: false,
  trips: [],
  walletTransactions: [],
  notifications: [],
  supportTickets: [],
  driverScreenState: 'OFFLINE',
  hasInitialized: false,
  isLoading: false,
  isUpdatingStatus: false,
  isSubmittingTicket: false,
  useEasternArabicDigits: initialPrefs.useEasternArabicDigits,
  soundAlertsEnabled: initialPrefs.soundAlertsEnabled,
  authUser: null,
  isAuthChecking: getDataMode() === 'supabase',
  isAuthBusy: false,
  authError: null,
  showDemoLogin: false,
  passengerBoardedConfirmed: false,
  tripNotice: null,
  error: null,

  initAuth: () => {
    if (getDataMode() !== 'supabase') {
      set({ isAuthChecking: false, authUser: null });
      return () => {
        get().stopRealtime();
      };
    }

    set({ isAuthChecking: true });
    void getCurrentSessionUser().then((user) => {
      set({ authUser: user, isAuthChecking: false });
      if (user) {
        void get().initializeDriverApp({ force: true });
      }
    });

    const unsubscribe = subscribeToAuthState((user) => {
      const prevUser = get().authUser;
      set({ authUser: user, isAuthChecking: false });
      if (user && user.id !== prevUser?.id) {
        void get().initializeDriverApp({ force: true });
      } else if (!user && prevUser) {
        get().stopRealtime();
        set({
          driverProfile: null,
          activeTrip: null,
          completedTripSummary: null,
          incomingRequest: null,
          dismissedTripIds: [],
          trips: [],
          walletTransactions: [],
          notifications: [],
          supportTickets: [],
          driverScreenState: 'OFFLINE',
          hasInitialized: false,
        });
      }
    });

    return () => {
      unsubscribe();
      get().stopRealtime();
    };
  },

  signIn: async (email: string, password: string) => {
    if (get().isAuthBusy) return false;
    set({ isAuthBusy: true, authError: null });
    try {
      const user = await signInDriverWithPassword(email, password);
      set({ authUser: user, isAuthBusy: false, authError: null });
      await get().initializeDriverApp({ force: true });
      return true;
    } catch (err) {
      set({
        isAuthBusy: false,
        authError: toErrorMessage(err, 'تعذّر تسجيل الدخول. تحقق من بياناتك.'),
      });
      return false;
    }
  },

  signOut: async () => {
    get().stopRealtime();
    if (getDataMode() === 'mock') {
      set({ showDemoLogin: true });
      return;
    }

    set({ isAuthBusy: true });
    try {
      await signOutDriver();
    } finally {
      set({
        authUser: null,
        driverProfile: null,
        activeTrip: null,
        completedTripSummary: null,
        incomingRequest: null,
        dismissedTripIds: [],
        trips: [],
        walletTransactions: [],
        notifications: [],
        supportTickets: [],
        driverScreenState: 'OFFLINE',
        hasInitialized: false,
        isAuthBusy: false,
      });
    }
  },

  setShowDemoLogin: (show: boolean) => set({ showDemoLogin: show }),
  clearAuthError: () => set({ authError: null }),

  startRealtime: () => {
    if (!cleanupWindowListeners && typeof window !== 'undefined') {
      const handleFocus = () => {
        if (isDriverHash()) {
          void get().syncActiveTripState();
        }
      };
      const handleHashChange = () => {
        if (isDriverHash()) {
          void get().syncActiveTripState();
        }
      };
      const handleStorage = (event: StorageEvent) => {
        if (
          getDataMode() === 'mock' &&
          (event.key === SHARED_MOCK_STORAGE_KEY || event.key === null)
        ) {
          reloadSharedMockStateFromStorage();
        }
      };
      window.addEventListener('focus', handleFocus);
      window.addEventListener('hashchange', handleHashChange);
      window.addEventListener('storage', handleStorage);
      cleanupWindowListeners = () => {
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('hashchange', handleHashChange);
        window.removeEventListener('storage', handleStorage);
      };
    }

    if (getDataMode() === 'mock') {
      if (!unsubscribeMockState) {
        unsubscribeMockState = subscribeSharedMockState(() => {
          void get().syncActiveTripState();
        });
      }
      return;
    }

    const driver = get().driverProfile;
    if (!driver) return;
    if (unsubscribeRealtime && realtimeDriverId === driver.id) {
      syncActiveTripPolling();
      return;
    }

    if (unsubscribeRealtime) {
      unsubscribeRealtime();
      unsubscribeRealtime = null;
    }
    realtimeDriverId = driver.id;
    unsubscribeRealtime = subscribeToDriverRealtime(driver.id, {
      onPendingTripAvailable: (pendingTrip) => {
        const state = get();
        if (
          !canPollPendingTrips(state) ||
          state.dismissedTripIds.includes(pendingTrip.id)
        ) {
          return;
        }
        if (state.soundAlertsEnabled) {
          playNewRequestChime();
        }
        stopPendingPolling();
        set({
          incomingRequest: pendingTrip,
          requestCountdownSec: REQUEST_TIMEOUT_SEC,
          driverScreenState: 'REQUEST_RECEIVED',
        });
      },
      onAssignedTripUpdated: (updatedTrip) => {
        const state = get();
        const isCurrentActive = state.activeTrip?.id === updatedTrip.id;

        if (updatedTrip.status === 'CANCELLED') {
          if (isCurrentActive) {
            resetCancelledActiveTrip(updatedTrip);
          } else {
            set({ trips: upsertTrip(state.trips, updatedTrip) });
          }
          return;
        }

        if (
          isCurrentActive ||
          updatedTrip.status === 'EN_ROUTE_TO_PICKUP' ||
          updatedTrip.status === 'ARRIVED_AT_PICKUP' ||
          updatedTrip.status === 'IN_PROGRESS'
        ) {
          set({
            activeTrip: updatedTrip,
            trips: upsertTrip(state.trips, updatedTrip),
            driverScreenState: state.driverProfile
              ? deriveScreenState(
                  state.driverProfile,
                  updatedTrip,
                  state.incomingRequest,
                  state.completedTripSummary,
                )
              : state.driverScreenState,
          });
          syncActiveTripPolling();
        } else {
          set({ trips: upsertTrip(state.trips, updatedTrip) });
        }
      },
    });
    syncActiveTripPolling();
  },

  stopRealtime: () => {
    stopPendingPolling();
    stopActiveTripPolling();
    if (unsubscribeRealtime) {
      unsubscribeRealtime();
      unsubscribeRealtime = null;
    }
    if (unsubscribeMockState) {
      unsubscribeMockState();
      unsubscribeMockState = null;
    }
    if (cleanupWindowListeners) {
      cleanupWindowListeners();
      cleanupWindowListeners = null;
    }
    realtimeDriverId = null;
  },

  syncActiveTripState: async () => {
    if (isSyncingActiveTrip || !get().hasInitialized) return;

    if (getDataMode() === 'mock') {
      const state = get();
      const db = getSharedMockState();
      const liveDriver = structuredClone(db.driver);
      const liveActiveTrip = findMockActiveTrip(db.driver.id, db.trips);
      const liveTrips = cloneDriverTrips(db.driver.id, db.trips);
      const liveNotifications = structuredClone(
        db.notifications.filter((n) => n.recipientId === db.driver.id),
      );
      const liveWallet = structuredClone(
        db.walletTransactions.filter((tx) => tx.profileId === db.driver.id),
      );
      const liveBoarded = computeMockBoardedFlag(liveActiveTrip);

      const prevActive = state.activeTrip;
      if (prevActive && (!liveActiveTrip || liveActiveTrip.id !== prevActive.id)) {
        const matched = liveTrips.find((t) => t.id === prevActive.id);
        if (matched?.status === 'CANCELLED') {
          set({
            trips: liveTrips,
            notifications: liveNotifications,
            walletTransactions: liveWallet,
          });
          resetCancelledActiveTrip(matched, liveDriver);
          return;
        }
      }

      set({
        driverProfile: liveDriver,
        activeTrip: liveActiveTrip,
        passengerBoardedConfirmed: liveBoarded,
        trips: liveTrips,
        notifications: liveNotifications,
        walletTransactions: liveWallet,
        driverScreenState: deriveScreenState(
          liveDriver,
          liveActiveTrip,
          state.incomingRequest,
          state.completedTripSummary,
        ),
      });
      return;
    }

    isSyncingActiveTrip = true;
    try {
      const prevActive = get().activeTrip;
      const [liveActiveTrip, liveDriver] = await Promise.all([
        repository.getActiveTrip(),
        repository.getDriverProfile(),
      ]);

      if (prevActive && (!liveActiveTrip || liveActiveTrip.id !== prevActive.id)) {
        const liveTrips = await repository.getTrips();
        const matched = liveTrips.find((t) => t.id === prevActive.id);
        if (matched?.status === 'CANCELLED') {
          set({ trips: liveTrips });
          resetCancelledActiveTrip(matched, liveDriver);
          return;
        }
        set((state) => ({
          driverProfile: liveDriver,
          activeTrip: liveActiveTrip,
          passengerBoardedConfirmed: false,
          trips: liveTrips,
          driverScreenState: deriveScreenState(
            liveDriver,
            liveActiveTrip,
            state.incomingRequest,
            state.completedTripSummary,
          ),
        }));
      } else {
        set((state) => ({
          driverProfile: liveDriver,
          activeTrip: liveActiveTrip,
          trips: liveActiveTrip
            ? upsertTrip(state.trips, liveActiveTrip)
            : state.trips,
          driverScreenState: deriveScreenState(
            liveDriver,
            liveActiveTrip,
            state.incomingRequest,
            state.completedTripSummary,
          ),
        }));
      }
      syncActiveTripPolling();
      syncPendingPolling();
    } catch {
      // تجاهل الأخطاء العابرة أثناء المزامنة الدورية
    } finally {
      isSyncingActiveTrip = false;
    }
  },

  initializeDriverApp: async (options?: InitializeOptions) => {
    const { isLoading, hasInitialized } = get();
    if (isLoading) {
      return;
    }
    if (hasInitialized && !options?.force) {
      get().startRealtime();
      await get().syncActiveTripState();
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const [
        driverProfile,
        pricingRule,
        activeTrip,
        trips,
        walletTransactions,
        notifications,
        supportTickets,
      ] = await Promise.all([
        repository.getDriverProfile(),
        repository.getActivePricingRule(),
        repository.getActiveTrip(),
        repository.getTrips(),
        repository.getWalletTransactions(),
        repository.getNotifications(),
        repository.getSupportTickets(),
      ]);

      const { incomingRequest, completedTripSummary } = get();

      set({
        driverProfile,
        pricingRule,
        activeTrip,
        passengerBoardedConfirmed: computeMockBoardedFlag(activeTrip),
        trips,
        walletTransactions,
        notifications,
        supportTickets,
        driverScreenState: deriveScreenState(
          driverProfile,
          activeTrip,
          incomingRequest,
          completedTripSummary,
        ),
        hasInitialized: true,
        isLoading: false,
        error: null,
      });
      get().startRealtime();
      syncActiveTripPolling();
      syncPendingPolling();
    } catch (err) {
      stopPendingPolling();
      set({
        isLoading: false,
        error: toErrorMessage(err, 'تعذّر تحميل بيانات السائق. يرجى المحاولة مرة أخرى.'),
      });
    }
  },

  toggleOnlineStatus: async () => {
    const {
      driverProfile,
      activeTrip,
      incomingRequest,
      isUpdatingStatus,
      isHandlingRequest,
      isUpdatingTrip,
    } = get();
    if (!driverProfile || isUpdatingStatus || isHandlingRequest || isUpdatingTrip) {
      return;
    }

    if (driverProfile.status === 'SUSPENDED') {
      set({ error: 'حسابك موقوف حالياً ولا يمكن تغيير حالة الاتصال.' });
      return;
    }

    if (activeTrip || driverProfile.status === 'BUSY') {
      set({ error: 'لا يمكن تغيير حالة الاتصال أثناء وجود رحلة نشطة.' });
      return;
    }

    if (incomingRequest) {
      set({ error: 'يرجى قبول أو رفض الطلب الوارد أولاً.' });
      return;
    }

    const nextStatus =
      driverProfile.status === 'ONLINE_IDLE' ? 'OFFLINE' : 'ONLINE_IDLE';

    if (nextStatus === 'ONLINE_IDLE' && !driverProfile.isVerified) {
      set({
        error: 'حسابك بانتظار التوثيق من الإدارة ولا يمكنك الاتصال لاستقبال الطلبات حالياً.',
      });
      return;
    }

    set({ isUpdatingStatus: true, error: null });
    try {
      const updatedDriver = await repository.updateDriverStatus(nextStatus);
      set({
        driverProfile: updatedDriver,
        driverScreenState: deriveScreenState(updatedDriver, activeTrip, null, null),
        isUpdatingStatus: false,
      });
      syncPendingPolling();
    } catch (err) {
      set({
        isUpdatingStatus: false,
        error: toErrorMessage(err, 'تعذّر تحديث حالة الاتصال حالياً.'),
      });
    }
  },

  triggerSimulatedRequest: async () => {
    const {
      driverProfile,
      activeTrip,
      incomingRequest,
      completedTripSummary,
      isHandlingRequest,
      isUpdatingTrip,
    } = get();
    if (!driverProfile || isHandlingRequest || isUpdatingTrip) return;

    if (!driverProfile.isVerified) {
      set({ error: 'حسابك بانتظار التوثيق ولا يمكنك استقبال طلبات حالياً.' });
      return;
    }

    if (driverProfile.status !== 'ONLINE_IDLE') {
      set({ error: 'يجب أن تكون متصلاً ومتاحاً لاستقبال طلب جديد.' });
      return;
    }

    if (activeTrip || incomingRequest || completedTripSummary) {
      return;
    }

    set({ isHandlingRequest: true, error: null });
    try {
      const request = await repository.simulateIncomingTripRequest();
      if (get().soundAlertsEnabled) {
        playNewRequestChime();
      }
      set({
        incomingRequest: request,
        requestCountdownSec: REQUEST_TIMEOUT_SEC,
        driverScreenState: 'REQUEST_RECEIVED',
        isHandlingRequest: false,
      });
    } catch (err) {
      set({
        isHandlingRequest: false,
        error: toErrorMessage(err, 'تعذّر محاكاة طلب جديد حالياً.'),
      });
    }
  },

  acceptIncomingRequest: async () => {
    const { incomingRequest, driverProfile, isHandlingRequest } = get();
    if (!incomingRequest || !driverProfile || isHandlingRequest) {
      return false;
    }

    set({ isHandlingRequest: true, error: null });
    stopPendingPolling();
    try {
      const acceptedTrip = await repository.acceptTrip(incomingRequest.id);
      const updatedDriver: DriverProfile = {
        ...driverProfile,
        status: 'BUSY',
        updatedAt: acceptedTrip.acceptedAt ?? new Date().toISOString(),
      };

      set((state) => ({
        driverProfile: updatedDriver,
        activeTrip: acceptedTrip,
        passengerBoardedConfirmed: false,
        completedTripSummary: null,
        incomingRequest: null,
        requestCountdownSec: REQUEST_TIMEOUT_SEC,
        trips: upsertTrip(state.trips, acceptedTrip),
        driverScreenState: 'EN_ROUTE_TO_PICKUP',
        isHandlingRequest: false,
        tripNotice: null,
      }));
      syncActiveTripPolling();

      return true;
    } catch (err) {
      set((state) => ({
        incomingRequest: null,
        dismissedTripIds: state.dismissedTripIds.includes(incomingRequest.id)
          ? state.dismissedTripIds
          : [...state.dismissedTripIds, incomingRequest.id],
        requestCountdownSec: REQUEST_TIMEOUT_SEC,
        driverScreenState:
          driverProfile.status === 'ONLINE_IDLE' ? 'ONLINE_IDLE' : 'OFFLINE',
        isHandlingRequest: false,
        error: toErrorMessage(err, 'عذراً، تعذّر قبول الطلب أو لم يعد متاحاً.'),
      }));
      syncPendingPolling();
      return false;
    }
  },

  rejectIncomingRequest: async (_reason: 'manual' | 'timeout' = 'manual') => {
    const { incomingRequest, driverProfile, activeTrip, isHandlingRequest } = get();
    if (!incomingRequest || isHandlingRequest) return;

    const targetId = incomingRequest.id;
    stopPendingPolling();
    set((state) => ({
      isHandlingRequest: true,
      error: null,
      dismissedTripIds: state.dismissedTripIds.includes(targetId)
        ? state.dismissedTripIds
        : [...state.dismissedTripIds, targetId],
    }));
    try {
      await repository.rejectTrip(targetId);
    } catch (err) {
      set({
        error: toErrorMessage(err, 'حدث خطأ أثناء رفض الطلب.'),
      });
    } finally {
      set((state) => ({
        incomingRequest: null,
        requestCountdownSec: REQUEST_TIMEOUT_SEC,
        trips: state.trips.filter((t) => t.id !== targetId),
        driverScreenState: driverProfile
          ? deriveScreenState(driverProfile, activeTrip, null, null)
          : 'OFFLINE',
        isHandlingRequest: false,
      }));
      syncPendingPolling();
    }
  },

  markArrivedAtPickup: async () => {
    const { activeTrip, isUpdatingTrip } = get();
    if (!activeTrip || activeTrip.status !== 'EN_ROUTE_TO_PICKUP' || isUpdatingTrip) {
      return false;
    }

    set({ isUpdatingTrip: true, error: null });
    try {
      const updated = await repository.updateTripStatus(
        activeTrip.id,
        'ARRIVED_AT_PICKUP',
      );
      set((state) => ({
        activeTrip: updated,
        passengerBoardedConfirmed: computeMockBoardedFlag(updated),
        trips: upsertTrip(state.trips, updated),
        driverScreenState: 'ARRIVED_AT_PICKUP',
        isUpdatingTrip: false,
      }));
      return true;
    } catch (err) {
      if (isCancelledTripError(err)) {
        const liveTrips = await repository.getTrips().catch(() => get().trips);
        const cancelled = liveTrips.find((t) => t.id === activeTrip.id) ?? null;
        resetCancelledActiveTrip(cancelled);
        return false;
      }
      set({
        isUpdatingTrip: false,
        error: toErrorMessage(err, 'تعذّر تسجيل الوصول لموقع العميل.'),
      });
      return false;
    }
  },

  startTrip: async () => {
    const { activeTrip, isUpdatingTrip } = get();
    if (!activeTrip || activeTrip.status !== 'ARRIVED_AT_PICKUP' || isUpdatingTrip) {
      return false;
    }

    set({ isUpdatingTrip: true, error: null });
    try {
      const updated = await repository.updateTripStatus(
        activeTrip.id,
        'IN_PROGRESS',
      );
      set((state) => ({
        activeTrip: updated,
        passengerBoardedConfirmed: false,
        trips: upsertTrip(state.trips, updated),
        driverScreenState: 'IN_PROGRESS',
        isUpdatingTrip: false,
      }));
      return true;
    } catch (err) {
      if (isCancelledTripError(err)) {
        const liveTrips = await repository.getTrips().catch(() => get().trips);
        const cancelled = liveTrips.find((t) => t.id === activeTrip.id) ?? null;
        resetCancelledActiveTrip(cancelled);
        return false;
      }
      const liveActive = await repository.getActiveTrip().catch(() => undefined);
      if (liveActive === null) {
        const liveTrips = await repository.getTrips().catch(() => get().trips);
        const matched = liveTrips.find((t) => t.id === activeTrip.id) ?? null;
        if (matched?.status === 'CANCELLED') {
          resetCancelledActiveTrip(matched);
          return false;
        }
      }
      set({
        isUpdatingTrip: false,
        error: toErrorMessage(err, 'تعذّر بدء الرحلة حالياً.'),
      });
      return false;
    }
  },

  cancelActiveTrip: async (reason: string) => {
    const { activeTrip, isUpdatingTrip } = get();
    if (
      !activeTrip ||
      (activeTrip.status !== 'EN_ROUTE_TO_PICKUP' &&
        activeTrip.status !== 'ARRIVED_AT_PICKUP') ||
      isUpdatingTrip
    ) {
      return false;
    }

    set({ isUpdatingTrip: true, error: null });
    try {
      const cancelled = await repository.updateTripStatus(
        activeTrip.id,
        'CANCELLED',
        { cancelReason: reason },
      );

      const [updatedDriver, updatedTrips] = await Promise.all([
        repository.getDriverProfile(),
        repository.getTrips(),
      ]);

      set({
        driverProfile: updatedDriver,
        activeTrip: null,
        passengerBoardedConfirmed: false,
        trips: upsertTrip(updatedTrips, cancelled),
        driverScreenState: deriveScreenState(updatedDriver, null, null, null),
        isUpdatingTrip: false,
      });
      stopActiveTripPolling();
      syncPendingPolling();
      return true;
    } catch (err) {
      if (isCancelledTripError(err)) {
        const liveTrips = await repository.getTrips().catch(() => get().trips);
        const alreadyCancelled = liveTrips.find((t) => t.id === activeTrip.id) ?? null;
        resetCancelledActiveTrip(alreadyCancelled);
        return false;
      }
      set({
        isUpdatingTrip: false,
        error: toErrorMessage(err, 'تعذّر إلغاء الرحلة حالياً.'),
      });
      return false;
    }
  },

  completeActiveTrip: async (
    actualDistanceKm: number,
    actualDurationMin: number,
  ) => {
    const { activeTrip, isUpdatingTrip } = get();
    if (!activeTrip || activeTrip.status !== 'IN_PROGRESS' || isUpdatingTrip) {
      return false;
    }

    const safeDistanceKm = Math.max(0, Number(actualDistanceKm.toFixed(2)));
    const safeDurationMin = Math.max(1, Math.round(actualDurationMin));

    set({ isUpdatingTrip: true, error: null });
    try {
      const completed = await repository.completeTrip(
        activeTrip.id,
        safeDistanceKm,
        safeDurationMin,
      );

      const [updatedDriver, updatedTrips, updatedWallet] = await Promise.all([
        repository.getDriverProfile(),
        repository.getTrips(),
        repository.getWalletTransactions(),
      ]);

      set({
        driverProfile: updatedDriver,
        activeTrip: null,
        passengerBoardedConfirmed: false,
        completedTripSummary: completed,
        trips: upsertTrip(updatedTrips, completed),
        walletTransactions: updatedWallet,
        driverScreenState: 'TRIP_SUMMARY',
        isUpdatingTrip: false,
      });
      stopActiveTripPolling();
      return true;
    } catch (err) {
      if (isCancelledTripError(err)) {
        const liveTrips = await repository.getTrips().catch(() => get().trips);
        const cancelled = liveTrips.find((t) => t.id === activeTrip.id) ?? null;
        resetCancelledActiveTrip(cancelled);
        return false;
      }
      set({
        isUpdatingTrip: false,
        error: toErrorMessage(err, 'تعذّر إنهاء الرحلة وتسوية المحفظة.'),
      });
      return false;
    }
  },

  dismissTripSummary: () => {
    const { driverProfile } = get();
    set({
      completedTripSummary: null,
      driverScreenState:
        driverProfile?.status === 'ONLINE_IDLE' ? 'ONLINE_IDLE' : 'OFFLINE',
    });
    syncPendingPolling();
  },

  setRequestCountdownSec: (seconds: number) => {
    set({ requestCountdownSec: Math.max(0, Math.round(seconds)) });
  },

  markNotificationRead: async (id: string) => {
    const target = get().notifications.find((n) => n.id === id);
    if (!target || target.isRead) return;

    try {
      const updated = await repository.markNotificationRead(id);
      set((state) => ({
        notifications: state.notifications.map((n) =>
          n.id === id ? updated : n,
        ),
      }));
    } catch (err) {
      set({
        error: toErrorMessage(err, 'تعذّر تحديث حالة الإشعار.'),
      });
    }
  },

  createSupportTicket: async (input: CreateSupportTicketInput) => {
    if (get().isSubmittingTicket) return null;

    set({ isSubmittingTicket: true, error: null });
    try {
      const ticket = await repository.createSupportTicket(input);
      set((state) => ({
        supportTickets: [ticket, ...state.supportTickets],
        isSubmittingTicket: false,
      }));
      return ticket;
    } catch (err) {
      set({
        isSubmittingTicket: false,
        error: toErrorMessage(err, 'تعذّر إرسال تذكرة الدعم الفني حالياً.'),
      });
      return null;
    }
  },

  resetDemoData: async () => {
    if (getDataMode() !== 'mock') return;

    stopPendingPolling();
    stopActiveTripPolling();
    resetMockData();
    clearRouteCache();
    set({
      activeTrip: null,
      passengerBoardedConfirmed: false,
      completedTripSummary: null,
      incomingRequest: null,
      dismissedTripIds: [],
      requestCountdownSec: REQUEST_TIMEOUT_SEC,
      driverScreenState: 'OFFLINE',
      isHandlingRequest: false,
      isUpdatingTrip: false,
      isUpdatingStatus: false,
      isSubmittingTicket: false,
      tripNotice: null,
      error: null,
    });
    await get().initializeDriverApp({ force: true });
  },

  setUseEasternArabicDigits: (enabled: boolean) => {
    const soundAlertsEnabled = get().soundAlertsEnabled;
    saveUiPrefs({ useEasternArabicDigits: enabled, soundAlertsEnabled });
    set({ useEasternArabicDigits: enabled });
  },

  setSoundAlertsEnabled: (enabled: boolean) => {
    const useEasternArabicDigits = get().useEasternArabicDigits;
    saveUiPrefs({ useEasternArabicDigits, soundAlertsEnabled: enabled });
    set({ soundAlertsEnabled: enabled });
  },

  clearTripNotice: () => set({ tripNotice: null }),
  clearError: () => set({ error: null }),
  };
});
