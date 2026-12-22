import type {
  AppNotification,
  DriverProfile,
  DriverStatus,
  GeoPoint,
  PricingRule,
  SupportTicket,
  Trip,
  Vehicle,
  VehicleCategory,
  WalletTransaction,
} from '../types';
import type {
  CreateSupportTicketInput,
  DataRepository,
  DriverTripTransitionStatus,
  UpdateTripStatusOptions,
} from './repository';
import { isSupabaseReady, requireSupabaseClient, supabase } from './supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface DriverRealtimeCallbacks {
  /** يُستدعى عند وصول طلب معلّق جديد (بدون رقم هاتف العميل قبل القبول) */
  onPendingTripAvailable?: (trip: Trip) => void;
  /** يُستدعى عند تحديث حالة رحلة مرتبطة بالسائق (مثل إلغاء الراكب أو الأدمن) */
  onAssignedTripUpdated?: (trip: Trip) => void;
}

/**
 * جلب الطلبات المعلّقة عبر دالة RPC الآمنة get_available_pending_trips
 * والتي تحجب passenger_phone_snapshot قبل القبول.
 */
export async function getAvailablePendingTrips(): Promise<Trip[]> {
  if (!isSupabaseReady || !supabase) {
    return [];
  }

  const { data, error } = await supabase.rpc('get_available_pending_trips');
  if (error || !Array.isArray(data)) {
    return [];
  }

  return data.map(mapTripRow);
}

/**
 * الاشتراك في تحديثات Supabase Realtime لجدول trips:
 * - عند وجود السائق في حالة ONLINE_IDLE: يراقب الطلبات المعلّقة الجديدة ويجلبها عبر RPC الآمنة.
 * - يراقب أي تحديث على الرحلة المعيّنة للسائق (مثلاً إلغاؤها من الراكب أو الأدمن).
 * يرجع دالة تنظيف تزيل القناة بالكامل عبر removeChannel.
 */
export function subscribeToDriverRealtime(
  driverId: string,
  callbacks: DriverRealtimeCallbacks,
): () => void {
  if (!isSupabaseReady || !supabase || !driverId) {
    return () => {};
  }

  const client = supabase;
  const channelName = `driver-trips-${driverId}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'trips',
        filter: `driver_id=eq.${driverId}`,
      },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | undefined;
        if (nextRow && typeof nextRow.id === 'string') {
          callbacks.onAssignedTripUpdated?.(mapTripRow(nextRow));
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'trips',
        filter: 'status=eq.PENDING',
      },
      () => {
        // جلب الطلب عبر RPC الآمنة لضمان عدم كشف رقم هاتف العميل قبل القبول
        void getAvailablePendingTrips().then((pendingTrips) => {
          if (pendingTrips.length > 0) {
            callbacks.onPendingTripAvailable?.(pendingTrips[0]);
          }
        });
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

function mapVehicleRow(row: any): Vehicle {
  return {
    id: row.id,
    driverId: row.driver_id,
    plateNumber: row.plate_number,
    brand: row.brand,
    model: row.model,
    year: row.year,
    color: row.color,
    category: row.category,
    seatsCount: row.seats_count,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPricingRuleRow(row: any): PricingRule {
  return {
    id: row.id,
    city: row.city,
    vehicleCategory: row.vehicle_category,
    currency: 'YER',
    baseFareYer: row.base_fare_yer,
    perKmYer: row.per_km_yer,
    perMinuteYer: row.per_minute_yer,
    minimumFareYer: row.minimum_fare_yer,
    commissionRate: Number(row.commission_rate),
    roundingStepYer: row.rounding_step_yer,
    isActive: row.is_active,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to ?? null,
  };
}

function mapTripRow(row: any): Trip {
  return {
    id: row.id,
    passengerId: row.passenger_id,
    driverId: row.driver_id ?? null,
    vehicleId: row.vehicle_id ?? null,
    pricingRuleId: row.pricing_rule_id ?? null,
    requestedVehicleCategory: row.requested_vehicle_category,
    status: row.status,
    currency: 'YER',
    pickup: {
      address: row.pickup_address,
      landmark: row.pickup_landmark ?? undefined,
      point: { lat: row.pickup_lat, lng: row.pickup_lng },
    },
    dropoff: {
      address: row.dropoff_address,
      landmark: row.dropoff_landmark ?? undefined,
      point: { lat: row.dropoff_lat, lng: row.dropoff_lng },
    },
    pickupDistanceKm:
      row.pickup_distance_km === null || row.pickup_distance_km === undefined
        ? null
        : Number(row.pickup_distance_km),
    pickupEtaMin:
      row.pickup_eta_min === null || row.pickup_eta_min === undefined
        ? null
        : Number(row.pickup_eta_min),
    tripDistanceKm: Number(row.trip_distance_km),
    estimatedDurationMin: Number(row.estimated_duration_min),
    actualDurationMin:
      row.actual_duration_min === null || row.actual_duration_min === undefined
        ? null
        : Number(row.actual_duration_min),
    estimatedFareYer: row.estimated_fare_yer,
    finalFareYer: row.final_fare_yer ?? null,
    commissionYer: row.commission_yer ?? null,
    driverEarningYer: row.driver_earning_yer ?? null,
    paymentMethod: row.payment_method,
    cancelledBy: row.cancelled_by ?? null,
    cancelReason: row.cancel_reason ?? null,
    passengerNameSnapshot: row.passenger_name_snapshot ?? undefined,
    passengerPhoneSnapshot: row.passenger_phone_snapshot ?? undefined,
    passengerRating: row.passenger_rating ?? null,
    driverRating: row.driver_rating ?? null,
    requestedAt: row.requested_at,
    acceptedAt: row.accepted_at ?? null,
    arrivedAt: row.arrived_at ?? null,
    startedAt: row.started_at ?? null,
    completedAt: row.completed_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
  };
}

function mapWalletTxRow(row: any): WalletTransaction {
  return {
    id: row.id,
    profileId: row.profile_id,
    tripId: row.trip_id ?? null,
    type: row.type,
    currency: 'YER',
    amountYer: row.amount_yer,
    balanceAfterYer: row.balance_after_yer,
    description: row.description,
    referenceCode: row.reference_code ?? null,
    createdAt: row.created_at,
  };
}

function mapNotificationRow(row: any): AppNotification {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    category: row.category,
    title: row.title,
    body: row.body,
    isRead: row.is_read,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
  };
}

function mapSupportTicketRow(row: any): SupportTicket {
  return {
    id: row.id,
    createdById: row.created_by_id,
    createdByRole: row.created_by_role,
    tripId: row.trip_id ?? null,
    subject: row.subject,
    message: row.message,
    category: row.category,
    priority: row.priority,
    status: row.status,
    assignedAdminId: row.assigned_admin_id ?? null,
    resolutionNote: row.resolution_note ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at ?? null,
  };
}

async function requireAuthUserId(): Promise<string> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('يجب تسجيل الدخول بحساب السائق أولاً.');
  }
  return data.user.id;
}

class SupabaseDataRepository implements DataRepository {
  async getDriverProfile(): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('driver_profiles')
      .select('*, profiles(full_name, phone, email, avatar_url, city)')
      .eq('id', userId)
      .single();

    if (error || !data) {
      if (error?.code === 'PGRST116' || (!error && !data)) {
        throw new Error(
          'لم يتم العثور على ملف سائق مرتبط بهذا الحساب في قاعدة البيانات. يرجى التواصل مع الإدارة لتفعيل حساب السائق.',
        );
      }
      throw new Error(error?.message || 'تعذّر جلب ملف السائق من قاعدة البيانات.');
    }

    let vehicle: Vehicle | null = null;
    if (data.active_vehicle_id) {
      const { data: vData } = await client
        .from('vehicles')
        .select('*')
        .eq('id', data.active_vehicle_id)
        .maybeSingle();
      if (vData) {
        vehicle = mapVehicleRow(vData);
      }
    }

    return {
      id: data.id,
      licenseNumber: data.license_number,
      nationalId: data.national_id ?? null,
      isVerified: data.is_verified,
      status: data.status,
      ratingAvg: Number(data.rating_avg),
      totalTrips: data.total_trips,
      currentLocation:
        data.current_lat !== null && data.current_lng !== null
          ? { lat: data.current_lat, lng: data.current_lng }
          : null,
      lastLocationUpdatedAt: data.last_location_updated_at ?? null,
      activeVehicleId: data.active_vehicle_id ?? null,
      vehicle,
      walletBalanceYer: data.wallet_balance_yer,
      profile: data.profiles
        ? {
            fullName: data.profiles.full_name,
            phone: data.profiles.phone,
            email: data.profiles.email ?? null,
            avatarUrl: data.profiles.avatar_url ?? null,
            city: data.profiles.city,
          }
        : null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async updateDriverStatus(status: DriverStatus): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { error } = await client
      .from('driver_profiles')
      .update({ status })
      .eq('id', userId);

    if (error) {
      throw new Error(error.message || 'تعذّر تحديث حالة السائق.');
    }

    return this.getDriverProfile();
  }

  async updateDriverLocation(point: GeoPoint): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { error } = await client
      .from('driver_profiles')
      .update({
        current_lat: point.lat,
        current_lng: point.lng,
        last_location_updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      throw new Error(error.message || 'تعذّر تحديث الموقع الجغرافي.');
    }

    return this.getDriverProfile();
  }

  async getActivePricingRule(
    vehicleCategory: VehicleCategory = 'economy',
    city = 'صنعاء',
  ): Promise<PricingRule> {
    const client = requireSupabaseClient();

    const { data, error } = await client
      .from('pricing_rules')
      .select('*')
      .eq('is_active', true)
      .eq('city', city)
      .eq('vehicle_category', vehicleCategory)
      .order('effective_from', { ascending: false })
      .limit(1)
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'لا توجد قاعدة تسعيرة فعالة حالياً.');
    }

    return mapPricingRuleRow(data);
  }

  async getTrips(): Promise<Trip[]> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('trips')
      .select('*')
      .eq('driver_id', userId)
      .order('requested_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب سجل الرحلات.');
    }

    return (data ?? []).map(mapTripRow);
  }

  async getActiveTrip(): Promise<Trip | null> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('trips')
      .select('*')
      .eq('driver_id', userId)
      .in('status', ['EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS'])
      .order('accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'تعذّر التحقق من الرحلة النشطة.');
    }

    return data ? mapTripRow(data) : null;
  }

  async simulateIncomingTripRequest(): Promise<Trip> {
    throw new Error('محاكاة الطلبات متاحة في وضع التجربة (VITE_DATA_MODE=mock) فقط.');
  }

  async acceptTrip(tripId: string): Promise<Trip> {
    const client = requireSupabaseClient();

    const { data, error } = await client.rpc('accept_trip', {
      p_trip_id: tripId,
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر قبول الرحلة.');
    }

    return mapTripRow(data);
  }

  async rejectTrip(tripId: string): Promise<void> {
    const client = requireSupabaseClient();
    const { error } = await client.rpc('reject_trip', {
      p_trip_id: tripId,
    });

    if (error) {
      throw new Error(error.message || 'تعذّر تسجيل رفض الطلب.');
    }
  }

  async updateTripStatus(
    tripId: string,
    status: DriverTripTransitionStatus,
    options: UpdateTripStatusOptions = {},
  ): Promise<Trip> {
    const client = requireSupabaseClient();

    const { data, error } = await client.rpc('update_trip_status', {
      p_trip_id: tripId,
      p_status: status,
      p_cancel_reason: options.cancelReason ?? null,
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر تحديث حالة الرحلة.');
    }

    return mapTripRow(data);
  }

  async completeTrip(
    tripId: string,
    actualDistanceKm: number,
    actualDurationMin: number,
  ): Promise<Trip> {
    const client = requireSupabaseClient();

    const { data, error } = await client.rpc('complete_trip', {
      p_trip_id: tripId,
      p_actual_distance_km: actualDistanceKm,
      p_actual_duration_min: Math.round(actualDurationMin),
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر إكمال الرحلة وتسوية المحفظة.');
    }

    return mapTripRow(data);
  }

  async getWalletTransactions(): Promise<WalletTransaction[]> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('wallet_transactions')
      .select('*')
      .eq('profile_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب حركات المحفظة.');
    }

    return (data ?? []).map(mapWalletTxRow);
  }

  async getNotifications(): Promise<AppNotification[]> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب الإشعارات.');
    }

    return (data ?? []).map(mapNotificationRow);
  }

  async markNotificationRead(notificationId: string): Promise<AppNotification> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('recipient_id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر تحديث حالة الإشعار.');
    }

    return mapNotificationRow(data);
  }

  async createSupportTicket(input: CreateSupportTicketInput): Promise<SupportTicket> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('support_tickets')
      .insert({
        created_by_id: userId,
        created_by_role: 'driver',
        trip_id: input.tripId ?? null,
        subject: input.subject.trim(),
        message: input.message.trim(),
        category: input.category,
        priority: input.priority ?? 'normal',
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر إنشاء تذكرة الدعم الفني.');
    }

    return mapSupportTicketRow(data);
  }

  async getSupportTickets(): Promise<SupportTicket[]> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('support_tickets')
      .select('*')
      .eq('created_by_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب تذاكر الدعم الفني.');
    }

    return (data ?? []).map(mapSupportTicketRow);
  }
}

export const supabaseRepository: DataRepository = new SupabaseDataRepository();
