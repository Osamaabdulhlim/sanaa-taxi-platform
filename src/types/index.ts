/**
 * الأنواع المشتركة لمنصة تاكسي صنعاء (سائق / راكب / أدمن).
 * جميع المبالغ المالية بالريال اليمني (YER) تُخزَّن كأرقام صحيحة (Integer) بدون كسور عشرية.
 * تم فصل مسافة الوصول للعميل (pickupDistanceKm) عن مسافة الرحلة (tripDistanceKm) بشكل صريح.
 * كما تم فصل حالة الرحلة في قاعدة البيانات (TripStatus) عن حالة واجهة السائق (DriverScreenState).
 */

export type CurrencyCode = 'YER';

/** أدوار المستخدمين في المنصة */
export type UserRole = 'driver' | 'passenger' | 'admin';

/** فئة المركبة */
export type VehicleCategory = 'economy' | 'comfort' | 'family';

/** إحداثيات جغرافية قياسية متوافقة مع Leaflet / OSRM / PostGIS */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** موقع مسمّى لنقطة الانطلاق أو الوجهة */
export interface TripLocation {
  address: string;
  landmark?: string;
  point: GeoPoint;
}

/** الملف الأساسي للمستخدم (مشترك بين السائق والراكب والأدمن) */
export interface Profile {
  id: string;
  role: UserRole;
  fullName: string;
  phone: string;
  email?: string | null;
  avatarUrl?: string | null;
  city: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** بيانات المركبة — driverId يساوي driver_profiles.id و profiles.id */
export interface Vehicle {
  id: string;
  driverId: string;
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  color: string;
  category: VehicleCategory;
  seatsCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** حالة توفر السائق التشغيلية في قاعدة البيانات */
export type DriverStatus =
  | 'OFFLINE'
  | 'ONLINE_IDLE'
  | 'BUSY'
  | 'SUSPENDED';

/**
 * الملف التشغيلي للسائق.
 * ملاحظة معمارية: الحقل id يساوي دائماً profiles.id (مفتاح أساسي وأجنبي معاً)،
 * ولذلك يشير driverId في جدولي Vehicle و Trip إليه مباشرة بدون ازدواجية.
 */
export interface DriverProfile {
  /** يساوي profiles.id */
  id: string;
  licenseNumber: string;
  nationalId?: string | null;
  isVerified: boolean;
  status: DriverStatus;
  ratingAvg: number;
  totalTrips: number;
  currentLocation?: GeoPoint | null;
  lastLocationUpdatedAt?: string | null;
  activeVehicleId?: string | null;
  vehicle?: Vehicle | null;
  /** رصيد المحفظة بالريال اليمني (Integer) */
  walletBalanceYer: number;
  profile?: Pick<Profile, 'fullName' | 'phone' | 'email' | 'avatarUrl' | 'city'> | null;
  createdAt: string;
  updatedAt: string;
}

/** بيانات السائق العامة الآمنة التي يجوز للراكب رؤيتها (محصورة للأدمن عبر view في v2) */
export interface PublicDriverCard {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
  isVerified: boolean;
  status: DriverStatus;
  ratingAvg: number;
  totalTrips: number;
  currentLocation?: GeoPoint | null;
  lastLocationUpdatedAt?: string | null;
  vehicle?: Pick<Vehicle, 'plateNumber' | 'brand' | 'model' | 'year' | 'color' | 'category'> | null;
}

/** الملف التشغيلي والمحفظة للراكب (متوافق مع public.passenger_profiles) */
export interface PassengerProfile {
  /** يساوي profiles.id */
  id: string;
  /** رصيد المحفظة بالريال اليمني (Integer >= 0) */
  walletBalanceYer: number;
  ratingAvg: number;
  totalTrips: number;
  profile?: Pick<Profile, 'fullName' | 'phone' | 'email' | 'avatarUrl' | 'city'> | null;
  createdAt: string;
  updatedAt: string;
}

/** بطاقة سائق قريب متاح (متوافقة مع RPC get_nearby_drivers بدون أي بيانات حساسة أو هاتف) */
export interface NearbyDriverCard {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
  ratingAvg: number;
  totalTrips: number;
  currentLocation: GeoPoint;
  distanceKm: number;
  vehicle: Pick<Vehicle, 'brand' | 'model' | 'year' | 'color' | 'category'>;
}

/** بطاقة السائق المعيّن للراكب صاحب الرحلة أو الأدمن (متوافقة مع get_assigned_driver_card) */
export interface AssignedDriverCard {
  tripId: string;
  driverId: string;
  fullName: string;
  avatarUrl?: string | null;
  driverPhone?: string | null;
  ratingAvg: number;
  totalTrips: number;
  currentLocation?: GeoPoint | null;
  lastLocationUpdatedAt?: string | null;
  vehicle?: Pick<Vehicle, 'plateNumber' | 'brand' | 'model' | 'year' | 'color' | 'category'> | null;
}

/** قاعدة التسعيرة (تُجلب من قاعدة البيانات/الخدمة ولا تُثبَّت داخل الواجهة) */
export interface PricingRule {
  id: string;
  city: string;
  vehicleCategory: VehicleCategory;
  currency: CurrencyCode;
  /** أجرة فتح العداد بالريال اليمني (Integer) */
  baseFareYer: number;
  /** تكلفة الكيلومتر بالريال اليمني (Integer) */
  perKmYer: number;
  /** تكلفة الدقيقة بالريال اليمني (Integer) */
  perMinuteYer: number;
  /** الحد الأدنى للأجرة بالريال اليمني (Integer) */
  minimumFareYer: number;
  /** نسبة عمولة المنصة من إجمالي الرحلة (مثال: 0.12 تعني 12%) */
  commissionRate: number;
  /** خطوة تقريب الأجرة بالريال اليمني (مثال: 100) */
  roundingStepYer: number;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

/**
 * حالة الرحلة في قاعدة البيانات (PostgreSQL enum: trip_status).
 */
export type TripStatus =
  | 'PENDING'
  | 'EN_ROUTE_TO_PICKUP'
  | 'ARRIVED_AT_PICKUP'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

/**
 * حالة واجهة السائق (UI State Machine) — منفصلة عن حالة الرحلة في قاعدة البيانات.
 */
export type DriverScreenState =
  | 'OFFLINE'
  | 'ONLINE_IDLE'
  | 'REQUEST_RECEIVED'
  | 'EN_ROUTE_TO_PICKUP'
  | 'ARRIVED_AT_PICKUP'
  | 'IN_PROGRESS'
  | 'TRIP_SUMMARY';

/** الجهة التي ألغت الرحلة */
export type TripCancelledBy = 'driver' | 'passenger' | 'admin' | 'system';

/** طريقة دفع الرحلة */
export type TripPaymentMethod = 'cash' | 'wallet';

/** كيان الرحلة الكامل (قابل لإعادة الاستخدام في تطبيق السائق والراكب ولوحة الأدمن) */
export interface Trip {
  id: string;
  passengerId: string;
  /** يساوي driver_profiles.id / profiles.id بعد قبول الرحلة */
  driverId?: string | null;
  vehicleId?: string | null;
  pricingRuleId?: string | null;
  requestedVehicleCategory: VehicleCategory;
  status: TripStatus;
  currency: CurrencyCode;
  pickup: TripLocation;
  dropoff: TripLocation;
  /** مسافة الوصول للعميل بالكيلومتر (null قبل تعيين السائق) */
  pickupDistanceKm: number | null;
  /** الوقت التقديري للوصول إلى نقطة الالتقاء بالدقائق (null قبل تعيين السائق) */
  pickupEtaMin: number | null;
  /** مسافة الرحلة الفعلية أو التقديرية بالكيلومتر (من نقطة الالتقاء إلى الوجهة) */
  tripDistanceKm: number;
  /** الزمن التقديري للرحلة بالدقائق */
  estimatedDurationMin: number;
  /** الزمن الفعلي للرحلة بالدقائق بعد الإكمال */
  actualDurationMin: number | null;
  /** الأجرة التقديرية بالريال اليمني (Integer) */
  estimatedFareYer: number;
  /** الأجرة النهائية بالريال اليمني (Integer) */
  finalFareYer?: number | null;
  /** عمولة المنصة بالريال اليمني (Integer) */
  commissionYer?: number | null;
  /** صافي ربح السائق بالريال اليمني (Integer) */
  driverEarningYer?: number | null;
  paymentMethod: TripPaymentMethod;
  cancelledBy?: TripCancelledBy | null;
  cancelReason?: string | null;
  passengerNameSnapshot?: string;
  passengerPhoneSnapshot?: string;
  passengerRating?: number | null;
  driverRating?: number | null;
  requestedAt: string;
  acceptedAt?: string | null;
  arrivedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
}

/** أنواع الحركات المالية في المحفظة */
export type WalletTransactionType =
  | 'TRIP_EARNING'
  | 'COMMISSION_DEDUCTION'
  | 'TOP_UP'
  | 'WITHDRAWAL'
  | 'BONUS'
  | 'ADJUSTMENT';

/** حركة مالية في محفظة السائق أو الراكب */
export interface WalletTransaction {
  id: string;
  profileId: string;
  tripId?: string | null;
  type: WalletTransactionType;
  currency: CurrencyCode;
  /** القيمة بالريال اليمني (Integer) — موجبة للإضافة وسالبة للخصم */
  amountYer: number;
  /** الرصيد بعد الحركة بالريال اليمني (Integer) */
  balanceAfterYer: number;
  description: string;
  referenceCode?: string | null;
  createdAt: string;
}

/** تصنيف الإشعارات */
export type AppNotificationCategory =
  | 'trip'
  | 'wallet'
  | 'account'
  | 'support'
  | 'system';

/** إشعار داخل التطبيق */
export interface AppNotification {
  id: string;
  recipientId: string;
  category: AppNotificationCategory;
  title: string;
  body: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

/** تصنيف تذكرة الدعم الفني */
export type SupportTicketCategory =
  | 'payment'
  | 'trip_issue'
  | 'account'
  | 'safety'
  | 'other';

/** حالة تذكرة الدعم الفني */
export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'resolved'
  | 'closed';

/** أولوية تذكرة الدعم الفني */
export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

/** تذكرة دعم فني */
export interface SupportTicket {
  id: string;
  createdById: string;
  createdByRole: UserRole;
  tripId?: string | null;
  subject: string;
  message: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  assignedAdminId?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
}

/** نتيجة تسوية مالية مكتملة للرحلة بالريال اليمني (Integer) */
export interface TripSettlement {
  finalFareYer: number;
  commissionYer: number;
  driverEarningYer: number;
}
