import type {
  AssignedDriverCard,
  DriverProfile,
  GeoPoint,
  NearbyDriverCard,
  PassengerProfile,
  PricingRule,
  Trip,
  WalletTransaction,
} from '../types';
import { estimateFareYER } from '../utils/pricing';
import { calculateDistanceKm } from './location';
import type { CreateTripRequestInput, PassengerRepository } from './repository';
import {
  clearPassengerBoardedInMock,
  commitSharedMockState,
  DEMO_DRIVER_ID,
  getSharedMockState,
  saveSharedMockStateSilent,
} from './sharedMockState';

const NOW_ISO = () => new Date().toISOString();

function clone<T>(value: T): T {
  return structuredClone(value);
}

function getAllMockDrivers(): DriverProfile[] {
  const db = getSharedMockState();
  return [db.driver, ...db.extraDrivers];
}

/**
 * مستودع المحاكاة الخاص بتطبيق الراكب.
 * يقرأ ويكتب مباشرة من sharedMockState حتى تنعكس أي رحلة أو تغيير رصيد
 * فوراً بين تطبيق الراكب (#/passenger) وتطبيق السائق (#/driver).
 */
class MockPassengerRepository implements PassengerRepository {
  async getPassengerProfile(): Promise<PassengerProfile> {
    return clone(getSharedMockState().passenger);
  }

  async getActivePricingRules(city = 'صنعاء'): Promise<PricingRule[]> {
    const db = getSharedMockState();
    const cityRules = db.pricingRules.filter((r) => r.isActive && r.city === city);
    return clone(cityRules.length > 0 ? cityRules : db.pricingRules.filter((r) => r.isActive));
  }

  async getNearbyDrivers(
    point: GeoPoint,
    radiusKm = 8,
  ): Promise<NearbyDriverCard[]> {
    const clampedRadius = Math.min(Math.max(radiusKm, 0.5), 25);
    const drivers = getAllMockDrivers();

    const nearby: NearbyDriverCard[] = [];
    for (const d of drivers) {
      if (
        !d.isVerified ||
        d.status !== 'ONLINE_IDLE' ||
        !d.currentLocation ||
        !d.vehicle ||
        !d.vehicle.isActive
      ) {
        continue;
      }

      const distanceKm = calculateDistanceKm(point, d.currentLocation);
      if (distanceKm > clampedRadius) continue;

      nearby.push({
        id: d.id,
        fullName: d.profile?.fullName ?? (d.id === DEMO_DRIVER_ID ? 'سائق تاكسي صنعاء' : 'سائق متاح'),
        avatarUrl: d.profile?.avatarUrl ?? null,
        ratingAvg: d.ratingAvg,
        totalTrips: d.totalTrips,
        currentLocation: { ...d.currentLocation },
        distanceKm,
        vehicle: {
          brand: d.vehicle.brand,
          model: d.vehicle.model,
          year: d.vehicle.year,
          color: d.vehicle.color,
          category: d.vehicle.category,
        },
      });
    }

    // السائق القابل للقبول الفعلي يظهر أولاً إن كان متاحاً، ثم الترتيب حسب المسافة
    nearby.sort((a, b) => {
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      if (a.id === DEMO_DRIVER_ID) return -1;
      if (b.id === DEMO_DRIVER_ID) return 1;
      return 0;
    });

    return clone(nearby);
  }

  async createTripRequest(input: CreateTripRequestInput): Promise<Trip> {
    const db = getSharedMockState();
    const passengerId = db.passenger.id;

    if (!input.pickupAddress.trim() || !input.dropoffAddress.trim()) {
      throw new Error('يرجى تحديد عنوان الانطلاق وعنوان الوجهة.');
    }

    if (!Number.isFinite(input.tripDistanceKm) || input.tripDistanceKm <= 0) {
      throw new Error('مسافة الرحلة التقديرية غير صالحة.');
    }

    if (!Number.isFinite(input.estimatedDurationMin) || input.estimatedDurationMin <= 0) {
      throw new Error('مدة الرحلة التقديرية غير صالحة.');
    }

    const straightKm = calculateDistanceKm(
      { lat: input.pickupLat, lng: input.pickupLng },
      { lat: input.dropoffLat, lng: input.dropoffLng },
    );
    if (straightKm > 0.2 && input.tripDistanceKm < straightKm * 0.8) {
      throw new Error('المسافة التقديرية أقل بشكل غير منطقي من المسافة المستقيمة بين النقطتين.');
    }

    const existingActive = db.trips.find(
      (t) =>
        t.passengerId === passengerId &&
        (t.status === 'PENDING' ||
          t.status === 'EN_ROUTE_TO_PICKUP' ||
          t.status === 'ARRIVED_AT_PICKUP' ||
          t.status === 'IN_PROGRESS'),
    );
    if (existingActive) {
      throw new Error('لديك طلب رحلة معلّق أو رحلة نشطة بالفعل.');
    }

    const rule =
      db.pricingRules.find(
        (r) =>
          r.isActive &&
          r.vehicleCategory === input.requestedVehicleCategory &&
          r.city === (db.passenger.profile?.city || 'صنعاء'),
      ) ??
      db.pricingRules.find(
        (r) => r.isActive && r.vehicleCategory === input.requestedVehicleCategory,
      );

    if (!rule || !Number.isInteger(rule.roundingStepYer) || rule.roundingStepYer <= 0) {
      throw new Error('لا توجد قاعدة تسعيرة فعّالة لهذه الفئة حالياً.');
    }

    const estimatedFareYer = estimateFareYER(
      input.tripDistanceKm,
      input.estimatedDurationMin,
      rule,
    );

    if (
      input.paymentMethod === 'wallet' &&
      db.passenger.walletBalanceYer < estimatedFareYer
    ) {
      throw new Error(
        `رصيد المحفظة غير كافٍ (${db.passenger.walletBalanceYer} ر.ي) لتغطية الأجرة التقديرية (${estimatedFareYer} ر.ي).`,
      );
    }

    const newTrip: Trip = {
      id: `trip-pass-${db.seqCounter++}`,
      passengerId,
      driverId: null,
      vehicleId: null,
      pricingRuleId: rule.id,
      requestedVehicleCategory: input.requestedVehicleCategory,
      status: 'PENDING',
      currency: 'YER',
      pickup: {
        address: input.pickupAddress.trim(),
        landmark: input.pickupLandmark?.trim() || undefined,
        point: { lat: input.pickupLat, lng: input.pickupLng },
      },
      dropoff: {
        address: input.dropoffAddress.trim(),
        landmark: input.dropoffLandmark?.trim() || undefined,
        point: { lat: input.dropoffLat, lng: input.dropoffLng },
      },
      pickupDistanceKm: null,
      pickupEtaMin: null,
      tripDistanceKm: Number(input.tripDistanceKm.toFixed(2)),
      estimatedDurationMin: Math.round(input.estimatedDurationMin),
      actualDurationMin: null,
      estimatedFareYer,
      finalFareYer: null,
      commissionYer: null,
      driverEarningYer: null,
      paymentMethod: input.paymentMethod,
      passengerNameSnapshot: db.passenger.profile?.fullName ?? 'راكب تجريبي',
      passengerPhoneSnapshot: db.passenger.profile?.phone ?? undefined,
      passengerRating: null,
      driverRating: null,
      requestedAt: NOW_ISO(),
    };

    db.trips.unshift(newTrip);
    commitSharedMockState();
    return clone(newTrip);
  }

  async getActiveTrip(): Promise<Trip | null> {
    const db = getSharedMockState();
    const active = db.trips.find(
      (t) =>
        t.passengerId === db.passenger.id &&
        (t.status === 'PENDING' ||
          t.status === 'EN_ROUTE_TO_PICKUP' ||
          t.status === 'ARRIVED_AT_PICKUP' ||
          t.status === 'IN_PROGRESS'),
    );
    return active ? clone(active) : null;
  }

  async getTrips(): Promise<Trip[]> {
    const db = getSharedMockState();
    return clone(
      db.trips
        .filter((t) => t.passengerId === db.passenger.id)
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    );
  }

  async getAssignedDriverCard(tripId: string): Promise<AssignedDriverCard | null> {
    const db = getSharedMockState();
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip || trip.passengerId !== db.passenger.id || !trip.driverId) {
      return null;
    }

    const driver = getAllMockDrivers().find((d) => d.id === trip.driverId);
    if (!driver) return null;

    const vehicle =
      db.vehicles.find((v) => v.id === (trip.vehicleId ?? driver.activeVehicleId)) ??
      driver.vehicle ??
      null;

    return clone({
      tripId: trip.id,
      driverId: driver.id,
      fullName: driver.profile?.fullName ?? 'سائق تاكسي صنعاء',
      avatarUrl: driver.profile?.avatarUrl ?? null,
      driverPhone: driver.profile?.phone ?? null,
      ratingAvg: driver.ratingAvg,
      totalTrips: driver.totalTrips,
      currentLocation: driver.currentLocation ? { ...driver.currentLocation } : null,
      lastLocationUpdatedAt: driver.lastLocationUpdatedAt ?? null,
      vehicle: vehicle
        ? {
            plateNumber: vehicle.plateNumber,
            brand: vehicle.brand,
            model: vehicle.model,
            year: vehicle.year,
            color: vehicle.color,
            category: vehicle.category,
          }
        : null,
    });
  }

  async cancelTripByPassenger(tripId: string, reason?: string): Promise<Trip> {
    const db = getSharedMockState();
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip || trip.passengerId !== db.passenger.id) {
      throw new Error('الرحلة غير موجودة.');
    }

    if (
      trip.status !== 'PENDING' &&
      trip.status !== 'EN_ROUTE_TO_PICKUP' &&
      trip.status !== 'ARRIVED_AT_PICKUP'
    ) {
      throw new Error('لا يمكن إلغاء الرحلة في حالتها الحالية.');
    }

    trip.status = 'CANCELLED';
    trip.cancelledBy = 'passenger';
    trip.cancelReason = reason?.trim() || null;
    trip.cancelledAt = NOW_ISO();
    clearPassengerBoardedInMock(tripId);

    if (trip.driverId === db.driver.id && db.driver.status !== 'SUSPENDED') {
      db.driver.status = 'ONLINE_IDLE';
      db.driver.updatedAt = NOW_ISO();
    } else if (trip.driverId) {
      const extra = db.extraDrivers.find((d) => d.id === trip.driverId);
      if (extra && extra.status !== 'SUSPENDED') {
        extra.status = 'ONLINE_IDLE';
        extra.updatedAt = NOW_ISO();
      }
    }

    commitSharedMockState();
    return clone(trip);
  }

  async submitTripRating(tripId: string, rating: number): Promise<Trip> {
    const intRating = Math.round(rating);
    if (!Number.isFinite(intRating) || intRating < 1 || intRating > 5) {
      throw new Error('قيمة التقييم يجب أن تكون بين 1 و 5 نجوم.');
    }

    const db = getSharedMockState();
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip || trip.passengerId !== db.passenger.id) {
      throw new Error('الرحلة غير موجودة.');
    }

    if (trip.status !== 'COMPLETED') {
      throw new Error('لا يمكن التقييم إلا بعد إكمال الرحلة.');
    }

    if (trip.driverRating !== null && trip.driverRating !== undefined) {
      throw new Error('تم تقييم هذه الرحلة مسبقاً.');
    }

    trip.driverRating = intRating;

    if (trip.driverId) {
      const targetDriver =
        trip.driverId === db.driver.id
          ? db.driver
          : db.extraDrivers.find((d) => d.id === trip.driverId);
      if (targetDriver) {
        const rated = db.trips.filter(
          (t) =>
            t.driverId === targetDriver.id &&
            t.status === 'COMPLETED' &&
            typeof t.driverRating === 'number',
        );
        if (rated.length > 0) {
          const avg =
            rated.reduce((sum, t) => sum + (t.driverRating ?? 0), 0) / rated.length;
          targetDriver.ratingAvg = Number(avg.toFixed(2));
          targetDriver.updatedAt = NOW_ISO();
        }
      }
    }

    commitSharedMockState();
    return clone(trip);
  }

  async getWalletTransactions(): Promise<WalletTransaction[]> {
    const db = getSharedMockState();
    return clone(
      db.walletTransactions
        .filter((tx) => tx.profileId === db.passenger.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }
}

export const passengerMockRepository: PassengerRepository =
  new MockPassengerRepository();

/**
 * تحديث موقع السائق داخل sharedMockState أثناء محاكاة الحركة في وضع mock فقط،
 * مع الحفظ الصامت في localStorage حتى يبقى متزامناً مع #/driver دون إطلاق
 * عاصفة إعادة تحميل للمستمعين في كل إطار.
 */
export function updateMockDriverLocation(driverId: string, point: GeoPoint): void {
  const db = getSharedMockState();
  const target =
    db.driver.id === driverId
      ? db.driver
      : db.extraDrivers.find((d) => d.id === driverId);
  if (!target) return;

  const now = NOW_ISO();
  target.currentLocation = { lat: point.lat, lng: point.lng };
  target.lastLocationUpdatedAt = now;
  target.updatedAt = now;
  saveSharedMockStateSilent();
}
