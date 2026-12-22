import type {
  AppNotification,
  DriverProfile,
  DriverStatus,
  GeoPoint,
  PricingRule,
  SupportTicket,
  Trip,
  VehicleCategory,
  WalletTransaction,
} from '../types';
import { calculateTripSettlement, estimateFareYER } from '../utils/pricing';
import type {
  CreateSupportTicketInput,
  DataRepository,
  DriverTripTransitionStatus,
  UpdateTripStatusOptions,
} from './repository';
import {
  clearPassengerBoardedInMock,
  commitSharedMockState,
  getSharedMockState,
  MOCK_REQUEST_TEMPLATES,
  resetSharedMockState,
} from './sharedMockState';

const NOW_ISO = () => new Date().toISOString();

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * مستودع المحاكاة الخاص بتطبيق السائق.
 * يقرأ ويكتب مباشرة من sharedMockState المشترك حتى تنعكس أي رحلة
 * أو حركة محفظة فوراً بين تطبيق السائق والراكب ولوحة الإدارة.
 */
class MockDataRepository implements DataRepository {
  private findRule(category: VehicleCategory = 'economy', city = 'صنعاء'): PricingRule {
    const db = getSharedMockState();
    const exact = db.pricingRules.find(
      (r) => r.isActive && r.vehicleCategory === category && r.city === city,
    );
    return exact ?? db.pricingRules[0];
  }

  private findActiveTripInternal(): Trip | undefined {
    const db = getSharedMockState();
    return db.trips.find(
      (t) =>
        t.driverId === db.driver.id &&
        (t.status === 'EN_ROUTE_TO_PICKUP' ||
          t.status === 'ARRIVED_AT_PICKUP' ||
          t.status === 'IN_PROGRESS'),
    );
  }

  async getDriverProfile(): Promise<DriverProfile> {
    return clone(getSharedMockState().driver);
  }

  async updateDriverStatus(status: DriverStatus): Promise<DriverProfile> {
    const db = getSharedMockState();
    if (db.driver.status === 'SUSPENDED') {
      throw new Error('حساب السائق موقوف حالياً ولا يمكن تغيير الحالة.');
    }
    db.driver.status = status;
    db.driver.updatedAt = NOW_ISO();
    commitSharedMockState();
    return clone(db.driver);
  }

  async updateDriverLocation(point: GeoPoint): Promise<DriverProfile> {
    const db = getSharedMockState();
    db.driver.currentLocation = { lat: point.lat, lng: point.lng };
    db.driver.lastLocationUpdatedAt = NOW_ISO();
    db.driver.updatedAt = NOW_ISO();
    commitSharedMockState();
    return clone(db.driver);
  }

  async getActivePricingRule(
    vehicleCategory: VehicleCategory = 'economy',
    city = 'صنعاء',
  ): Promise<PricingRule> {
    return clone(this.findRule(vehicleCategory, city));
  }

  async getTrips(): Promise<Trip[]> {
    const db = getSharedMockState();
    return clone(
      db.trips.filter(
        (t) => t.driverId === db.driver.id || (t.status === 'PENDING' && !t.driverId),
      ),
    );
  }

  async getActiveTrip(): Promise<Trip | null> {
    const active = this.findActiveTripInternal();
    return active ? clone(active) : null;
  }

  async simulateIncomingTripRequest(): Promise<Trip> {
    const db = getSharedMockState();
    const existingActive = this.findActiveTripInternal();
    if (existingActive) {
      throw new Error('لديك رحلة نشطة حالياً. أكملها أو ألغها قبل محاكاة طلب جديد.');
    }

    // إذا وُجد طلب PENDING غير مرفوض أنشأه الراكب، اعرضه أولاً
    const passengerPending = [...db.trips]
      .filter(
        (t) =>
          t.status === 'PENDING' &&
          !t.driverId &&
          t.requestedVehicleCategory === (db.driver.vehicle?.category ?? 'economy') &&
          !db.tripRejections.some(
            (r) => r.tripId === t.id && r.driverId === db.driver.id,
          ),
      )
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))[0];

    if (passengerPending) {
      return clone(passengerPending);
    }

    const template =
      MOCK_REQUEST_TEMPLATES[db.nextRequestCursor % MOCK_REQUEST_TEMPLATES.length];
    db.nextRequestCursor += 1;

    const rule = this.findRule(db.driver.vehicle?.category ?? 'economy', 'صنعاء');
    const estimatedFareYer = estimateFareYER(
      template.tripDistanceKm,
      template.estimatedDurationMin,
      rule,
    );

    const tripId = `trip-demo-${db.seqCounter++}`;
    const newTrip: Trip = {
      id: tripId,
      passengerId: template.passengerId,
      driverId: null,
      vehicleId: null,
      pricingRuleId: rule.id,
      requestedVehicleCategory: rule.vehicleCategory,
      status: 'PENDING',
      currency: 'YER',
      pickup: clone(template.pickup),
      dropoff: clone(template.dropoff),
      pickupDistanceKm: template.pickupDistanceKm,
      pickupEtaMin: template.pickupEtaMin,
      tripDistanceKm: template.tripDistanceKm,
      estimatedDurationMin: template.estimatedDurationMin,
      actualDurationMin: null,
      estimatedFareYer,
      finalFareYer: null,
      commissionYer: null,
      driverEarningYer: null,
      paymentMethod: template.paymentMethod,
      passengerNameSnapshot: template.passengerName,
      passengerPhoneSnapshot: template.passengerPhone,
      requestedAt: NOW_ISO(),
    };

    db.trips.unshift(newTrip);
    commitSharedMockState();
    return clone(newTrip);
  }

  async acceptTrip(tripId: string): Promise<Trip> {
    const db = getSharedMockState();
    if (this.findActiveTripInternal()) {
      throw new Error('لديك رحلة نشطة بالفعل. يرجى إكمالها قبل قبول طلب جديد.');
    }

    const trip = db.trips.find(
      (t) => t.id === tripId && t.status === 'PENDING' && !t.driverId,
    );

    if (!trip) {
      throw new Error('عذراً، لم تعد هذه الرحلة متاحة أو تم قبولها مسبقاً.');
    }

    trip.driverId = db.driver.id;
    trip.vehicleId = db.driver.activeVehicleId ?? null;
    trip.status = 'EN_ROUTE_TO_PICKUP';
    trip.acceptedAt = NOW_ISO();

    db.driver.status = 'BUSY';
    db.driver.updatedAt = NOW_ISO();

    commitSharedMockState();
    return clone(trip);
  }

  async rejectTrip(tripId: string): Promise<void> {
    const db = getSharedMockState();
    const alreadyRecorded = db.tripRejections.some(
      (r) => r.tripId === tripId && r.driverId === db.driver.id,
    );
    if (!alreadyRecorded) {
      db.tripRejections.push({
        tripId,
        driverId: db.driver.id,
        createdAt: NOW_ISO(),
      });
    }
    commitSharedMockState();
  }

  async updateTripStatus(
    tripId: string,
    status: DriverTripTransitionStatus,
    options: UpdateTripStatusOptions = {},
  ): Promise<Trip> {
    const db = getSharedMockState();
    const trip = db.trips.find(
      (t) => t.id === tripId && t.driverId === db.driver.id,
    );
    if (!trip) {
      throw new Error('الرحلة غير موجودة لهذا السائق.');
    }

    if (status === 'ARRIVED_AT_PICKUP' && trip.status === 'EN_ROUTE_TO_PICKUP') {
      trip.status = 'ARRIVED_AT_PICKUP';
      trip.arrivedAt = NOW_ISO();
      commitSharedMockState();
      return clone(trip);
    }

    if (status === 'IN_PROGRESS' && trip.status === 'ARRIVED_AT_PICKUP') {
      trip.status = 'IN_PROGRESS';
      trip.startedAt = NOW_ISO();
      clearPassengerBoardedInMock(tripId);
      commitSharedMockState();
      return clone(trip);
    }

    if (
      status === 'CANCELLED' &&
      (trip.status === 'EN_ROUTE_TO_PICKUP' || trip.status === 'ARRIVED_AT_PICKUP')
    ) {
      trip.status = 'CANCELLED';
      trip.cancelledBy = 'driver';
      trip.cancelReason = options.cancelReason?.trim() || null;
      trip.cancelledAt = NOW_ISO();
      clearPassengerBoardedInMock(tripId);

      db.driver.status = db.driver.status === 'SUSPENDED' ? 'SUSPENDED' : 'ONLINE_IDLE';
      db.driver.updatedAt = NOW_ISO();
      commitSharedMockState();
      return clone(trip);
    }

    throw new Error(`انتقال حالة الرحلة غير مسموح به من ${trip.status} إلى ${status}.`);
  }

  async completeTrip(
    tripId: string,
    actualDistanceKm: number,
    actualDurationMin: number,
  ): Promise<Trip> {
    const db = getSharedMockState();
    const trip = db.trips.find(
      (t) =>
        t.id === tripId &&
        t.driverId === db.driver.id &&
        t.status === 'IN_PROGRESS',
    );
    if (!trip) {
      throw new Error('الرحلة غير موجودة أو ليست في حالة قيد التنفيذ.');
    }

    const rule = this.findRule(trip.requestedVehicleCategory, 'صنعاء');
    const finalFareYer = estimateFareYER(actualDistanceKm, actualDurationMin, rule);
    const settlement = calculateTripSettlement(finalFareYer, rule);
    const refCode = `TRIP-${trip.id.slice(-8).toUpperCase()}`;
    const now = NOW_ISO();

    let nextDriverBalance = db.driver.walletBalanceYer;
    let nextPassengerBalance = db.passenger.walletBalanceYer;

    if (trip.paymentMethod === 'cash') {
      if (settlement.commissionYer > 0) {
        nextDriverBalance -= settlement.commissionYer;
        db.walletTransactions.unshift({
          id: `wtx-demo-${Date.now()}-c`,
          profileId: db.driver.id,
          tripId: trip.id,
          type: 'COMMISSION_DEDUCTION',
          currency: 'YER',
          amountYer: -settlement.commissionYer,
          balanceAfterYer: nextDriverBalance,
          description: 'خصم عمولة المنصة لرحلة نقدية',
          referenceCode: refCode,
          createdAt: now,
        });
      }
    } else {
      if (nextPassengerBalance < settlement.finalFareYer) {
        throw new Error(
          `رصيد محفظة الراكب غير كافٍ (${nextPassengerBalance} ر.ي) لسداد الأجرة (${settlement.finalFareYer} ر.ي).`,
        );
      }

      if (settlement.finalFareYer > 0) {
        nextPassengerBalance -= settlement.finalFareYer;
        db.walletTransactions.unshift({
          id: `wtx-pass-${Date.now()}-p`,
          profileId: trip.passengerId,
          tripId: trip.id,
          type: 'ADJUSTMENT',
          currency: 'YER',
          amountYer: -settlement.finalFareYer,
          balanceAfterYer: nextPassengerBalance,
          description: 'دفع أجرة رحلة عبر المحفظة',
          referenceCode: refCode,
          createdAt: now,
        });

        nextDriverBalance += settlement.finalFareYer;
        db.walletTransactions.unshift({
          id: `wtx-demo-${Date.now()}-e`,
          profileId: db.driver.id,
          tripId: trip.id,
          type: 'TRIP_EARNING',
          currency: 'YER',
          amountYer: settlement.finalFareYer,
          balanceAfterYer: nextDriverBalance,
          description: 'إيراد رحلة مدفوعة عبر المحفظة',
          referenceCode: refCode,
          createdAt: now,
        });
      }

      if (settlement.commissionYer > 0) {
        nextDriverBalance -= settlement.commissionYer;
        db.walletTransactions.unshift({
          id: `wtx-demo-${Date.now()}-c`,
          profileId: db.driver.id,
          tripId: trip.id,
          type: 'COMMISSION_DEDUCTION',
          currency: 'YER',
          amountYer: -settlement.commissionYer,
          balanceAfterYer: nextDriverBalance,
          description: 'خصم عمولة المنصة لرحلة محفظة',
          referenceCode: refCode,
          createdAt: now,
        });
      }
    }

    trip.tripDistanceKm = Number(actualDistanceKm.toFixed(2));
    trip.actualDurationMin = Math.round(actualDurationMin);
    trip.finalFareYer = settlement.finalFareYer;
    trip.commissionYer = settlement.commissionYer;
    trip.driverEarningYer = settlement.driverEarningYer;
    trip.status = 'COMPLETED';
    trip.completedAt = now;

    db.driver.walletBalanceYer = nextDriverBalance;
    db.driver.totalTrips += 1;
    db.driver.status = db.driver.status === 'SUSPENDED' ? 'SUSPENDED' : 'ONLINE_IDLE';
    db.driver.updatedAt = now;

    if (trip.passengerId === db.passenger.id) {
      db.passenger.walletBalanceYer = nextPassengerBalance;
      db.passenger.totalTrips += 1;
      db.passenger.updatedAt = now;
    }

    commitSharedMockState();
    return clone(trip);
  }

  async getWalletTransactions(): Promise<WalletTransaction[]> {
    const db = getSharedMockState();
    return clone(db.walletTransactions.filter((tx) => tx.profileId === db.driver.id));
  }

  async getNotifications(): Promise<AppNotification[]> {
    const db = getSharedMockState();
    return clone(db.notifications.filter((n) => n.recipientId === db.driver.id));
  }

  async markNotificationRead(notificationId: string): Promise<AppNotification> {
    const db = getSharedMockState();
    const notification = db.notifications.find((n) => n.id === notificationId);
    if (!notification) {
      throw new Error('الإشعار غير موجود.');
    }
    notification.isRead = true;
    commitSharedMockState();
    return clone(notification);
  }

  async createSupportTicket(input: CreateSupportTicketInput): Promise<SupportTicket> {
    const subject = input.subject.trim();
    const message = input.message.trim();
    if (subject.length < 3 || message.length < 5) {
      throw new Error('يرجى كتابة عنوان واضح ووصف كافٍ لتذكرة الدعم.');
    }

    const db = getSharedMockState();
    const now = NOW_ISO();
    const ticket: SupportTicket = {
      id: `ticket-demo-${Date.now()}`,
      createdById: db.driver.id,
      createdByRole: 'driver',
      tripId: input.tripId ?? null,
      subject,
      message,
      category: input.category,
      priority: input.priority ?? 'normal',
      status: 'open',
      assignedAdminId: null,
      resolutionNote: null,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    };

    db.supportTickets.unshift(ticket);
    commitSharedMockState();
    return clone(ticket);
  }

  async getSupportTickets(): Promise<SupportTicket[]> {
    const db = getSharedMockState();
    return clone(db.supportTickets.filter((t) => t.createdById === db.driver.id));
  }

  resetState(): void {
    resetSharedMockState();
  }
}

const mockRepositoryInstance = new MockDataRepository();
export const mockRepository: DataRepository = mockRepositoryInstance;

/** إعادة ضبط البيانات التجريبية المشتركة (تعمل في وضع mock فقط) */
export function resetMockData(): void {
  mockRepositoryInstance.resetState();
}
