import { SANAA_LANDMARKS_BY_ID, toTripLocation } from '../constants';
import type {
  AppNotification,
  DriverProfile,
  PassengerProfile,
  PricingRule,
  SupportTicket,
  Trip,
  TripLocation,
  TripPaymentMethod,
  Vehicle,
  WalletTransaction,
} from '../types';
import { calculateTripSettlement, estimateFareYER } from '../utils/pricing';

export const SHARED_MOCK_STORAGE_KEY = 'sanaa_taxi_shared_mock_v2';

export const DEMO_DRIVER_ID = '00000000-0000-4000-8000-00000000d001';
export const DEMO_PASSENGER_ID = '00000000-0000-4000-8000-00000000p001';
export const DEMO_VEHICLE_ID = '00000000-0000-4000-8000-00000000v001';
export const SANAA_ECONOMY_RULE_ID = '00000000-0000-4000-8000-000000000101';
export const SANAA_COMFORT_RULE_ID = '00000000-0000-4000-8000-000000000102';
export const SANAA_FAMILY_RULE_ID = '00000000-0000-4000-8000-000000000103';

export interface TripRejectionRecord {
  tripId: string;
  driverId: string;
  createdAt: string;
}

export interface SharedMockDatabase {
  driver: DriverProfile;
  /** سائقون إضافيون للعرض في خريطة الراكب ولوحة الإدارة */
  extraDrivers: DriverProfile[];
  passenger: PassengerProfile;
  vehicles: Vehicle[];
  pricingRules: PricingRule[];
  trips: Trip[];
  tripRejections: TripRejectionRecord[];
  walletTransactions: WalletTransaction[];
  notifications: AppNotification[];
  supportTickets: SupportTicket[];
  /** خريطة مؤقتة لتأكيد صعود الراكب للسيارة في وضع المحاكاة (tripId -> ISO timestamp) */
  boardedTripIds?: Record<string, string>;
  nextRequestCursor: number;
  seqCounter: number;
}

export interface MockRequestTemplate {
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  pickup: TripLocation;
  dropoff: TripLocation;
  pickupDistanceKm: number;
  pickupEtaMin: number;
  tripDistanceKm: number;
  estimatedDurationMin: number;
  paymentMethod: TripPaymentMethod;
}

const landmark = (id: string): TripLocation => toTripLocation(SANAA_LANDMARKS_BY_ID[id]);

export const MOCK_REQUEST_TEMPLATES: MockRequestTemplate[] = [
  {
    passengerId: DEMO_PASSENGER_ID,
    passengerName: 'أحمد العولقي',
    passengerPhone: '771234567',
    pickup: landmark('university'),
    dropoff: landmark('hadda'),
    pickupDistanceKm: 1.4,
    pickupEtaMin: 5,
    tripDistanceKm: 5.8,
    estimatedDurationMin: 18,
    paymentMethod: 'cash',
  },
  {
    passengerId: DEMO_PASSENGER_ID,
    passengerName: 'سارة المقطري',
    passengerPhone: '773456789',
    pickup: landmark('tahrir'),
    dropoff: landmark('sixty-west'),
    pickupDistanceKm: 0.9,
    pickupEtaMin: 4,
    tripDistanceKm: 4.5,
    estimatedDurationMin: 14,
    paymentMethod: 'wallet',
  },
  {
    passengerId: DEMO_PASSENGER_ID,
    passengerName: 'محمد الهمداني',
    passengerPhone: '777654321',
    pickup: landmark('bab-al-yemen'),
    dropoff: landmark('asbahi'),
    pickupDistanceKm: 2.1,
    pickupEtaMin: 7,
    tripDistanceKm: 7.4,
    estimatedDurationMin: 22,
    paymentMethod: 'cash',
  },
  {
    passengerId: DEMO_PASSENGER_ID,
    passengerName: 'ندى الصنعاني',
    passengerPhone: '770112233',
    pickup: landmark('asr'),
    dropoff: landmark('misbahi'),
    pickupDistanceKm: 1.8,
    pickupEtaMin: 6,
    tripDistanceKm: 8.6,
    estimatedDurationMin: 25,
    paymentMethod: 'wallet',
  },
  {
    passengerId: DEMO_PASSENGER_ID,
    passengerName: 'خالد الشرعبي',
    passengerPhone: '775998877',
    pickup: landmark('zubairi'),
    dropoff: landmark('tahrir'),
    pickupDistanceKm: 0.7,
    pickupEtaMin: 3,
    tripDistanceKm: 2.1,
    estimatedDurationMin: 8,
    paymentMethod: 'cash',
  },
];

function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function buildInitialSharedMockState(): SharedMockDatabase {
  const pricingRules: PricingRule[] = [
    {
      id: SANAA_ECONOMY_RULE_ID,
      city: 'صنعاء',
      vehicleCategory: 'economy',
      currency: 'YER',
      baseFareYer: 500,
      perKmYer: 250,
      perMinuteYer: 20,
      minimumFareYer: 1000,
      commissionRate: 0.12,
      roundingStepYer: 100,
      isActive: true,
      effectiveFrom: minutesAgoIso(60 * 24 * 30),
      effectiveTo: null,
    },
    {
      id: SANAA_COMFORT_RULE_ID,
      city: 'صنعاء',
      vehicleCategory: 'comfort',
      currency: 'YER',
      baseFareYer: 700,
      perKmYer: 320,
      perMinuteYer: 25,
      minimumFareYer: 1500,
      commissionRate: 0.12,
      roundingStepYer: 100,
      isActive: true,
      effectiveFrom: minutesAgoIso(60 * 24 * 30),
      effectiveTo: null,
    },
    {
      id: SANAA_FAMILY_RULE_ID,
      city: 'صنعاء',
      vehicleCategory: 'family',
      currency: 'YER',
      baseFareYer: 900,
      perKmYer: 400,
      perMinuteYer: 30,
      minimumFareYer: 2000,
      commissionRate: 0.12,
      roundingStepYer: 100,
      isActive: true,
      effectiveFrom: minutesAgoIso(60 * 24 * 30),
      effectiveTo: null,
    },
  ];

  const rule = pricingRules[0];

  const vehicles: Vehicle[] = [
    {
      id: DEMO_VEHICLE_ID,
      driverId: DEMO_DRIVER_ID,
      plateNumber: 'صنعاء 14-82735',
      brand: 'تويوتا',
      model: 'كورولا',
      year: 2018,
      color: 'أبيض / أصفر',
      category: 'economy',
      seatsCount: 4,
      isActive: true,
      createdAt: minutesAgoIso(60 * 24 * 120),
      updatedAt: minutesAgoIso(60 * 24 * 10),
    },
    {
      id: '00000000-0000-4000-8000-00000000v002',
      driverId: '00000000-0000-4000-8000-00000000d002',
      plateNumber: 'صنعاء 12-55410',
      brand: 'هيونداي',
      model: 'إلنترا',
      year: 2020,
      color: 'فضي',
      category: 'comfort',
      seatsCount: 4,
      isActive: true,
      createdAt: minutesAgoIso(60 * 24 * 90),
      updatedAt: minutesAgoIso(60 * 24 * 5),
    },
    {
      id: '00000000-0000-4000-8000-00000000v003',
      driverId: '00000000-0000-4000-8000-00000000d003',
      plateNumber: 'صنعاء 10-77128',
      brand: 'تويوتا',
      model: 'فورتشنر',
      year: 2019,
      color: 'أبيض',
      category: 'family',
      seatsCount: 7,
      isActive: true,
      createdAt: minutesAgoIso(60 * 24 * 60),
      updatedAt: minutesAgoIso(60 * 24 * 4),
    },
  ];

  const completedTrip1Fare = estimateFareYER(5.2, 16, rule);
  const completedTrip1Settlement = calculateTripSettlement(completedTrip1Fare, rule);
  const completedTrip2Fare = estimateFareYER(8.4, 24, rule);
  const completedTrip2Settlement = calculateTripSettlement(completedTrip2Fare, rule);
  const completedTrip3Fare = estimateFareYER(2.0, 8, rule);
  const completedTrip3Settlement = calculateTripSettlement(completedTrip3Fare, rule);

  const openingBalance = 15000;
  const afterTopUp = openingBalance;
  const afterTrip1 = afterTopUp - completedTrip1Settlement.commissionYer;
  const afterTrip2Earn = afterTrip1 + completedTrip2Settlement.finalFareYer;
  const afterTrip2 = afterTrip2Earn - completedTrip2Settlement.commissionYer;
  const afterTrip3 = afterTrip2 - completedTrip3Settlement.commissionYer;

  const driver: DriverProfile = {
    id: DEMO_DRIVER_ID,
    licenseNumber: 'SN-DRV-2024-4412',
    nationalId: '010100998877',
    isVerified: true,
    status: 'OFFLINE',
    ratingAvg: 4.86,
    totalTrips: 142,
    currentLocation: landmark('tahrir').point,
    lastLocationUpdatedAt: minutesAgoIso(2),
    activeVehicleId: DEMO_VEHICLE_ID,
    vehicle: vehicles[0],
    walletBalanceYer: afterTrip3,
    profile: {
      fullName: 'عبدالرحمن المتوكل',
      phone: '774556677',
      email: 'driver.demo@sanaataxi.local',
      avatarUrl: null,
      city: 'صنعاء',
    },
    createdAt: minutesAgoIso(60 * 24 * 120),
    updatedAt: minutesAgoIso(2),
  };

  const extraDrivers: DriverProfile[] = [
    {
      id: '00000000-0000-4000-8000-00000000d002',
      licenseNumber: 'SN-DRV-2024-5120',
      nationalId: '010100887766',
      isVerified: true,
      status: 'ONLINE_IDLE',
      ratingAvg: 4.92,
      totalTrips: 89,
      currentLocation: landmark('zubairi').point,
      lastLocationUpdatedAt: minutesAgoIso(1),
      activeVehicleId: vehicles[1].id,
      vehicle: vehicles[1],
      walletBalanceYer: 8500,
      profile: {
        fullName: 'صادق القاسمي',
        phone: '773001122',
        email: 'driver2.demo@sanaataxi.local',
        avatarUrl: null,
        city: 'صنعاء',
      },
      createdAt: minutesAgoIso(60 * 24 * 90),
      updatedAt: minutesAgoIso(1),
    },
    {
      id: '00000000-0000-4000-8000-00000000d003',
      licenseNumber: 'SN-DRV-2025-1004',
      nationalId: '010100776655',
      isVerified: false,
      status: 'OFFLINE',
      ratingAvg: 4.75,
      totalTrips: 12,
      currentLocation: landmark('misbahi').point,
      lastLocationUpdatedAt: minutesAgoIso(15),
      activeVehicleId: vehicles[2].id,
      vehicle: vehicles[2],
      walletBalanceYer: 3000,
      profile: {
        fullName: 'وليد الحمادي',
        phone: '771998811',
        email: 'driver3.demo@sanaataxi.local',
        avatarUrl: null,
        city: 'صنعاء',
      },
      createdAt: minutesAgoIso(60 * 24 * 30),
      updatedAt: minutesAgoIso(15),
    },
  ];

  const passenger: PassengerProfile = {
    id: DEMO_PASSENGER_ID,
    walletBalanceYer: 12000,
    ratingAvg: 4.9,
    totalTrips: 24,
    profile: {
      fullName: 'أحمد العولقي',
      phone: '771234567',
      email: 'passenger.demo@sanaataxi.local',
      avatarUrl: null,
      city: 'صنعاء',
    },
    createdAt: minutesAgoIso(60 * 24 * 60),
    updatedAt: minutesAgoIso(5),
  };

  const trips: Trip[] = [
    {
      id: 'trip-demo-1003',
      passengerId: DEMO_PASSENGER_ID,
      driverId: DEMO_DRIVER_ID,
      vehicleId: DEMO_VEHICLE_ID,
      pricingRuleId: rule.id,
      requestedVehicleCategory: 'economy',
      status: 'COMPLETED',
      currency: 'YER',
      pickup: landmark('zubairi'),
      dropoff: landmark('tahrir'),
      pickupDistanceKm: 0.8,
      pickupEtaMin: 3,
      tripDistanceKm: 2.0,
      estimatedDurationMin: 8,
      actualDurationMin: 8,
      estimatedFareYer: completedTrip3Fare,
      finalFareYer: completedTrip3Settlement.finalFareYer,
      commissionYer: completedTrip3Settlement.commissionYer,
      driverEarningYer: completedTrip3Settlement.driverEarningYer,
      paymentMethod: 'cash',
      passengerNameSnapshot: 'فهد الحميري',
      passengerPhoneSnapshot: '772009911',
      passengerRating: 5,
      driverRating: 5,
      requestedAt: minutesAgoIso(55),
      acceptedAt: minutesAgoIso(54),
      arrivedAt: minutesAgoIso(50),
      startedAt: minutesAgoIso(49),
      completedAt: minutesAgoIso(41),
    },
    {
      id: 'trip-demo-1002',
      passengerId: DEMO_PASSENGER_ID,
      driverId: DEMO_DRIVER_ID,
      vehicleId: DEMO_VEHICLE_ID,
      pricingRuleId: rule.id,
      requestedVehicleCategory: 'economy',
      status: 'COMPLETED',
      currency: 'YER',
      pickup: landmark('university'),
      dropoff: landmark('asbahi'),
      pickupDistanceKm: 1.2,
      pickupEtaMin: 4,
      tripDistanceKm: 8.4,
      estimatedDurationMin: 22,
      actualDurationMin: 24,
      estimatedFareYer: completedTrip2Fare,
      finalFareYer: completedTrip2Settlement.finalFareYer,
      commissionYer: completedTrip2Settlement.commissionYer,
      driverEarningYer: completedTrip2Settlement.driverEarningYer,
      paymentMethod: 'wallet',
      passengerNameSnapshot: 'ريم الإرياني',
      passengerPhoneSnapshot: '778334455',
      passengerRating: 5,
      driverRating: 5,
      requestedAt: minutesAgoIso(130),
      acceptedAt: minutesAgoIso(129),
      arrivedAt: minutesAgoIso(124),
      startedAt: minutesAgoIso(122),
      completedAt: minutesAgoIso(98),
    },
    {
      id: 'trip-demo-1001',
      passengerId: DEMO_PASSENGER_ID,
      driverId: DEMO_DRIVER_ID,
      vehicleId: DEMO_VEHICLE_ID,
      pricingRuleId: rule.id,
      requestedVehicleCategory: 'economy',
      status: 'COMPLETED',
      currency: 'YER',
      pickup: landmark('bab-al-yemen'),
      dropoff: landmark('hadda'),
      pickupDistanceKm: 1.6,
      pickupEtaMin: 6,
      tripDistanceKm: 5.2,
      estimatedDurationMin: 15,
      actualDurationMin: 16,
      estimatedFareYer: completedTrip1Fare,
      finalFareYer: completedTrip1Settlement.finalFareYer,
      commissionYer: completedTrip1Settlement.commissionYer,
      driverEarningYer: completedTrip1Settlement.driverEarningYer,
      paymentMethod: 'cash',
      passengerNameSnapshot: 'ياسر الجوفي',
      passengerPhoneSnapshot: '771889900',
      passengerRating: 4,
      driverRating: 5,
      requestedAt: minutesAgoIso(220),
      acceptedAt: minutesAgoIso(219),
      arrivedAt: minutesAgoIso(213),
      startedAt: minutesAgoIso(211),
      completedAt: minutesAgoIso(195),
    },
  ];

  const walletTransactions: WalletTransaction[] = [
    {
      id: 'wtx-demo-005',
      profileId: DEMO_DRIVER_ID,
      tripId: 'trip-demo-1003',
      type: 'COMMISSION_DEDUCTION',
      currency: 'YER',
      amountYer: -completedTrip3Settlement.commissionYer,
      balanceAfterYer: afterTrip3,
      description: 'خصم عمولة المنصة لرحلة نقدية',
      referenceCode: 'TRIP-DEMO1003',
      createdAt: minutesAgoIso(41),
    },
    {
      id: 'wtx-demo-004',
      profileId: DEMO_DRIVER_ID,
      tripId: 'trip-demo-1002',
      type: 'COMMISSION_DEDUCTION',
      currency: 'YER',
      amountYer: -completedTrip2Settlement.commissionYer,
      balanceAfterYer: afterTrip2,
      description: 'خصم عمولة المنصة لرحلة محفظة',
      referenceCode: 'TRIP-DEMO1002',
      createdAt: minutesAgoIso(98),
    },
    {
      id: 'wtx-demo-003',
      profileId: DEMO_DRIVER_ID,
      tripId: 'trip-demo-1002',
      type: 'TRIP_EARNING',
      currency: 'YER',
      amountYer: completedTrip2Settlement.finalFareYer,
      balanceAfterYer: afterTrip2Earn,
      description: 'إيراد رحلة مدفوعة عبر المحفظة',
      referenceCode: 'TRIP-DEMO1002',
      createdAt: minutesAgoIso(98),
    },
    {
      id: 'wtx-demo-002',
      profileId: DEMO_DRIVER_ID,
      tripId: 'trip-demo-1001',
      type: 'COMMISSION_DEDUCTION',
      currency: 'YER',
      amountYer: -completedTrip1Settlement.commissionYer,
      balanceAfterYer: afterTrip1,
      description: 'خصم عمولة المنصة لرحلة نقدية',
      referenceCode: 'TRIP-DEMO1001',
      createdAt: minutesAgoIso(195),
    },
    {
      id: 'wtx-demo-001',
      profileId: DEMO_DRIVER_ID,
      tripId: null,
      type: 'TOP_UP',
      currency: 'YER',
      amountYer: openingBalance,
      balanceAfterYer: afterTopUp,
      description: 'تعبئة رصيد المحفظة التشغيلية',
      referenceCode: 'TOPUP-INIT',
      createdAt: minutesAgoIso(60 * 24),
    },
    {
      id: 'wtx-pass-001',
      profileId: DEMO_PASSENGER_ID,
      tripId: null,
      type: 'TOP_UP',
      currency: 'YER',
      amountYer: 12000,
      balanceAfterYer: 12000,
      description: 'شحن رصيد محفظة الراكب التجريبي',
      referenceCode: 'PASS-INIT',
      createdAt: minutesAgoIso(60 * 24),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-demo-01',
      recipientId: DEMO_DRIVER_ID,
      category: 'account',
      title: 'حسابك موثّق وجاهز للعمل',
      body: 'تم اعتماد رخصتك ومركبتك في صنعاء بنجاح. فعّل حالة متصل لبدء استقبال الطلبات.',
      isRead: false,
      createdAt: minutesAgoIso(180),
    },
    {
      id: 'notif-demo-02',
      recipientId: DEMO_DRIVER_ID,
      category: 'wallet',
      title: 'تسوية رحلة عبر المحفظة',
      body: 'تم إضافة إيراد رحلة شارع الجامعة - الأصبحي وخصم العمولة المحددة من المحفظة.',
      isRead: true,
      createdAt: minutesAgoIso(97),
    },
  ];

  const supportTickets: SupportTicket[] = [
    {
      id: 'ticket-demo-01',
      createdById: DEMO_DRIVER_ID,
      createdByRole: 'driver',
      tripId: 'trip-demo-1001',
      subject: 'استفسار حول نقطة الالتقاء في باب اليمن',
      message: 'كانت نقطة الالتقاء على الخريطة بعيدة قليلاً عن المدخل الرئيسي للسوق القديم.',
      category: 'trip_issue',
      priority: 'normal',
      status: 'resolved',
      resolutionNote: 'تم تحديث إحداثيات المعلم في النظام. شكراً لملاحظتك.',
      createdAt: minutesAgoIso(60 * 18),
      updatedAt: minutesAgoIso(60 * 12),
      resolvedAt: minutesAgoIso(60 * 12),
    },
  ];

  return {
    driver,
    extraDrivers,
    passenger,
    vehicles,
    pricingRules,
    trips,
    tripRejections: [],
    walletTransactions,
    notifications,
    supportTickets,
    boardedTripIds: {},
    nextRequestCursor: 0,
    seqCounter: 1004,
  };
}

function loadFromStorage(): SharedMockDatabase | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SHARED_MOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedMockDatabase>;
    if (!parsed || !parsed.driver || !parsed.passenger || !Array.isArray(parsed.trips)) {
      return null;
    }
    return parsed as SharedMockDatabase;
  } catch {
    return null;
  }
}

function persistToStorage(db: SharedMockDatabase): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHARED_MOCK_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // تجاهل أخطاء التخزين المؤقت في وضع التصفح الخاص أو امتلاء المساحة
  }
}

type StateListener = () => void;
const listeners = new Set<StateListener>();
let sharedState: SharedMockDatabase = loadFromStorage() ?? buildInitialSharedMockState();

export function getSharedMockState(): SharedMockDatabase {
  return sharedState;
}

export function commitSharedMockState(): void {
  persistToStorage(sharedState);
  for (const listener of listeners) {
    listener();
  }
}

/** حفظ الحالة المشتركة في localStorage دون إطلاق جميع المستمعين (مناسب لإطارات الحركة السلسة) */
export function saveSharedMockStateSilent(): void {
  persistToStorage(sharedState);
}

export function resetSharedMockState(): SharedMockDatabase {
  sharedState = buildInitialSharedMockState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SHARED_MOCK_STORAGE_KEY);
    } catch {
      // تجاهل
    }
  }
  commitSharedMockState();
  return sharedState;
}

export function reloadSharedMockStateFromStorage(): void {
  const reloaded = loadFromStorage();
  if (!reloaded) return;
  sharedState = reloaded;
  for (const listener of listeners) {
    listener();
  }
}

export function isPassengerBoardedInMock(tripId: string): boolean {
  return Boolean(sharedState.boardedTripIds?.[tripId]);
}

export function confirmPassengerBoardedInMock(tripId: string): string | null {
  const trip = sharedState.trips.find((t) => t.id === tripId);
  if (!trip || trip.status !== 'ARRIVED_AT_PICKUP') {
    return null;
  }

  const nowIso = new Date().toISOString();
  if (!sharedState.boardedTripIds) {
    sharedState.boardedTripIds = {};
  }

  const alreadyConfirmed = sharedState.boardedTripIds[tripId];
  if (alreadyConfirmed) {
    return alreadyConfirmed;
  }

  sharedState.boardedTripIds[tripId] = nowIso;

  if (trip.driverId) {
    sharedState.notifications.unshift({
      id: `notif-boarded-${Date.now()}`,
      recipientId: trip.driverId,
      category: 'trip',
      title: 'أكّد الراكب صعوده إلى السيارة',
      body: 'الراكب جاهز داخل المركبة الآن، يمكنك بدء الرحلة عند الاستعداد.',
      isRead: false,
      createdAt: nowIso,
    });
  }

  commitSharedMockState();
  return nowIso;
}

export function clearPassengerBoardedInMock(tripId: string): void {
  if (!sharedState.boardedTripIds || !(tripId in sharedState.boardedTripIds)) {
    return;
  }
  delete sharedState.boardedTripIds[tripId];
}

export function subscribeSharedMockState(listener: StateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
