import { create } from 'zustand';
import {
  adminMockRepository,
  adminSupabaseRepository,
  checkIsAdminUser,
  getCurrentSessionUser,
  getDataMode,
  signInDriverWithPassword,
  signOutDriver,
  subscribeSharedMockState,
  subscribeToAuthState,
  type AdminAdjustWalletInput,
  type AdminCreateDriverInput,
  type AdminOnboardExistingDriverInput,
  type AdminOverviewStats,
  type AdminRepository,
  type AdminUpsertDriverVehicleInput,
  type AdminUpsertPricingRuleInput,
  type AuthSessionUser,
} from '../services';
import type {
  DriverProfile,
  DriverStatus,
  PassengerProfile,
  PricingRule,
  SupportTicket,
  SupportTicketStatus,
  Trip,
  WalletTransaction,
} from '../types';

export type AdminSectionId =
  | 'overview'
  | 'drivers'
  | 'trips'
  | 'pricing'
  | 'wallets'
  | 'tickets';

export interface WalletShortcutTarget {
  target: 'driver' | 'passenger';
  profileId: string;
}

export interface AdminStoreState {
  activeSection: AdminSectionId;
  overviewStats: AdminOverviewStats;
  drivers: DriverProfile[];
  passengers: PassengerProfile[];
  pricingRules: PricingRule[];
  trips: Trip[];
  walletTransactions: WalletTransaction[];
  supportTickets: SupportTicket[];

  walletShortcutTarget: WalletShortcutTarget | null;
  focusedTripId: string | null;

  hasInitialized: boolean;
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;
  notice: string | null;

  authUser: AuthSessionUser | null;
  isAdmin: boolean;
  isAuthChecking: boolean;
  isSigningIn: boolean;
  authError: string | null;

  setActiveSection: (section: AdminSectionId) => void;
  clearMessages: () => void;
  openWalletForTarget: (target: WalletShortcutTarget) => void;
  clearWalletShortcut: () => void;
  openTripDetails: (tripId: string) => void;
  clearFocusedTrip: () => void;

  initialize: () => Promise<void>;
  refreshAll: (options?: { silent?: boolean }) => Promise<void>;
  signInAdmin: (email: string, password: string) => Promise<boolean>;
  signOutAdmin: () => Promise<void>;

  createDriverAccount: (input: AdminCreateDriverInput) => Promise<boolean>;
  onboardExistingUserAsDriver: (
    input: AdminOnboardExistingDriverInput,
  ) => Promise<boolean>;
  upsertDriverVehicle: (input: AdminUpsertDriverVehicleInput) => Promise<boolean>;
  setDriverVerification: (driverId: string, isVerified: boolean) => Promise<boolean>;
  setDriverStatus: (driverId: string, status: DriverStatus) => Promise<boolean>;
  upsertPricingRule: (input: AdminUpsertPricingRuleInput) => Promise<boolean>;
  cancelTrip: (tripId: string, reason: string) => Promise<boolean>;
  adjustWallet: (input: AdminAdjustWalletInput) => Promise<boolean>;
  updateSupportTicketStatus: (
    ticketId: string,
    status: SupportTicketStatus,
    resolutionNote?: string,
  ) => Promise<boolean>;
}

const EMPTY_STATS: AdminOverviewStats = {
  totalDrivers: 0,
  onlineDrivers: 0,
  unverifiedDrivers: 0,
  activeTrips: 0,
  pendingAndActiveTrips: 0,
  totalTrips: 0,
  completedTripsToday: 0,
  completedFaresYer: 0,
  openTickets: 0,
  totalCommissionYer: 0,
};

function getActiveAdminRepository(): AdminRepository {
  return getDataMode() === 'supabase' ? adminSupabaseRepository : adminMockRepository;
}

let mockUnsubscribe: (() => void) | null = null;
let authUnsubscribe: (() => void) | null = null;

function formatErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export const useAdminStore = create<AdminStoreState>((set, get) => ({
  activeSection: 'overview',
  overviewStats: EMPTY_STATS,
  drivers: [],
  passengers: [],
  pricingRules: [],
  trips: [],
  walletTransactions: [],
  supportTickets: [],

  walletShortcutTarget: null,
  focusedTripId: null,

  hasInitialized: false,
  isLoading: false,
  isMutating: false,
  error: null,
  notice: null,

  authUser: null,
  isAdmin: getDataMode() === 'mock',
  isAuthChecking: getDataMode() === 'supabase',
  isSigningIn: false,
  authError: null,

  setActiveSection: (section) => set({ activeSection: section }),
  clearMessages: () => set({ error: null, notice: null }),

  openWalletForTarget: (target) =>
    set({
      walletShortcutTarget: target,
      activeSection: 'wallets',
    }),
  clearWalletShortcut: () => set({ walletShortcutTarget: null }),

  openTripDetails: (tripId) =>
    set({
      focusedTripId: tripId,
      activeSection: 'trips',
    }),
  clearFocusedTrip: () => set({ focusedTripId: null }),

  initialize: async () => {
    const mode = getDataMode();

    if (mode === 'mock') {
      set({ isAdmin: true, isAuthChecking: false, authError: null });
      if (!mockUnsubscribe) {
        mockUnsubscribe = subscribeSharedMockState(() => {
          void get().refreshAll({ silent: true });
        });
      }
      await get().refreshAll();
      return;
    }

    if (!authUnsubscribe) {
      authUnsubscribe = subscribeToAuthState((user) => {
        void (async () => {
          if (!user) {
            set({
              authUser: null,
              isAdmin: false,
              isAuthChecking: false,
              hasInitialized: false,
              overviewStats: EMPTY_STATS,
              drivers: [],
              passengers: [],
              pricingRules: [],
              trips: [],
              walletTransactions: [],
              supportTickets: [],
            });
            return;
          }

          set({ isAuthChecking: true, authError: null });
          const adminOk = await checkIsAdminUser(user.id);
          set({ authUser: user, isAdmin: adminOk, isAuthChecking: false });
          if (adminOk) {
            await get().refreshAll();
          }
        })();
      });
    }

    set({ isAuthChecking: true, authError: null });
    const sessionUser = await getCurrentSessionUser();
    if (!sessionUser) {
      set({ authUser: null, isAdmin: false, isAuthChecking: false, hasInitialized: true });
      return;
    }

    const adminOk = await checkIsAdminUser(sessionUser.id);
    set({
      authUser: sessionUser,
      isAdmin: adminOk,
      isAuthChecking: false,
      hasInitialized: true,
    });

    if (adminOk) {
      await get().refreshAll();
    }
  },

  refreshAll: async (options) => {
    const mode = getDataMode();
    if (mode === 'supabase' && !get().isAdmin) {
      return;
    }

    const silent = Boolean(options?.silent);
    if (!silent) {
      set({ isLoading: true, error: null });
    }

    try {
      const repo = getActiveAdminRepository();
      const [
        overviewStats,
        drivers,
        passengers,
        pricingRules,
        trips,
        walletTransactions,
        supportTickets,
      ] = await Promise.all([
        repo.getOverviewStats(),
        repo.listDrivers(),
        repo.listPassengers(),
        repo.listPricingRules(),
        repo.listTrips(),
        repo.listWalletTransactions(),
        repo.listSupportTickets(),
      ]);

      set({
        overviewStats,
        drivers,
        passengers,
        pricingRules,
        trips,
        walletTransactions,
        supportTickets,
        hasInitialized: true,
        isLoading: false,
      });
    } catch (err) {
      set({
        isLoading: false,
        hasInitialized: true,
        error: formatErrorMessage(err, 'تعذّر تحديث بيانات لوحة الإدارة.'),
      });
    }
  },

  signInAdmin: async (email, password) => {
    if (get().isSigningIn) return false;
    set({ isSigningIn: true, authError: null });
    try {
      const user = await signInDriverWithPassword(email, password);
      const adminOk = await checkIsAdminUser(user.id);
      set({
        authUser: user,
        isAdmin: adminOk,
        isSigningIn: false,
        isAuthChecking: false,
        authError: adminOk ? null : 'صلاحية الإدارة مطلوبة للوصول إلى هذه اللوحة.',
      });
      if (adminOk) {
        await get().refreshAll();
      }
      return adminOk;
    } catch (err) {
      set({
        isSigningIn: false,
        authError: formatErrorMessage(err, 'تعذّر تسجيل الدخول.'),
      });
      return false;
    }
  },

  signOutAdmin: async () => {
    await signOutDriver();
    set({
      authUser: null,
      isAdmin: getDataMode() === 'mock',
      authError: null,
      error: null,
      notice: null,
    });
  },

  createDriverAccount: async (input) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.createDriverAccount(input);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: 'تم إنشاء حساب السائق وربط مركبته بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر إنشاء حساب السائق.'),
      });
      return false;
    }
  },

  onboardExistingUserAsDriver: async (input) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.onboardExistingUserAsDriver(input);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: 'تمت ترقية الحساب إلى سائق وربط المركبة بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر ترقية الحساب إلى سائق.'),
      });
      return false;
    }
  },

  upsertDriverVehicle: async (input) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.upsertDriverVehicle(input);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: input.vehicleId
          ? 'تم تحديث بيانات المركبة بنجاح.'
          : 'تمت إضافة المركبة الجديدة وتفعيلها بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر حفظ بيانات المركبة.'),
      });
      return false;
    }
  },

  setDriverVerification: async (driverId, isVerified) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.setDriverVerification(driverId, isVerified);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: isVerified
          ? 'تم توثيق حساب السائق بنجاح.'
          : 'تم إلغاء توثيق حساب السائق.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر تحديث حالة التوثيق.'),
      });
      return false;
    }
  },

  setDriverStatus: async (driverId, status) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.setDriverStatus(driverId, status);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice:
          status === 'SUSPENDED'
            ? 'تم إيقاف حساب السائق عن استقبال الطلبات.'
            : 'تم تحديث حالة السائق التشغيلية بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر تحديث حالة السائق.'),
      });
      return false;
    }
  },

  upsertPricingRule: async (input) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.upsertPricingRule(input);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: input.id
          ? 'تم تحديث قاعدة التسعيرة بنجاح.'
          : 'تمت إضافة قاعدة تسعيرة جديدة بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر حفظ قاعدة التسعيرة.'),
      });
      return false;
    }
  },

  cancelTrip: async (tripId, reason) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.cancelTrip(tripId, reason);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: 'تم إلغاء الرحلة من قِبل الإدارة بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر إلغاء الرحلة.'),
      });
      return false;
    }
  },

  adjustWallet: async (input) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.adjustWallet(input);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: 'تم تسجيل حركة المحفظة وتحديث الرصيد بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر تنفيذ حركة المحفظة.'),
      });
      return false;
    }
  },

  updateSupportTicketStatus: async (ticketId, status, resolutionNote) => {
    if (get().isMutating) return false;
    set({ isMutating: true, error: null, notice: null });
    try {
      const repo = getActiveAdminRepository();
      await repo.updateSupportTicketStatus(ticketId, status, resolutionNote);
      await get().refreshAll({ silent: true });
      set({
        isMutating: false,
        notice: 'تم تحديث حالة تذكرة الدعم بنجاح.',
      });
      return true;
    } catch (err) {
      set({
        isMutating: false,
        error: formatErrorMessage(err, 'تعذّر تحديث تذكرة الدعم.'),
      });
      return false;
    }
  },
}));
