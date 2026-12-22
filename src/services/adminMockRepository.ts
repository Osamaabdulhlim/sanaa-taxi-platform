import type {
  DriverProfile,
  DriverStatus,
  PassengerProfile,
  PricingRule,
  SupportTicket,
  SupportTicketStatus,
  Trip,
  Vehicle,
  WalletTransaction,
} from '../types';
import { toIntegerYER } from '../utils/currency';
import { assertValidYemenPhone, normalizeYemenPhone } from '../utils/phone';
import { SANAA_CENTER } from './location';
import type {
  AdminAdjustWalletInput,
  AdminCreateDriverInput,
  AdminOnboardExistingDriverInput,
  AdminOverviewStats,
  AdminRepository,
  AdminUpsertDriverVehicleInput,
  AdminUpsertPricingRuleInput,
} from './repository';
import {
  clearPassengerBoardedInMock,
  commitSharedMockState,
  getSharedMockState,
} from './sharedMockState';

const ACTIVE_TRIP_STATUSES = new Set<Trip['status']>([
  'EN_ROUTE_TO_PICKUP',
  'ARRIVED_AT_PICKUP',
  'IN_PROGRESS',
]);

const PENDING_OR_ACTIVE_STATUSES = new Set<Trip['status']>([
  'PENDING',
  'EN_ROUTE_TO_PICKUP',
  'ARRIVED_AT_PICKUP',
  'IN_PROGRESS',
]);

const OPEN_TICKET_STATUSES = new Set<SupportTicketStatus>(['open', 'in_progress']);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeRefCode(prefix: string): string {
  const random = Math.random().toString(16).slice(2, 10).toUpperCase();
  return `${prefix}-${random.padEnd(8, '0')}`;
}

function isSameLocalDay(isoDate?: string | null): boolean {
  if (!isoDate) return false;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = new Date();
  return (
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate()
  );
}

function getAllDriversMutable(): DriverProfile[] {
  const db = getSharedMockState();
  return [db.driver, ...db.extraDrivers];
}

function findDriverMutable(driverId: string): DriverProfile | null {
  const db = getSharedMockState();
  if (db.driver.id === driverId) return db.driver;
  return db.extraDrivers.find((d) => d.id === driverId) ?? null;
}

/**
 * مستودع الإدارة في وضع التجربة (mock).
 * يقرأ ويكتب حصرياً في sharedMockState حتى تنعكس كل قرارات الأدمن فوراً
 * في تطبيقي السائق (#/driver) والراكب (#/passenger).
 */
export const adminMockRepository: AdminRepository = {
  async getOverviewStats(): Promise<AdminOverviewStats> {
    const db = getSharedMockState();
    const drivers = getAllDriversMutable();

    const onlineDrivers = drivers.filter((d) => d.status === 'ONLINE_IDLE').length;
    const unverifiedDrivers = drivers.filter((d) => !d.isVerified).length;
    const activeTrips = db.trips.filter((t) => ACTIVE_TRIP_STATUSES.has(t.status)).length;
    const pendingAndActiveTrips = db.trips.filter((t) =>
      PENDING_OR_ACTIVE_STATUSES.has(t.status),
    ).length;

    const completedTrips = db.trips.filter((t) => t.status === 'COMPLETED');
    const completedTripsToday = completedTrips.filter((t) =>
      isSameLocalDay(t.completedAt ?? t.requestedAt),
    ).length;
    const completedFaresYer = completedTrips.reduce(
      (sum, t) => sum + toIntegerYER(t.finalFareYer ?? 0),
      0,
    );
    const totalCommissionYer = completedTrips.reduce(
      (sum, t) => sum + toIntegerYER(t.commissionYer ?? 0),
      0,
    );
    const openTickets = db.supportTickets.filter((tk) =>
      OPEN_TICKET_STATUSES.has(tk.status),
    ).length;

    return {
      totalDrivers: drivers.length,
      onlineDrivers,
      unverifiedDrivers,
      activeTrips,
      pendingAndActiveTrips,
      totalTrips: db.trips.length,
      completedTripsToday,
      completedFaresYer,
      openTickets,
      totalCommissionYer,
    };
  },

  async listDrivers(): Promise<DriverProfile[]> {
    const db = getSharedMockState();
    const drivers = getAllDriversMutable().map((d) => {
      const matchedVehicle =
        d.vehicle ??
        db.vehicles.find((v) => v.id === d.activeVehicleId || v.driverId === d.id) ??
        null;
      return clone({
        ...d,
        vehicle: matchedVehicle,
      });
    });

    return drivers;
  },

  async listPassengers(): Promise<PassengerProfile[]> {
    const db = getSharedMockState();
    return [clone(db.passenger)];
  },

  async createDriverAccount(input: AdminCreateDriverInput): Promise<DriverProfile> {
    const db = getSharedMockState();
    const fullName = input.fullName.trim();
    const city = input.city.trim() || 'صنعاء';
    const email = input.email.trim().toLowerCase();
    const normalizedPhone = assertValidYemenPhone(input.phone);
    const licenseNumber = input.licenseNumber.trim();
    const nationalId = input.nationalId?.trim() || null;
    const plateNumber = input.vehicle.plateNumber.trim();
    const brand = input.vehicle.brand.trim();
    const model = input.vehicle.model.trim();
    const color = input.vehicle.color.trim();
    const year = Math.round(input.vehicle.year);
    const seatsCount = Math.round(input.vehicle.seatsCount);

    if (fullName.length < 2) throw new Error('الاسم الكامل يجب أن يكون حرفين على الأقل.');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
    }
    if (input.password.length < 8) {
      throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
    }
    if (!licenseNumber) throw new Error('رقم رخصة القيادة مطلوب.');
    if (!plateNumber || !brand || !model || !color) {
      throw new Error('بيانات المركبة كاملة مطلوبة (اللوحة، الماركة، الموديل، اللون).');
    }
    if (year < 1990 || year > 2035) {
      throw new Error('سنة صنع المركبة يجب أن تكون بين 1990 و 2035.');
    }
    if (seatsCount < 2 || seatsCount > 12) {
      throw new Error('عدد المقاعد يجب أن يكون بين 2 و 12.');
    }

    const existingDrivers = getAllDriversMutable();
    if (existingDrivers.some((d) => d.profile?.email?.toLowerCase() === email)) {
      throw new Error('البريد الإلكتروني مسجّل لسائق آخر بالفعل.');
    }
    if (
      existingDrivers.some((d) => {
        const dp = normalizeYemenPhone(d.profile?.phone ?? '');
        return dp === normalizedPhone;
      })
    ) {
      throw new Error('رقم الهاتف مسجّل لسائق آخر بالفعل.');
    }
    if (existingDrivers.some((d) => d.licenseNumber === licenseNumber)) {
      throw new Error('رقم الرخصة مسجّل مسبقاً.');
    }
    if (nationalId && existingDrivers.some((d) => d.nationalId === nationalId)) {
      throw new Error('رقم الهوية الوطنية مسجّل مسبقاً.');
    }
    if (db.vehicles.some((v) => v.plateNumber === plateNumber)) {
      throw new Error('رقم لوحة المركبة مسجّل مسبقاً.');
    }

    const nowIso = new Date().toISOString();
    const driverId = `driver-mock-${Date.now()}`;
    const vehicleId = `veh-mock-${Date.now()}`;

    const vehicle: Vehicle = {
      id: vehicleId,
      driverId,
      plateNumber,
      brand,
      model,
      year,
      color,
      category: input.vehicle.category,
      seatsCount,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // توزيع موقع مبدئي قرب مركز صنعاء ليظهر السائق فوراً على خريطتي الأدمن والراكب
    const offset = ((existingDrivers.length % 5) - 2) * 0.006;
    const newDriver: DriverProfile = {
      id: driverId,
      licenseNumber,
      nationalId,
      isVerified: Boolean(input.isVerified),
      status: input.isVerified ? 'ONLINE_IDLE' : 'OFFLINE',
      ratingAvg: 5.0,
      totalTrips: 0,
      currentLocation: {
        lat: SANAA_CENTER.lat + offset,
        lng: SANAA_CENTER.lng - offset * 0.8,
      },
      lastLocationUpdatedAt: nowIso,
      activeVehicleId: vehicleId,
      vehicle,
      walletBalanceYer: 0,
      profile: {
        fullName,
        phone: normalizedPhone,
        email,
        avatarUrl: null,
        city,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.vehicles.unshift(vehicle);
    db.extraDrivers.unshift(newDriver);
    commitSharedMockState();
    return clone(newDriver);
  },

  async onboardExistingUserAsDriver(
    input: AdminOnboardExistingDriverInput,
  ): Promise<DriverProfile> {
    const db = getSharedMockState();
    const email = input.email?.trim().toLowerCase() || '';
    const normPhone = input.phone ? normalizeYemenPhone(input.phone) : null;
    if (!email && !normPhone) {
      throw new Error('يرجى إدخال البريد الإلكتروني أو رقم الهاتف اليمني للحساب الموجود.');
    }

    const matchesPassenger =
      (email && db.passenger.profile?.email?.toLowerCase() === email) ||
      (normPhone && normalizeYemenPhone(db.passenger.profile?.phone ?? '') === normPhone);

    if (!matchesPassenger) {
      throw new Error(
        'في وضع التجربة، أدخل بريد أو هاتف الراكب التجريبي الموجود أو استخدم خيار «إضافة سائق جديد».',
      );
    }

    const result = await this.createDriverAccount({
      fullName: input.fullName?.trim() || db.passenger.profile?.fullName || 'سائق مرقّى',
      phone: normPhone || db.passenger.profile?.phone || '771234567',
      city: input.city?.trim() || db.passenger.profile?.city || 'صنعاء',
      email: email || `upgraded.${Date.now()}@sanaataxi.local`,
      password: `DemoPass-${Date.now()}`,
      licenseNumber: input.licenseNumber,
      nationalId: input.nationalId,
      isVerified: input.isVerified,
      vehicle: input.vehicle,
    });
    return result;
  },

  async upsertDriverVehicle(input: AdminUpsertDriverVehicleInput): Promise<Vehicle> {
    const db = getSharedMockState();
    const driver = findDriverMutable(input.driverId);
    if (!driver) {
      throw new Error('ملف السائق غير موجود.');
    }

    const plateNumber = input.plateNumber.trim();
    const brand = input.brand.trim();
    const model = input.model.trim();
    const color = input.color.trim();
    const year = Math.round(input.year);
    const seatsCount = Math.round(input.seatsCount);
    const setActive = input.setActive ?? true;

    if (!plateNumber || !brand || !model || !color) {
      throw new Error('يرجى تعبئة جميع بيانات المركبة (اللوحة، الماركة، الموديل، اللون).');
    }
    if (year < 1990 || year > 2035) {
      throw new Error('سنة صنع المركبة يجب أن تكون بين 1990 و 2035.');
    }
    if (seatsCount < 2 || seatsCount > 12) {
      throw new Error('عدد المقاعد يجب أن يكون بين 2 و 12.');
    }

    const duplicatePlate = db.vehicles.find(
      (v) => v.plateNumber === plateNumber && v.id !== input.vehicleId,
    );
    if (duplicatePlate) {
      throw new Error('رقم لوحة المركبة مستخدم لمركبة أخرى.');
    }

    const nowIso = new Date().toISOString();
    let targetVehicle: Vehicle | undefined;

    if (input.vehicleId) {
      targetVehicle = db.vehicles.find(
        (v) => v.id === input.vehicleId && v.driverId === input.driverId,
      );
      if (!targetVehicle) {
        throw new Error('المركبة غير موجودة أو لا تتبع هذا السائق.');
      }
      targetVehicle.plateNumber = plateNumber;
      targetVehicle.brand = brand;
      targetVehicle.model = model;
      targetVehicle.year = year;
      targetVehicle.color = color;
      targetVehicle.category = input.category;
      targetVehicle.seatsCount = seatsCount;
      targetVehicle.isActive = setActive ? true : targetVehicle.isActive;
      targetVehicle.updatedAt = nowIso;
    } else {
      targetVehicle = {
        id: `veh-mock-${Date.now()}`,
        driverId: input.driverId,
        plateNumber,
        brand,
        model,
        year,
        color,
        category: input.category,
        seatsCount,
        isActive: setActive,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.vehicles.unshift(targetVehicle);
    }

    if (setActive) {
      for (const v of db.vehicles) {
        if (v.driverId === input.driverId && v.id !== targetVehicle.id) {
          v.isActive = false;
        }
      }
      driver.activeVehicleId = targetVehicle.id;
      driver.vehicle = clone(targetVehicle);
      driver.updatedAt = nowIso;
    }

    commitSharedMockState();
    return clone(targetVehicle);
  },

  async setDriverVerification(driverId: string, isVerified: boolean): Promise<DriverProfile> {
    const driver = findDriverMutable(driverId);
    if (!driver) {
      throw new Error('ملف السائق غير موجود.');
    }

    driver.isVerified = Boolean(isVerified);
    driver.updatedAt = new Date().toISOString();
    commitSharedMockState();
    return clone(driver);
  },

  async setDriverStatus(driverId: string, status: DriverStatus): Promise<DriverProfile> {
    const driver = findDriverMutable(driverId);
    if (!driver) {
      throw new Error('ملف السائق غير موجود.');
    }

    driver.status = status;
    driver.updatedAt = new Date().toISOString();
    commitSharedMockState();
    return clone(driver);
  },

  async listPricingRules(): Promise<PricingRule[]> {
    const db = getSharedMockState();
    return clone(db.pricingRules);
  },

  async upsertPricingRule(input: AdminUpsertPricingRuleInput): Promise<PricingRule> {
    const db = getSharedMockState();
    const city = input.city.trim();
    if (!city) {
      throw new Error('يرجى إدخال اسم المدينة.');
    }

    const baseFareYer = toIntegerYER(input.baseFareYer);
    const perKmYer = toIntegerYER(input.perKmYer);
    const perMinuteYer = toIntegerYER(input.perMinuteYer);
    const minimumFareYer = toIntegerYER(input.minimumFareYer);
    const roundingStepYer = toIntegerYER(input.roundingStepYer);
    const commissionRate = Number(input.commissionRate);

    if (baseFareYer < 0 || perKmYer < 0 || perMinuteYer < 0 || minimumFareYer < 0) {
      throw new Error('قيم التسعيرة يجب أن تكون أرقاماً صحيحة غير سالبة.');
    }
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 0.5) {
      throw new Error('نسبة العمولة يجب أن تكون بين 0% و 50%.');
    }
    if (roundingStepYer <= 0) {
      throw new Error('خطوة التقريب يجب أن تكون أكبر من صفر.');
    }

    const nowIso = new Date().toISOString();
    const existing = input.id
      ? db.pricingRules.find((r) => r.id === input.id)
      : undefined;

    if (existing) {
      existing.city = city;
      existing.vehicleCategory = input.vehicleCategory;
      existing.baseFareYer = baseFareYer;
      existing.perKmYer = perKmYer;
      existing.perMinuteYer = perMinuteYer;
      existing.minimumFareYer = minimumFareYer;
      existing.commissionRate = commissionRate;
      existing.roundingStepYer = roundingStepYer;
      existing.isActive = Boolean(input.isActive);
      commitSharedMockState();
      return clone(existing);
    }

    const newRule: PricingRule = {
      id: `rule-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      city,
      vehicleCategory: input.vehicleCategory,
      currency: 'YER',
      baseFareYer,
      perKmYer,
      perMinuteYer,
      minimumFareYer,
      commissionRate,
      roundingStepYer,
      isActive: Boolean(input.isActive),
      effectiveFrom: nowIso,
      effectiveTo: null,
    };

    db.pricingRules.unshift(newRule);
    commitSharedMockState();
    return clone(newRule);
  },

  async listTrips(): Promise<Trip[]> {
    const db = getSharedMockState();
    return clone(
      [...db.trips].sort(
        (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime(),
      ),
    );
  },

  async cancelTrip(tripId: string, reason?: string): Promise<Trip> {
    const db = getSharedMockState();
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      throw new Error('الرحلة غير موجودة.');
    }
    if (trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
      throw new Error('لا يمكن إلغاء رحلة منتهية أو ملغاة مسبقاً.');
    }

    const cleanReason = reason?.trim() || 'إلغاء من قِبل الإدارة';
    const nowIso = new Date().toISOString();
    trip.status = 'CANCELLED';
    trip.cancelledBy = 'admin';
    trip.cancelReason = cleanReason;
    trip.cancelledAt = nowIso;
    clearPassengerBoardedInMock(tripId);

    if (trip.driverId) {
      const driver = findDriverMutable(trip.driverId);
      if (driver) {
        driver.status = driver.status === 'SUSPENDED' ? 'SUSPENDED' : 'ONLINE_IDLE';
        driver.updatedAt = nowIso;
      }
    }

    commitSharedMockState();
    return clone(trip);
  },

  async adjustWallet(input: AdminAdjustWalletInput): Promise<WalletTransaction> {
    const db = getSharedMockState();
    const amountYer = toIntegerYER(input.amountYer);
    const description = input.description.trim();

    if (!amountYer || amountYer === 0) {
      throw new Error('مبلغ التعديل يجب أن يكون عدداً صحيحاً غير صفري.');
    }
    if (
      (input.type === 'TOP_UP' ||
        input.type === 'BONUS' ||
        input.type === 'TRIP_EARNING') &&
      amountYer < 0
    ) {
      throw new Error(`نوع الحركة (${input.type}) يتطلب مبلغاً موجباً أكبر من صفر.`);
    }
    if (
      (input.type === 'WITHDRAWAL' || input.type === 'COMMISSION_DEDUCTION') &&
      amountYer > 0
    ) {
      throw new Error(`نوع الحركة (${input.type}) يتطلب مبلغاً سالباً أقل من صفر.`);
    }
    if (!description) {
      throw new Error('يرجى كتابة سبب/وصف واضح للحركة المالية.');
    }

    const nowIso = new Date().toISOString();
    let balanceAfterYer = 0;

    if (input.target === 'driver') {
      const driver = findDriverMutable(input.profileId);
      if (!driver) {
        throw new Error('ملف السائق غير موجود.');
      }
      balanceAfterYer = toIntegerYER(driver.walletBalanceYer + amountYer);
      driver.walletBalanceYer = balanceAfterYer;
      driver.updatedAt = nowIso;
    } else if (input.target === 'passenger') {
      if (db.passenger.id !== input.profileId) {
        throw new Error('ملف الراكب غير موجود.');
      }
      balanceAfterYer = toIntegerYER(db.passenger.walletBalanceYer + amountYer);
      if (balanceAfterYer < 0) {
        throw new Error(
          `لا يمكن أن يصبح رصيد محفظة الراكب سالباً (${balanceAfterYer} ر.ي).`,
        );
      }
      db.passenger.walletBalanceYer = balanceAfterYer;
      db.passenger.updatedAt = nowIso;
    } else {
      throw new Error('الهدف غير صالح. استخدم driver أو passenger فقط.');
    }

    const tx: WalletTransaction = {
      id: `wtx-adm-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      profileId: input.profileId,
      tripId: null,
      type: input.type,
      currency: 'YER',
      amountYer,
      balanceAfterYer,
      description,
      referenceCode: makeRefCode('ADM'),
      createdAt: nowIso,
    };

    db.walletTransactions.unshift(tx);
    commitSharedMockState();
    return clone(tx);
  },

  async listWalletTransactions(): Promise<WalletTransaction[]> {
    const db = getSharedMockState();
    return clone(
      [...db.walletTransactions].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    );
  },

  async listSupportTickets(): Promise<SupportTicket[]> {
    const db = getSharedMockState();
    return clone(
      [...db.supportTickets].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    );
  },

  async resolveSupportTicket(
    ticketId: string,
    resolutionNote: string,
  ): Promise<SupportTicket> {
    return this.updateSupportTicketStatus(ticketId, 'resolved', resolutionNote);
  },

  async updateSupportTicketStatus(
    ticketId: string,
    status: SupportTicketStatus,
    resolutionNote?: string,
  ): Promise<SupportTicket> {
    const db = getSharedMockState();
    const ticket = db.supportTickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw new Error('تذكرة الدعم غير موجودة.');
    }

    const nowIso = new Date().toISOString();
    ticket.status = status;
    ticket.updatedAt = nowIso;
    if (resolutionNote !== undefined) {
      ticket.resolutionNote = resolutionNote.trim() || null;
    }
    if (status === 'resolved' || status === 'closed') {
      ticket.resolvedAt = ticket.resolvedAt ?? nowIso;
    } else {
      ticket.resolvedAt = null;
    }

    commitSharedMockState();
    return clone(ticket);
  },
};
