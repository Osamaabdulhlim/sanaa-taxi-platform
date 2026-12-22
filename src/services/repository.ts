import type {
  AppNotification,
  DriverProfile,
  DriverStatus,
  GeoPoint,
  PricingRule,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  Trip,
  TripStatus,
  VehicleCategory,
  WalletTransaction,
} from '../types';

export type DriverTripTransitionStatus = Extract<
  TripStatus,
  'ARRIVED_AT_PICKUP' | 'IN_PROGRESS' | 'CANCELLED'
>;

export interface UpdateTripStatusOptions {
  cancelReason?: string;
}

export interface CreateSupportTicketInput {
  subject: string;
  message: string;
  category: SupportTicketCategory;
  priority?: SupportTicketPriority;
  tripId?: string | null;
}

/**
 * العقد الموحد لطبقة البيانات (DataRepository).
 * يعمل بنفس الواجهة في وضع التجربة (mock) ووضع الإنتاج (supabase)،
 * ومهيّأ للتوسع لاحقاً إلى تطبيق الراكب ولوحة تحكم الأدمن.
 */
export interface DataRepository {
  /** جلب ملف السائق التشغيلي مع المركبة النشطة */
  getDriverProfile(): Promise<DriverProfile>;

  /** تحديث حالة توفر السائق (OFFLINE / ONLINE_IDLE) */
  updateDriverStatus(status: DriverStatus): Promise<DriverProfile>;

  /** تحديث موقع السائق الجغرافي الحالي */
  updateDriverLocation(point: GeoPoint): Promise<DriverProfile>;

  /** جلب قاعدة التسعيرة الفعالة لمدينة وفئة مركبة محددة */
  getActivePricingRule(
    vehicleCategory?: VehicleCategory,
    city?: string,
  ): Promise<PricingRule>;

  /** جلب قائمة رحلات السائق (النشطة والسابقة) */
  getTrips(): Promise<Trip[]>;

  /** جلب الرحلة النشطة الحالية أو null إن لم توجد */
  getActiveTrip(): Promise<Trip | null>;

  /** محاكاة طلب رحلة جديد (يعمل في وضع mock فقط) */
  simulateIncomingTripRequest(): Promise<Trip>;

  /** قبول طلب رحلة معلّق بشكل ذري */
  acceptTrip(tripId: string): Promise<Trip>;

  /** رفض طلب رحلة وارد دون التأثير على باقي السائقين */
  rejectTrip(tripId: string): Promise<void>;

  /** تحديث حالة الرحلة النشطة (وصول / بدء / إلغاء) */
  updateTripStatus(
    tripId: string,
    status: DriverTripTransitionStatus,
    options?: UpdateTripStatusOptions,
  ): Promise<Trip>;

  /** إكمال الرحلة وحساب الأجرة والعمولة وتحديث المحفظة */
  completeTrip(
    tripId: string,
    actualDistanceKm: number,
    actualDurationMin: number,
  ): Promise<Trip>;

  /** جلب سجل حركات المحفظة بالريال اليمني */
  getWalletTransactions(): Promise<WalletTransaction[]>;

  /** جلب إشعارات السائق */
  getNotifications(): Promise<AppNotification[]>;

  /** تحديد إشعار كمقروء */
  markNotificationRead(notificationId: string): Promise<AppNotification>;

  /** إنشاء تذكرة دعم فني جديدة */
  createSupportTicket(input: CreateSupportTicketInput): Promise<SupportTicket>;

  /** جلب تذاكر الدعم الفني الخاصة بالسائق */
  getSupportTickets(): Promise<SupportTicket[]>;
}

export interface CreateTripRequestInput {
  pickupAddress: string;
  pickupLandmark?: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLandmark?: string;
  dropoffLat: number;
  dropoffLng: number;
  tripDistanceKm: number;
  estimatedDurationMin: number;
  requestedVehicleCategory: VehicleCategory;
  paymentMethod: import('../types').TripPaymentMethod;
}

export interface AdminOverviewStats {
  totalDrivers: number;
  onlineDrivers: number;
  unverifiedDrivers: number;
  activeTrips: number;
  pendingAndActiveTrips: number;
  totalTrips: number;
  completedTripsToday: number;
  completedFaresYer: number;
  openTickets: number;
  totalCommissionYer: number;
}

export interface AdminUpsertPricingRuleInput {
  id?: string;
  city: string;
  vehicleCategory: VehicleCategory;
  baseFareYer: number;
  perKmYer: number;
  perMinuteYer: number;
  minimumFareYer: number;
  commissionRate: number;
  roundingStepYer: number;
  isActive: boolean;
}

export interface AdminAdjustWalletInput {
  profileId: string;
  target: 'driver' | 'passenger';
  type: import('../types').WalletTransactionType;
  amountYer: number;
  description: string;
}

export interface AdminVehicleFormInput {
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  color: string;
  category: VehicleCategory;
  seatsCount: number;
}

export interface AdminCreateDriverInput {
  fullName: string;
  phone: string;
  city: string;
  email: string;
  password: string;
  licenseNumber: string;
  nationalId?: string | null;
  isVerified: boolean;
  vehicle: AdminVehicleFormInput;
}

export interface AdminOnboardExistingDriverInput {
  email?: string;
  phone?: string;
  fullName?: string;
  city?: string;
  licenseNumber: string;
  nationalId?: string | null;
  isVerified: boolean;
  vehicle: AdminVehicleFormInput;
}

export interface AdminUpsertDriverVehicleInput extends AdminVehicleFormInput {
  driverId: string;
  vehicleId?: string | null;
  setActive?: boolean;
}

/**
 * عقد مستودع تطبيق الراكب (للاستخدام في المهمة B).
 */
export interface PassengerRepository {
  getPassengerProfile(): Promise<import('../types').PassengerProfile>;
  getActivePricingRules(city?: string): Promise<PricingRule[]>;
  getNearbyDrivers(
    point: GeoPoint,
    radiusKm?: number,
  ): Promise<import('../types').NearbyDriverCard[]>;
  createTripRequest(input: CreateTripRequestInput): Promise<Trip>;
  getActiveTrip(): Promise<Trip | null>;
  getTrips(): Promise<Trip[]>;
  getAssignedDriverCard(
    tripId: string,
  ): Promise<import('../types').AssignedDriverCard | null>;
  cancelTripByPassenger(tripId: string, reason?: string): Promise<Trip>;
  submitTripRating(tripId: string, rating: number): Promise<Trip>;
  getWalletTransactions(): Promise<WalletTransaction[]>;
}

/**
 * عقد مستودع لوحة تحكم الأدمن (المهمة C + Onboarding).
 */
export interface AdminRepository {
  getOverviewStats(): Promise<AdminOverviewStats>;
  listDrivers(): Promise<DriverProfile[]>;
  listPassengers(): Promise<import('../types').PassengerProfile[]>;
  createDriverAccount(input: AdminCreateDriverInput): Promise<DriverProfile>;
  onboardExistingUserAsDriver(
    input: AdminOnboardExistingDriverInput,
  ): Promise<DriverProfile>;
  upsertDriverVehicle(
    input: AdminUpsertDriverVehicleInput,
  ): Promise<import('../types').Vehicle>;
  setDriverVerification(driverId: string, isVerified: boolean): Promise<DriverProfile>;
  setDriverStatus(driverId: string, status: DriverStatus): Promise<DriverProfile>;
  listPricingRules(): Promise<PricingRule[]>;
  upsertPricingRule(input: AdminUpsertPricingRuleInput): Promise<PricingRule>;
  listTrips(): Promise<Trip[]>;
  cancelTrip(tripId: string, reason?: string): Promise<Trip>;
  adjustWallet(input: AdminAdjustWalletInput): Promise<WalletTransaction>;
  listWalletTransactions(): Promise<WalletTransaction[]>;
  listSupportTickets(): Promise<SupportTicket[]>;
  resolveSupportTicket(ticketId: string, resolutionNote: string): Promise<SupportTicket>;
  updateSupportTicketStatus(
    ticketId: string,
    status: import('../types').SupportTicketStatus,
    resolutionNote?: string,
  ): Promise<SupportTicket>;
}
