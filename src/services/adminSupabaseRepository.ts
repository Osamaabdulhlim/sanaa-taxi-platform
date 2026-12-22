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
import { getDataMode } from './config';
import type {
  AdminAdjustWalletInput,
  AdminCreateDriverInput,
  AdminOnboardExistingDriverInput,
  AdminOverviewStats,
  AdminRepository,
  AdminUpsertDriverVehicleInput,
  AdminUpsertPricingRuleInput,
} from './repository';
import { isSupabaseReady, requireSupabaseClient, supabase } from './supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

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

function mapVehicleRow(row: any): Vehicle {
  return {
    id: row.id,
    driverId: row.driver_id,
    plateNumber: row.plate_number,
    brand: row.brand,
    model: row.model,
    year: Number(row.year),
    color: row.color,
    category: row.category,
    seatsCount: Number(row.seats_count ?? 4),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDriverRow(
  row: any,
  profileMap: Map<string, any>,
  vehicleMapById: Map<string, Vehicle>,
  vehicleMapByDriver: Map<string, Vehicle>,
): DriverProfile {
  const profileRow = profileMap.get(row.id) ?? null;
  const vehicle =
    (row.active_vehicle_id ? vehicleMapById.get(row.active_vehicle_id) : undefined) ??
    vehicleMapByDriver.get(row.id) ??
    null;

  return {
    id: row.id,
    licenseNumber: row.license_number,
    nationalId: row.national_id ?? null,
    isVerified: Boolean(row.is_verified),
    status: row.status,
    ratingAvg: Number(row.rating_avg ?? 5),
    totalTrips: Number(row.total_trips ?? 0),
    currentLocation:
      row.current_lat !== null &&
      row.current_lat !== undefined &&
      row.current_lng !== null &&
      row.current_lng !== undefined
        ? { lat: Number(row.current_lat), lng: Number(row.current_lng) }
        : null,
    lastLocationUpdatedAt: row.last_location_updated_at ?? null,
    activeVehicleId: row.active_vehicle_id ?? null,
    vehicle,
    walletBalanceYer: toIntegerYER(Number(row.wallet_balance_yer ?? 0)),
    profile: profileRow
      ? {
          fullName: profileRow.full_name,
          phone: profileRow.phone,
          email: profileRow.email ?? null,
          avatarUrl: profileRow.avatar_url ?? null,
          city: profileRow.city ?? 'صنعاء',
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPassengerRow(row: any, profileMap: Map<string, any>): PassengerProfile {
  const profileRow = profileMap.get(row.id) ?? null;
  return {
    id: row.id,
    walletBalanceYer: toIntegerYER(Number(row.wallet_balance_yer ?? 0)),
    ratingAvg: Number(row.rating_avg ?? 5),
    totalTrips: Number(row.total_trips ?? 0),
    profile: profileRow
      ? {
          fullName: profileRow.full_name,
          phone: profileRow.phone,
          email: profileRow.email ?? null,
          avatarUrl: profileRow.avatar_url ?? null,
          city: profileRow.city ?? 'صنعاء',
        }
      : null,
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
    baseFareYer: toIntegerYER(Number(row.base_fare_yer ?? 0)),
    perKmYer: toIntegerYER(Number(row.per_km_yer ?? 0)),
    perMinuteYer: toIntegerYER(Number(row.per_minute_yer ?? 0)),
    minimumFareYer: toIntegerYER(Number(row.minimum_fare_yer ?? 0)),
    commissionRate: Number(row.commission_rate ?? 0.12),
    roundingStepYer: toIntegerYER(Number(row.rounding_step_yer ?? 100)),
    isActive: Boolean(row.is_active),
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
      point: { lat: Number(row.pickup_lat), lng: Number(row.pickup_lng) },
    },
    dropoff: {
      address: row.dropoff_address,
      landmark: row.dropoff_landmark ?? undefined,
      point: { lat: Number(row.dropoff_lat), lng: Number(row.dropoff_lng) },
    },
    pickupDistanceKm:
      row.pickup_distance_km === null || row.pickup_distance_km === undefined
        ? null
        : Number(row.pickup_distance_km),
    pickupEtaMin:
      row.pickup_eta_min === null || row.pickup_eta_min === undefined
        ? null
        : Number(row.pickup_eta_min),
    tripDistanceKm: Number(row.trip_distance_km ?? 0),
    estimatedDurationMin: Number(row.estimated_duration_min ?? 0),
    actualDurationMin:
      row.actual_duration_min === null || row.actual_duration_min === undefined
        ? null
        : Number(row.actual_duration_min),
    estimatedFareYer: toIntegerYER(Number(row.estimated_fare_yer ?? 0)),
    finalFareYer:
      row.final_fare_yer === null || row.final_fare_yer === undefined
        ? null
        : toIntegerYER(Number(row.final_fare_yer)),
    commissionYer:
      row.commission_yer === null || row.commission_yer === undefined
        ? null
        : toIntegerYER(Number(row.commission_yer)),
    driverEarningYer:
      row.driver_earning_yer === null || row.driver_earning_yer === undefined
        ? null
        : toIntegerYER(Number(row.driver_earning_yer)),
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
    amountYer: toIntegerYER(Number(row.amount_yer ?? 0)),
    balanceAfterYer: toIntegerYER(Number(row.balance_after_yer ?? 0)),
    description: row.description,
    referenceCode: row.reference_code ?? null,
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

function throwReadableError(error: any, fallback: string): never {
  throw new Error(error?.message || fallback);
}

/**
 * التحقق من أن المستخدم المسجل حالياً يملك صلاحية role = 'admin' في public.profiles.
 */
export async function checkIsAdminUser(userId: string): Promise<boolean> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    return false;
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();
    if (error || !data) return false;
    return data.role === 'admin';
  } catch {
    return false;
  }
}

async function fetchDriverById(driverId: string): Promise<DriverProfile> {
  const client = requireSupabaseClient();
  const [driverRes, profileRes, vehiclesRes] = await Promise.all([
    client.from('driver_profiles').select('*').eq('id', driverId).single(),
    client
      .from('profiles')
      .select('id, full_name, phone, email, avatar_url, city')
      .eq('id', driverId)
      .maybeSingle(),
    client.from('vehicles').select('*').eq('driver_id', driverId),
  ]);

  if (driverRes.error) {
    throwReadableError(driverRes.error, 'تعذّر قراءة بيانات السائق المحدّثة.');
  }

  const profileMap = new Map<string, any>();
  if (profileRes.data) profileMap.set(profileRes.data.id, profileRes.data);

  const vehicleMapById = new Map<string, Vehicle>();
  const vehicleMapByDriver = new Map<string, Vehicle>();
  for (const row of vehiclesRes.data ?? []) {
    const mapped = mapVehicleRow(row);
    vehicleMapById.set(mapped.id, mapped);
    if (!vehicleMapByDriver.has(mapped.driverId) || mapped.isActive) {
      vehicleMapByDriver.set(mapped.driverId, mapped);
    }
  }

  return mapDriverRow(driverRes.data, profileMap, vehicleMapById, vehicleMapByDriver);
}

/**
 * مستودع الإدارة الحقيقي (Supabase) — محمي بصلاحية is_admin() ودوال RPC v2.
 */
export const adminSupabaseRepository: AdminRepository = {
  async getOverviewStats(): Promise<AdminOverviewStats> {
    const client = requireSupabaseClient();
    const [driversRes, tripsRes, ticketsRes] = await Promise.all([
      client.from('driver_profiles').select('id, status, is_verified'),
      client
        .from('trips')
        .select('id, status, final_fare_yer, commission_yer, completed_at, requested_at'),
      client.from('support_tickets').select('id, status'),
    ]);

    if (driversRes.error) throwReadableError(driversRes.error, 'تعذّر تحميل إحصائيات السائقين.');
    if (tripsRes.error) throwReadableError(tripsRes.error, 'تعذّر تحميل إحصائيات الرحلات.');
    if (ticketsRes.error) throwReadableError(ticketsRes.error, 'تعذّر تحميل إحصائيات التذاكر.');

    const drivers = driversRes.data ?? [];
    const trips = tripsRes.data ?? [];
    const tickets = ticketsRes.data ?? [];

    const completedTrips = trips.filter((t: any) => t.status === 'COMPLETED');

    return {
      totalDrivers: drivers.length,
      onlineDrivers: drivers.filter((d: any) => d.status === 'ONLINE_IDLE').length,
      unverifiedDrivers: drivers.filter((d: any) => !d.is_verified).length,
      activeTrips: trips.filter((t: any) => ACTIVE_TRIP_STATUSES.has(t.status)).length,
      pendingAndActiveTrips: trips.filter((t: any) =>
        PENDING_OR_ACTIVE_STATUSES.has(t.status),
      ).length,
      totalTrips: trips.length,
      completedTripsToday: completedTrips.filter((t: any) =>
        isSameLocalDay(t.completed_at ?? t.requested_at),
      ).length,
      completedFaresYer: completedTrips.reduce(
        (sum: number, t: any) => sum + toIntegerYER(Number(t.final_fare_yer ?? 0)),
        0,
      ),
      openTickets: tickets.filter((tk: any) => OPEN_TICKET_STATUSES.has(tk.status)).length,
      totalCommissionYer: completedTrips.reduce(
        (sum: number, t: any) => sum + toIntegerYER(Number(t.commission_yer ?? 0)),
        0,
      ),
    };
  },

  async listDrivers(): Promise<DriverProfile[]> {
    const client = requireSupabaseClient();
    const [driversRes, profilesRes, vehiclesRes] = await Promise.all([
      client.from('driver_profiles').select('*').order('created_at', { ascending: false }),
      client
        .from('profiles')
        .select('id, full_name, phone, email, avatar_url, city'),
      client.from('vehicles').select('*'),
    ]);

    if (driversRes.error) throwReadableError(driversRes.error, 'تعذّر جلب قائمة السائقين.');
    if (profilesRes.error) throwReadableError(profilesRes.error, 'تعذّر جلب بيانات المستخدمين.');
    if (vehiclesRes.error) throwReadableError(vehiclesRes.error, 'تعذّر جلب بيانات المركبات.');

    const profileMap = new Map<string, any>();
    for (const p of profilesRes.data ?? []) {
      profileMap.set(p.id, p);
    }

    const vehicleMapById = new Map<string, Vehicle>();
    const vehicleMapByDriver = new Map<string, Vehicle>();
    for (const vRow of vehiclesRes.data ?? []) {
      const mapped = mapVehicleRow(vRow);
      vehicleMapById.set(mapped.id, mapped);
      if (!vehicleMapByDriver.has(mapped.driverId) || mapped.isActive) {
        vehicleMapByDriver.set(mapped.driverId, mapped);
      }
    }

    return (driversRes.data ?? []).map((row: any) =>
      mapDriverRow(row, profileMap, vehicleMapById, vehicleMapByDriver),
    );
  },

  async listPassengers(): Promise<PassengerProfile[]> {
    const client = requireSupabaseClient();
    const [passengersRes, profilesRes] = await Promise.all([
      client.from('passenger_profiles').select('*').order('created_at', { ascending: false }),
      client
        .from('profiles')
        .select('id, role, full_name, phone, email, avatar_url, city, created_at, updated_at'),
    ]);

    if (passengersRes.error) {
      throwReadableError(passengersRes.error, 'تعذّر جلب قائمة الركاب.');
    }
    if (profilesRes.error) {
      throwReadableError(profilesRes.error, 'تعذّر جلب حسابات الركاب.');
    }

    const profileMap = new Map<string, any>();
    const resultMap = new Map<string, PassengerProfile>();

    for (const p of profilesRes.data ?? []) {
      profileMap.set(p.id, p);
    }

    for (const row of passengersRes.data ?? []) {
      const mapped = mapPassengerRow(row, profileMap);
      resultMap.set(mapped.id, mapped);
    }

    // إظهار حسابات الركاب التي لم يُنشأ لها صف في passenger_profiles بعد (برصيد 0)
    for (const p of profilesRes.data ?? []) {
      if (p.role === 'passenger' && !resultMap.has(p.id)) {
        resultMap.set(p.id, {
          id: p.id,
          walletBalanceYer: 0,
          ratingAvg: 5,
          totalTrips: 0,
          profile: {
            fullName: p.full_name,
            phone: p.phone,
            email: p.email ?? null,
            avatarUrl: p.avatar_url ?? null,
            city: p.city ?? 'صنعاء',
          },
          createdAt: p.created_at,
          updatedAt: p.updated_at,
        });
      }
    }

    return Array.from(resultMap.values());
  },

  async createDriverAccount(input: AdminCreateDriverInput): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const normalizedPhone = assertValidYemenPhone(input.phone);

    const { data, error } = await client.functions.invoke('admin-create-driver', {
      body: {
        fullName: input.fullName.trim(),
        phone: normalizedPhone,
        city: input.city.trim() || 'صنعاء',
        email: input.email.trim().toLowerCase(),
        password: input.password,
        licenseNumber: input.licenseNumber.trim(),
        nationalId: input.nationalId?.trim() || null,
        isVerified: Boolean(input.isVerified),
        vehicle: {
          plateNumber: input.vehicle.plateNumber.trim(),
          brand: input.vehicle.brand.trim(),
          model: input.vehicle.model.trim(),
          year: Math.round(input.vehicle.year),
          color: input.vehicle.color.trim(),
          category: input.vehicle.category,
          seatsCount: Math.round(input.vehicle.seatsCount),
        },
      },
    });

    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (
        msg.includes('failed to fetch') ||
        msg.includes('404') ||
        msg.includes('not found') ||
        msg.includes('functionsfetcherror') ||
        msg.includes('relay error')
      ) {
        throw new Error(
          'الدالة السحابية admin-create-driver غير منشورة بعد على Supabase. يمكنك نشرها بالأمر: supabase functions deploy admin-create-driver، أو استخدام خيار «ترقية حساب موجود» الآن.',
        );
      }
      throw new Error(
        (data && typeof data.error === 'string' && data.error) ||
          error.message ||
          'تعذّر إنشاء حساب السائق عبر الدالة السحابية.',
      );
    }

    if (!data || typeof data.driverId !== 'string') {
      throw new Error(
        (data && typeof data.error === 'string' && data.error) ||
          'لم تُعد الدالة السحابية معرف السائق الجديد.',
      );
    }

    return fetchDriverById(data.driverId);
  },

  async onboardExistingUserAsDriver(
    input: AdminOnboardExistingDriverInput,
  ): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const normPhone = input.phone ? normalizeYemenPhone(input.phone) : null;
    if (input.phone && input.phone.trim() && !normPhone) {
      throw new Error(
        'رقم الهاتف اليمني غير صالح. يجب أن يبدأ بـ 77/78/73/71/70 ومن 9 أرقام.',
      );
    }

    const { data, error } = await client.rpc('admin_onboard_existing_user_as_driver', {
      p_user_id: null,
      p_email: input.email?.trim().toLowerCase() || null,
      p_phone: normPhone,
      p_full_name: input.fullName?.trim() || null,
      p_city: input.city?.trim() || null,
      p_license_number: input.licenseNumber.trim(),
      p_national_id: input.nationalId?.trim() || null,
      p_is_verified: Boolean(input.isVerified),
      p_plate_number: input.vehicle.plateNumber.trim(),
      p_brand: input.vehicle.brand.trim(),
      p_model: input.vehicle.model.trim(),
      p_year: Math.round(input.vehicle.year),
      p_color: input.vehicle.color.trim(),
      p_category: input.vehicle.category,
      p_seats_count: Math.round(input.vehicle.seatsCount),
    });

    if (error || !data?.driver_id) {
      throwReadableError(error, 'تعذّر ترقية الحساب إلى سائق.');
    }

    return fetchDriverById(data.driver_id);
  },

  async upsertDriverVehicle(input: AdminUpsertDriverVehicleInput): Promise<Vehicle> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('admin_upsert_driver_vehicle', {
      p_driver_id: input.driverId,
      p_vehicle_id: input.vehicleId ?? null,
      p_plate_number: input.plateNumber.trim(),
      p_brand: input.brand.trim(),
      p_model: input.model.trim(),
      p_year: Math.round(input.year),
      p_color: input.color.trim(),
      p_category: input.category,
      p_seats_count: Math.round(input.seatsCount),
      p_set_active: input.setActive ?? true,
    });

    if (error || !data) {
      throwReadableError(error, 'تعذّر حفظ بيانات المركبة.');
    }

    return mapVehicleRow(data);
  },

  async setDriverVerification(driverId: string, isVerified: boolean): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const { error } = await client.rpc('admin_set_driver_verification', {
      p_driver_id: driverId,
      p_is_verified: isVerified,
    });
    if (error) {
      throwReadableError(error, 'تعذّر تحديث حالة توثيق السائق.');
    }
    return fetchDriverById(driverId);
  },

  async setDriverStatus(driverId: string, status: DriverStatus): Promise<DriverProfile> {
    const client = requireSupabaseClient();
    const { error } = await client.rpc('admin_set_driver_status', {
      p_driver_id: driverId,
      p_status: status,
    });
    if (error) {
      throwReadableError(error, 'تعذّر تحديث حالة السائق التشغيلية.');
    }
    return fetchDriverById(driverId);
  },

  async listPricingRules(): Promise<PricingRule[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client
      .from('pricing_rules')
      .select('*')
      .order('city', { ascending: true })
      .order('vehicle_category', { ascending: true });

    if (error) {
      throwReadableError(error, 'تعذّر جلب قواعد التسعيرة.');
    }
    return (data ?? []).map(mapPricingRuleRow);
  },

  async upsertPricingRule(input: AdminUpsertPricingRuleInput): Promise<PricingRule> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('admin_upsert_pricing_rule', {
      p_id: input.id ?? null,
      p_city: input.city.trim(),
      p_vehicle_category: input.vehicleCategory,
      p_base_fare_yer: toIntegerYER(input.baseFareYer),
      p_per_km_yer: toIntegerYER(input.perKmYer),
      p_per_minute_yer: toIntegerYER(input.perMinuteYer),
      p_minimum_fare_yer: toIntegerYER(input.minimumFareYer),
      p_commission_rate: Number(input.commissionRate),
      p_rounding_step_yer: toIntegerYER(input.roundingStepYer),
      p_is_active: Boolean(input.isActive),
    });

    if (error || !data) {
      throwReadableError(error, 'تعذّر حفظ قاعدة التسعيرة.');
    }
    return mapPricingRuleRow(data);
  },

  async listTrips(): Promise<Trip[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client
      .from('trips')
      .select('*')
      .order('requested_at', { ascending: false })
      .limit(200);

    if (error) {
      throwReadableError(error, 'تعذّر جلب سجل الرحلات.');
    }
    return (data ?? []).map(mapTripRow);
  },

  async cancelTrip(tripId: string, reason?: string): Promise<Trip> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('admin_cancel_trip', {
      p_trip_id: tripId,
      p_reason: reason?.trim() || null,
    });
    if (error || !data) {
      throwReadableError(error, 'تعذّر إلغاء الرحلة.');
    }
    return mapTripRow(data);
  },

  async adjustWallet(input: AdminAdjustWalletInput): Promise<WalletTransaction> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('admin_adjust_wallet', {
      p_profile_id: input.profileId,
      p_target: input.target,
      p_type: input.type,
      p_amount_yer: toIntegerYER(input.amountYer),
      p_description: input.description.trim(),
    });
    if (error || !data) {
      throwReadableError(error, 'تعذّر تنفيذ تعديل المحفظة.');
    }
    return mapWalletTxRow(data);
  },

  async listWalletTransactions(): Promise<WalletTransaction[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client
      .from('wallet_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      throwReadableError(error, 'تعذّر جلب دفتر حركات المحفظة.');
    }
    return (data ?? []).map(mapWalletTxRow);
  },

  async listSupportTickets(): Promise<SupportTicket[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      throwReadableError(error, 'تعذّر جلب تذاكر الدعم الفني.');
    }
    return (data ?? []).map(mapSupportTicketRow);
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
    const client = requireSupabaseClient();
    const payload: Record<string, unknown> = {
      status,
      resolved_at: status === 'resolved' || status === 'closed' ? new Date().toISOString() : null,
    };
    if (resolutionNote !== undefined) {
      payload.resolution_note = resolutionNote.trim() || null;
    }

    const { data, error } = await client
      .from('support_tickets')
      .update(payload)
      .eq('id', ticketId)
      .select('*')
      .single();

    if (error || !data) {
      throwReadableError(error, 'تعذّر تحديث حالة تذكرة الدعم.');
    }
    return mapSupportTicketRow(data);
  },
};
