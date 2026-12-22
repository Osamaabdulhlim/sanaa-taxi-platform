import type {
  AssignedDriverCard,
  GeoPoint,
  NearbyDriverCard,
  PassengerProfile,
  PricingRule,
  Trip,
  WalletTransaction,
} from '../types';
import type { CreateTripRequestInput, PassengerRepository } from './repository';
import { requireSupabaseClient } from './supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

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

async function requireAuthUserId(): Promise<string> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('يجب تسجيل الدخول بحساب الراكب أولاً.');
  }
  return data.user.id;
}

class SupabasePassengerRepository implements PassengerRepository {
  async getPassengerProfile(): Promise<PassengerProfile> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data: baseProfile, error: profileError } = await client
      .from('profiles')
      .select('id, full_name, phone, email, avatar_url, city, created_at, updated_at')
      .eq('id', userId)
      .single();

    if (profileError || !baseProfile) {
      throw new Error(profileError?.message || 'تعذّر جلب بيانات حساب الراكب.');
    }

    const { data: passRow, error: passError } = await client
      .from('passenger_profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (passError) {
      throw new Error(passError.message || 'تعذّر جلب محفظة الراكب.');
    }

    return {
      id: userId,
      walletBalanceYer: passRow?.wallet_balance_yer ?? 0,
      ratingAvg: passRow ? Number(passRow.rating_avg) : 5.0,
      totalTrips: passRow?.total_trips ?? 0,
      profile: {
        fullName: baseProfile.full_name,
        phone: baseProfile.phone,
        email: baseProfile.email ?? null,
        avatarUrl: baseProfile.avatar_url ?? null,
        city: baseProfile.city,
      },
      createdAt: passRow?.created_at ?? baseProfile.created_at,
      updatedAt: passRow?.updated_at ?? baseProfile.updated_at,
    };
  }

  async getActivePricingRules(city = 'صنعاء'): Promise<PricingRule[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client
      .from('pricing_rules')
      .select('*')
      .eq('is_active', true)
      .eq('city', city)
      .order('minimum_fare_yer', { ascending: true });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب قواعد التسعيرة.');
    }

    if (data && data.length > 0) {
      return data.map(mapPricingRuleRow);
    }

    const { data: fallbackData, error: fallbackError } = await client
      .from('pricing_rules')
      .select('*')
      .eq('is_active', true)
      .order('minimum_fare_yer', { ascending: true });

    if (fallbackError) {
      throw new Error(fallbackError.message || 'تعذّر جلب قواعد التسعيرة.');
    }

    return (fallbackData ?? []).map(mapPricingRuleRow);
  }

  async getNearbyDrivers(
    point: GeoPoint,
    radiusKm = 5,
  ): Promise<NearbyDriverCard[]> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('get_nearby_drivers', {
      p_lat: point.lat,
      p_lng: point.lng,
      p_radius_km: radiusKm,
    });

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data.map((row: any) => ({
      id: row.id,
      fullName: row.full_name,
      avatarUrl: row.avatar_url ?? null,
      ratingAvg: Number(row.rating_avg),
      totalTrips: Number(row.total_trips),
      currentLocation: { lat: Number(row.current_lat), lng: Number(row.current_lng) },
      distanceKm: Number(row.distance_km),
      vehicle: {
        brand: row.vehicle_brand,
        model: row.vehicle_model,
        year: Number(row.vehicle_year),
        color: row.vehicle_color,
        category: row.vehicle_category,
      },
    }));
  }

  async createTripRequest(input: CreateTripRequestInput): Promise<Trip> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('create_trip_request', {
      p_pickup_address: input.pickupAddress,
      p_pickup_lat: input.pickupLat,
      p_pickup_lng: input.pickupLng,
      p_dropoff_address: input.dropoffAddress,
      p_dropoff_lat: input.dropoffLat,
      p_dropoff_lng: input.dropoffLng,
      p_trip_distance_km: input.tripDistanceKm,
      p_estimated_duration_min: Math.round(input.estimatedDurationMin),
      p_requested_vehicle_category: input.requestedVehicleCategory,
      p_payment_method: input.paymentMethod,
      p_pickup_landmark: input.pickupLandmark ?? null,
      p_dropoff_landmark: input.dropoffLandmark ?? null,
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر إنشاء طلب الرحلة.');
    }

    return mapTripRow(data);
  }

  async getActiveTrip(): Promise<Trip | null> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('trips')
      .select('*')
      .eq('passenger_id', userId)
      .in('status', ['PENDING', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS'])
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'تعذّر التحقق من الرحلة النشطة.');
    }

    return data ? mapTripRow(data) : null;
  }

  async getTrips(): Promise<Trip[]> {
    const client = requireSupabaseClient();
    const userId = await requireAuthUserId();

    const { data, error } = await client
      .from('trips')
      .select('*')
      .eq('passenger_id', userId)
      .order('requested_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'تعذّر جلب سجل الرحلات.');
    }

    return (data ?? []).map(mapTripRow);
  }

  async getAssignedDriverCard(tripId: string): Promise<AssignedDriverCard | null> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('get_assigned_driver_card', {
      p_trip_id: tripId,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }

    const row = data[0];
    return {
      tripId: row.trip_id,
      driverId: row.driver_id,
      fullName: row.full_name,
      avatarUrl: row.avatar_url ?? null,
      driverPhone: row.driver_phone ?? null,
      ratingAvg: Number(row.rating_avg),
      totalTrips: Number(row.total_trips),
      currentLocation:
        row.current_lat !== null && row.current_lng !== null
          ? { lat: Number(row.current_lat), lng: Number(row.current_lng) }
          : null,
      lastLocationUpdatedAt: row.last_location_updated_at ?? null,
      vehicle: row.vehicle_brand
        ? {
            plateNumber: row.vehicle_plate_number,
            brand: row.vehicle_brand,
            model: row.vehicle_model,
            year: Number(row.vehicle_year),
            color: row.vehicle_color,
            category: row.vehicle_category,
          }
        : null,
    };
  }

  async cancelTripByPassenger(tripId: string, reason?: string): Promise<Trip> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('cancel_trip_by_passenger', {
      p_trip_id: tripId,
      p_reason: reason?.trim() || null,
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر إلغاء الرحلة.');
    }

    return mapTripRow(data);
  }

  async submitTripRating(tripId: string, rating: number): Promise<Trip> {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('submit_trip_rating', {
      p_trip_id: tripId,
      p_rating: Math.round(rating),
    });

    if (error || !data) {
      throw new Error(error?.message || 'تعذّر إرسال التقييم.');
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
}

export const passengerSupabaseRepository: PassengerRepository =
  new SupabasePassengerRepository();
