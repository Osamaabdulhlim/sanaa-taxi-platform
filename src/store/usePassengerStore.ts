import { create } from 'zustand';
import {
  commitSharedMockState,
  confirmPassengerBoardedInMock,
  DATA_MODE,
  getCurrentSessionUser,
  getDataMode,
  getProfileRole,
  getSharedMockState,
  passengerMockRepository,
  passengerSupabaseRepository,
  SANAA_CENTER,
  signInDriverWithPassword,
  signOutDriver,
  signUpPassenger,
  subscribeSharedMockState,
  subscribeToAuthState,
  updateMockDriverLocation,
  type AuthSessionUser,
  type CreateTripRequestInput,
  type PassengerRepository,
  type SignUpPassengerInput,
} from '../services';
import type {
  AssignedDriverCard,
  GeoPoint,
  NearbyDriverCard,
  PassengerProfile,
  PricingRule,
  Trip,
  UserRole,
  WalletTransaction,
} from '../types';
import { assertValidYemenPhone } from '../utils/phone';

export type PassengerTabId = 'home' | 'trips' | 'wallet' | 'account';

const MOCK_PASSENGER_AUTH_KEY = 'sanaa_taxi_passenger_mock_authed';

function readMockPassengerAuthed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MOCK_PASSENGER_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMockPassengerAuthed(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.localStorage.setItem(MOCK_PASSENGER_AUTH_KEY, '1');
    } else {
      window.localStorage.removeItem(MOCK_PASSENGER_AUTH_KEY);
    }
  } catch {
    // تجاهل أخطاء التخزين المؤقت
  }
}

let passengerAuthUnsubscribe: (() => void) | null = null;

const passengerRepository: PassengerRepository =
  DATA_MODE === 'supabase' ? passengerSupabaseRepository : passengerMockRepository;

const ACTIVE_TRIP_POLL_MS = 4500;
const NEARBY_POLL_MS = 12000;

let activePollTimer: number | null = null;
let sharedUnsubscribe: (() => void) | null = null;

export interface PassengerStoreState {
  passengerProfile: PassengerProfile | null;
  pricingRules: PricingRule[];
  nearbyDrivers: NearbyDriverCard[];
  activeTrip: Trip | null;
  assignedDriver: AssignedDriverCard | null;
  completedTripSummary: Trip | null;
  trips: Trip[];
  walletTransactions: WalletTransaction[];
  lastNearbyCenter: GeoPoint;
  hasInitialized: boolean;
  isLoading: boolean;
  isCreatingTrip: boolean;
  isUpdatingTrip: boolean;
  isSubmittingRating: boolean;
  boardedConfirmedTripIds: Record<string, string>;
  error: string | null;
  notice: string | null;

  authUser: AuthSessionUser | null;
  authRole: UserRole | null;
  isMockAuthenticated: boolean;
  isAuthChecking: boolean;
  isSigningIn: boolean;
  authError: string | null;
  authPendingMessage: string | null;

  initializePassengerApp: (force?: boolean) => Promise<void>;
  signInPassenger: (email: string, password: string) => Promise<boolean>;
  registerPassenger: (input: SignUpPassengerInput) => Promise<boolean>;
  quickMockPassengerLogin: () => Promise<void>;
  signOutPassenger: () => Promise<void>;
  clearAuthMessages: () => void;

  refreshAll: () => Promise<void>;
  refreshNearbyDrivers: (center?: GeoPoint) => Promise<void>;
  refreshAssignedDriver: (tripId?: string) => Promise<void>;
  syncSimulatedDriverPosition: (driverId: string, point: GeoPoint) => void;
  createTripRequest: (input: CreateTripRequestInput) => Promise<Trip | null>;
  confirmPassengerBoarded: (tripId: string) => void;
  cancelActiveTrip: (reason?: string) => Promise<boolean>;
  submitRating: (tripId: string, rating: number) => Promise<boolean>;
  dismissCompletedSummary: () => void;
  startLiveSync: () => void;
  stopLiveSync: () => void;
  clearError: () => void;
  clearNotice: () => void;
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export const usePassengerStore = create<PassengerStoreState>((set, get) => {
  const syncTripState = async (previousActiveId: string | null) => {
    const [profile, activeTrip, trips, walletTransactions] = await Promise.all([
      passengerRepository.getPassengerProfile(),
      passengerRepository.getActiveTrip(),
      passengerRepository.getTrips(),
      passengerRepository.getWalletTransactions(),
    ]);

    let assignedDriver: AssignedDriverCard | null = null;
    if (activeTrip?.driverId) {
      assignedDriver = await passengerRepository.getAssignedDriverCard(activeTrip.id);
    }

    let completedTripSummary = get().completedTripSummary;
    let notice = get().notice;

    // إذا انتقلت الرحلة النشطة السابقة إلى مكتملة أو ملغاة أثناء الانتظار
    if (previousActiveId && (!activeTrip || activeTrip.id !== previousActiveId)) {
      const finished = trips.find((t) => t.id === previousActiveId);
      if (finished?.status === 'COMPLETED') {
        completedTripSummary = finished;
        notice = 'تم إنهاء رحلتك بنجاح. يمكنك تقييم السائق الآن.';
      } else if (finished?.status === 'CANCELLED') {
        if (finished.cancelledBy === 'driver') {
          notice = 'قام السائق بإلغاء الرحلة. يمكنك طلب تاكسي آخر.';
        } else if (finished.cancelledBy === 'admin') {
          notice = 'تم إلغاء الرحلة من قبل الإدارة.';
        }
      }
    } else if (
      !activeTrip &&
      !completedTripSummary &&
      !previousActiveId &&
      trips[0]?.status === 'COMPLETED' &&
      trips[0].driverRating == null &&
      Date.now() - new Date(trips[0].completedAt ?? trips[0].requestedAt).getTime() <
        10 * 60_000
    ) {
      // عند التبديل من تطبيق السائق مباشرة بعد إكمال الرحلة
      completedTripSummary = trips[0];
    }

    set({
      passengerProfile: profile,
      activeTrip,
      assignedDriver,
      completedTripSummary,
      trips,
      walletTransactions,
      boardedConfirmedTripIds:
        getDataMode() === 'mock'
          ? { ...(getSharedMockState().boardedTripIds ?? {}) }
          : activeTrip && activeTrip.status === 'ARRIVED_AT_PICKUP'
            ? get().boardedConfirmedTripIds
            : {},
      notice,
    });
  };

  return {
    passengerProfile: null,
    pricingRules: [],
    nearbyDrivers: [],
    activeTrip: null,
    assignedDriver: null,
    completedTripSummary: null,
    trips: [],
    walletTransactions: [],
    lastNearbyCenter: SANAA_CENTER,
    hasInitialized: false,
    isLoading: false,
    isCreatingTrip: false,
    isUpdatingTrip: false,
    isSubmittingRating: false,
    boardedConfirmedTripIds: {},
    error: null,
    notice: null,

    authUser: null,
    authRole: getDataMode() === 'mock' ? 'passenger' : null,
    isMockAuthenticated: getDataMode() === 'mock' ? readMockPassengerAuthed() : false,
    isAuthChecking: getDataMode() === 'supabase',
    isSigningIn: false,
    authError: null,
    authPendingMessage: null,

    clearAuthMessages: () => set({ authError: null, authPendingMessage: null }),

    signInPassenger: async (email, password) => {
      if (get().isSigningIn) return false;
      set({ isSigningIn: true, authError: null, authPendingMessage: null });

      if (getDataMode() === 'mock') {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail || !password) {
          set({
            isSigningIn: false,
            authError: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
          });
          return false;
        }
        const db = getSharedMockState();
        if (db.passenger.profile && !db.passenger.profile.email) {
          db.passenger.profile.email = cleanEmail;
          commitSharedMockState();
        }
        writeMockPassengerAuthed(true);
        set({
          isMockAuthenticated: true,
          authRole: 'passenger',
          authUser: { id: db.passenger.id, email: db.passenger.profile?.email ?? cleanEmail },
          isSigningIn: false,
          isAuthChecking: false,
          authError: null,
        });
        await get().initializePassengerApp(true);
        return true;
      }

      try {
        const user = await signInDriverWithPassword(email, password);
        const role = await getProfileRole(user.id);
        set({
          authUser: user,
          authRole: role,
          isSigningIn: false,
          isAuthChecking: false,
          authError: null,
        });
        if (role === 'passenger') {
          await get().initializePassengerApp(true);
        }
        return true;
      } catch (err) {
        set({
          isSigningIn: false,
          authError: getErrorMessage(err, 'تعذّر تسجيل الدخول. يرجى المحاولة مجدداً.'),
        });
        return false;
      }
    },

    registerPassenger: async (input) => {
      if (get().isSigningIn) return false;
      set({ isSigningIn: true, authError: null, authPendingMessage: null });

      try {
        const fullName = input.fullName.trim();
        const city = input.city.trim() || 'صنعاء';
        const email = input.email.trim().toLowerCase();
        const normalizedPhone = assertValidYemenPhone(input.phone);

        if (fullName.length < 2) {
          throw new Error('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
        }
        if (input.password.length < 8) {
          throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
        }

        if (getDataMode() === 'mock') {
          const db = getSharedMockState();
          db.passenger.profile = {
            fullName,
            phone: normalizedPhone,
            email,
            avatarUrl: db.passenger.profile?.avatarUrl ?? null,
            city,
          };
          db.passenger.updatedAt = new Date().toISOString();
          commitSharedMockState();
          writeMockPassengerAuthed(true);
          set({
            isMockAuthenticated: true,
            authRole: 'passenger',
            authUser: { id: db.passenger.id, email },
            isSigningIn: false,
            isAuthChecking: false,
            notice: 'تم إنشاء حساب الراكب بنجاح في وضع التجربة.',
          });
          await get().initializePassengerApp(true);
          return true;
        }

        const result = await signUpPassenger({
          fullName,
          phone: normalizedPhone,
          city,
          email,
          password: input.password,
        });

        if (result.requiresEmailConfirmation) {
          set({
            isSigningIn: false,
            authUser: null,
            authPendingMessage:
              'تم إنشاء حسابك بنجاح! يرجى فتح بريدك الإلكتروني وتأكيد الحساب ثم العودة لتسجيل الدخول.',
          });
          return true;
        }

        if (result.user) {
          const role = await getProfileRole(result.user.id);
          set({
            authUser: result.user,
            authRole: role ?? 'passenger',
            isSigningIn: false,
            isAuthChecking: false,
            notice: 'أهلاً بك في تاكسي صنعاء! تم إنشاء حسابك بنجاح.',
          });
          await get().initializePassengerApp(true);
        } else {
          set({ isSigningIn: false });
        }
        return true;
      } catch (err) {
        set({
          isSigningIn: false,
          authError: getErrorMessage(err, 'تعذّر إنشاء الحساب.'),
        });
        return false;
      }
    },

    quickMockPassengerLogin: async () => {
      if (getDataMode() !== 'mock') return;
      const db = getSharedMockState();
      writeMockPassengerAuthed(true);
      set({
        isMockAuthenticated: true,
        authRole: 'passenger',
        authUser: {
          id: db.passenger.id,
          email: db.passenger.profile?.email ?? 'passenger.demo@sanaataxi.local',
        },
        authError: null,
        authPendingMessage: null,
      });
      await get().initializePassengerApp(true);
    },

    signOutPassenger: async () => {
      get().stopLiveSync();
      if (getDataMode() === 'mock') {
        writeMockPassengerAuthed(false);
        set({
          isMockAuthenticated: false,
          authUser: null,
          authRole: null,
          authError: null,
          authPendingMessage: null,
          hasInitialized: false,
        });
        return;
      }

      await signOutDriver();
      set({
        authUser: null,
        authRole: null,
        passengerProfile: null,
        activeTrip: null,
        assignedDriver: null,
        trips: [],
        walletTransactions: [],
        authError: null,
        authPendingMessage: null,
        hasInitialized: false,
      });
    },

    initializePassengerApp: async (force = false) => {
      const mode = getDataMode();

      if (mode === 'mock') {
        if (!get().isMockAuthenticated) {
          set({ isAuthChecking: false, isLoading: false, hasInitialized: true });
          return;
        }
        const db = getSharedMockState();
        set({
          isAuthChecking: false,
          authRole: 'passenger',
          authUser: {
            id: db.passenger.id,
            email: db.passenger.profile?.email ?? 'passenger.demo@sanaataxi.local',
          },
        });
      } else {
        if (!passengerAuthUnsubscribe) {
          passengerAuthUnsubscribe = subscribeToAuthState((user) => {
            void (async () => {
              if (!user) {
                set({
                  authUser: null,
                  authRole: null,
                  isAuthChecking: false,
                  hasInitialized: true,
                  passengerProfile: null,
                  activeTrip: null,
                  assignedDriver: null,
                });
                return;
              }
              const role = await getProfileRole(user.id);
              set({ authUser: user, authRole: role, isAuthChecking: false });
              if (role === 'passenger') {
                await get().initializePassengerApp(true);
              }
            })();
          });
        }

        if (!get().authUser) {
          set({ isAuthChecking: true });
          const sessionUser = await getCurrentSessionUser();
          if (!sessionUser) {
            set({
              authUser: null,
              authRole: null,
              isAuthChecking: false,
              isLoading: false,
              hasInitialized: true,
            });
            return;
          }
          const role = await getProfileRole(sessionUser.id);
          set({ authUser: sessionUser, authRole: role, isAuthChecking: false });
          if (role !== 'passenger') {
            set({ isLoading: false, hasInitialized: true });
            return;
          }
        } else if (get().authRole && get().authRole !== 'passenger') {
          set({ isAuthChecking: false, isLoading: false, hasInitialized: true });
          return;
        }
      }

      if (get().hasInitialized && !force && get().passengerProfile) {
        await get().refreshAll();
        return;
      }

      set({ isLoading: true, error: null });
      try {
        const [profile, pricingRules, activeTrip, trips, walletTransactions] =
          await Promise.all([
            passengerRepository.getPassengerProfile(),
            passengerRepository.getActivePricingRules('صنعاء'),
            passengerRepository.getActiveTrip(),
            passengerRepository.getTrips(),
            passengerRepository.getWalletTransactions(),
          ]);

        const center = activeTrip?.pickup.point ?? get().lastNearbyCenter ?? SANAA_CENTER;
        const [nearbyDrivers, assignedDriver] = await Promise.all([
          passengerRepository.getNearbyDrivers(center, 10),
          activeTrip?.driverId
            ? passengerRepository.getAssignedDriverCard(activeTrip.id)
            : Promise.resolve(null),
        ]);

        set({
          passengerProfile: profile,
          pricingRules,
          nearbyDrivers,
          activeTrip,
          assignedDriver,
          trips,
          walletTransactions,
          boardedConfirmedTripIds:
            getDataMode() === 'mock'
              ? { ...(getSharedMockState().boardedTripIds ?? {}) }
              : {},
          lastNearbyCenter: center,
          hasInitialized: true,
          isLoading: false,
        });
      } catch (err) {
        set({
          isLoading: false,
          hasInitialized: true,
          error: getErrorMessage(err, 'تعذّر تحميل بيانات تطبيق الراكب.'),
        });
      }
    },

    refreshAll: async () => {
      try {
        const prevActiveId = get().activeTrip?.id ?? null;
        await syncTripState(prevActiveId);
        const [pricingRules, nearbyDrivers] = await Promise.all([
          passengerRepository.getActivePricingRules('صنعاء'),
          passengerRepository.getNearbyDrivers(get().lastNearbyCenter, 10),
        ]);
        set({ pricingRules, nearbyDrivers });
      } catch (err) {
        set({ error: getErrorMessage(err, 'تعذّر تحديث بيانات الرحلة.') });
      }
    },

    refreshNearbyDrivers: async (center) => {
      const target = center ?? get().lastNearbyCenter ?? SANAA_CENTER;
      if (center) {
        set({ lastNearbyCenter: center });
      }
      try {
        const nearbyDrivers = await passengerRepository.getNearbyDrivers(target, 10);
        set({ nearbyDrivers });
      } catch {
        // تجاهل أخطاء تحديث الخريطة العابرة
      }
    },

    refreshAssignedDriver: async (tripId) => {
      const id = tripId ?? get().activeTrip?.id;
      if (!id) {
        set({ assignedDriver: null });
        return;
      }
      try {
        const assignedDriver = await passengerRepository.getAssignedDriverCard(id);
        set({ assignedDriver });
      } catch {
        // تجاهل
      }
    },

    syncSimulatedDriverPosition: (driverId, point) => {
      if (getDataMode() !== 'mock') return;
      updateMockDriverLocation(driverId, point);
      const currentAssigned = get().assignedDriver;
      if (currentAssigned && currentAssigned.driverId === driverId) {
        set({
          assignedDriver: {
            ...currentAssigned,
            currentLocation: { lat: point.lat, lng: point.lng },
            lastLocationUpdatedAt: new Date().toISOString(),
          },
        });
      }
    },

    createTripRequest: async (input) => {
      if (get().isCreatingTrip) return null;
      set({ isCreatingTrip: true, error: null, notice: null, completedTripSummary: null });
      try {
        const created = await passengerRepository.createTripRequest(input);
        const [profile, trips] = await Promise.all([
          passengerRepository.getPassengerProfile(),
          passengerRepository.getTrips(),
        ]);
        set({
          passengerProfile: profile,
          activeTrip: created,
          assignedDriver: null,
          trips,
          isCreatingTrip: false,
          notice: 'تم إرسال طلبك بنجاح. جاري البحث عن أقرب سائق متاح.',
        });
        return created;
      } catch (err) {
        set({
          isCreatingTrip: false,
          error: getErrorMessage(err, 'تعذّر إنشاء طلب الرحلة.'),
        });
        return null;
      }
    },

    confirmPassengerBoarded: (tripId) => {
      const currentTrip = get().activeTrip;
      if (!currentTrip || currentTrip.id !== tripId || currentTrip.status !== 'ARRIVED_AT_PICKUP') {
        return;
      }

      if (getDataMode() === 'mock') {
        const confirmedAt = confirmPassengerBoardedInMock(tripId);
        if (!confirmedAt) return;
        set((state) => ({
          boardedConfirmedTripIds: {
            ...state.boardedConfirmedTripIds,
            [tripId]: confirmedAt,
          },
          notice: 'تم تأكيد صعودك للسيارة وإبلاغ السائق. بانتظار بدء الرحلة.',
        }));
        return;
      }

      // في وضع Supabase لا نغيّر حالة الفوترة إلى IN_PROGRESS من جهة الراكب
      // التزاماً بسلامة schema، ونحفظ التأكيد محلياً فقط لحين بدء السائق للرحلة.
      const nowIso = new Date().toISOString();
      set((state) => ({
        boardedConfirmedTripIds: {
          ...state.boardedConfirmedTripIds,
          [tripId]: nowIso,
        },
        notice: 'تم تسجيل تأكيد صعودك محلياً — بانتظار ضغط السائق على بدء الرحلة.',
      }));
    },

    cancelActiveTrip: async (reason) => {
      const trip = get().activeTrip;
      if (!trip || get().isUpdatingTrip) return false;

      set({ isUpdatingTrip: true, error: null });
      try {
        await passengerRepository.cancelTripByPassenger(trip.id, reason);
        const [profile, trips, nearbyDrivers] = await Promise.all([
          passengerRepository.getPassengerProfile(),
          passengerRepository.getTrips(),
          passengerRepository.getNearbyDrivers(get().lastNearbyCenter, 10),
        ]);
        set({
          passengerProfile: profile,
          activeTrip: null,
          assignedDriver: null,
          trips,
          nearbyDrivers,
          isUpdatingTrip: false,
          notice: 'تم إلغاء الطلب بنجاح.',
        });
        return true;
      } catch (err) {
        set({
          isUpdatingTrip: false,
          error: getErrorMessage(err, 'تعذّر إلغاء الرحلة.'),
        });
        return false;
      }
    },

    submitRating: async (tripId, rating) => {
      if (get().isSubmittingRating) return false;
      set({ isSubmittingRating: true, error: null });
      try {
        const updatedTrip = await passengerRepository.submitTripRating(tripId, rating);
        const trips = await passengerRepository.getTrips();
        const currentSummary = get().completedTripSummary;
        set({
          trips,
          completedTripSummary:
            currentSummary && currentSummary.id === tripId ? updatedTrip : currentSummary,
          isSubmittingRating: false,
          notice: 'شكراً لك! تم تسجيل تقييمك للسائق بنجاح.',
        });
        return true;
      } catch (err) {
        set({
          isSubmittingRating: false,
          error: getErrorMessage(err, 'تعذّر إرسال التقييم.'),
        });
        return false;
      }
    },

    dismissCompletedSummary: () => {
      set({ completedTripSummary: null });
    },

    startLiveSync: () => {
      get().stopLiveSync();

      if (DATA_MODE === 'mock') {
        sharedUnsubscribe = subscribeSharedMockState(() => {
          void get().refreshAll();
        });
      }

      let ticks = 0;
      activePollTimer = window.setInterval(() => {
        ticks += 1;
        const hasActive = Boolean(get().activeTrip);
        if (hasActive) {
          void get().refreshAll();
        } else if (ticks * ACTIVE_TRIP_POLL_MS >= NEARBY_POLL_MS) {
          ticks = 0;
          void get().refreshNearbyDrivers();
        }
      }, ACTIVE_TRIP_POLL_MS);
    },

    stopLiveSync: () => {
      if (activePollTimer !== null) {
        window.clearInterval(activePollTimer);
        activePollTimer = null;
      }
      if (sharedUnsubscribe) {
        sharedUnsubscribe();
        sharedUnsubscribe = null;
      }
    },

    clearError: () => set({ error: null }),
    clearNotice: () => set({ notice: null }),
  };
});
