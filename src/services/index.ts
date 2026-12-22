import { adminMockRepository } from './adminMockRepository';
import { adminSupabaseRepository, checkIsAdminUser } from './adminSupabaseRepository';
import { DATA_MODE, getDataMode, getDataSourceConfig, isSupabaseConfigured } from './config';
import {
  calculateBearingDeg,
  calculateDistanceKm,
  estimateSpeedKmh,
  getCurrentBrowserLocation,
  interpolateRoutePoints,
  SANAA_CENTER,
  watchBrowserLocation,
} from './location';
import { mockRepository, resetMockData } from './mockRepository';
import {
  passengerMockRepository,
  updateMockDriverLocation,
} from './passengerMockRepository';
import { passengerSupabaseRepository } from './passengerSupabaseRepository';
import type { DataRepository } from './repository';
import { clearRouteCache, fetchRoute } from './routing';
import {
  getAvailablePendingTrips,
  subscribeToDriverRealtime,
  supabaseRepository,
  type DriverRealtimeCallbacks,
} from './supabaseRepository';

/**
 * المستودع الفعّال حسب متغير البيئة VITE_DATA_MODE ('mock' افتراضياً أو 'supabase').
 */
export const repository: DataRepository =
  DATA_MODE === 'supabase' ? supabaseRepository : mockRepository;

export {
  getCurrentSessionUser,
  getProfileRole,
  signInDriverWithPassword,
  signOutDriver,
  signUpPassenger,
  subscribeToAuthState,
  type AuthSessionUser,
  type SignUpPassengerInput,
  type SignUpPassengerResult,
} from './auth';

export {
  adminMockRepository,
  adminSupabaseRepository,
  calculateBearingDeg,
  calculateDistanceKm,
  checkIsAdminUser,
  clearRouteCache,
  DATA_MODE,
  estimateSpeedKmh,
  fetchRoute,
  getAvailablePendingTrips,
  getCurrentBrowserLocation,
  getDataMode,
  getDataSourceConfig,
  interpolateRoutePoints,
  isSupabaseConfigured,
  mockRepository,
  passengerMockRepository,
  passengerSupabaseRepository,
  resetMockData,
  SANAA_CENTER,
  subscribeToDriverRealtime,
  supabaseRepository,
  updateMockDriverLocation,
  watchBrowserLocation,
};
export { isSupabaseReady, requireSupabaseClient, supabase } from './supabase';
export type { DataMode, DataSourceConfig } from './config';
export type {
  BrowserLocationOptions,
  LocationReadResult,
  LocationSource,
} from './location';
export {
  clearPassengerBoardedInMock,
  commitSharedMockState,
  confirmPassengerBoardedInMock,
  DEMO_DRIVER_ID,
  DEMO_PASSENGER_ID,
  getSharedMockState,
  isPassengerBoardedInMock,
  reloadSharedMockStateFromStorage,
  resetSharedMockState,
  saveSharedMockStateSilent,
  SHARED_MOCK_STORAGE_KEY,
  subscribeSharedMockState,
  type SharedMockDatabase,
  type TripRejectionRecord,
} from './sharedMockState';
export type {
  AdminAdjustWalletInput,
  AdminCreateDriverInput,
  AdminOnboardExistingDriverInput,
  AdminOverviewStats,
  AdminRepository,
  AdminUpsertDriverVehicleInput,
  AdminUpsertPricingRuleInput,
  AdminVehicleFormInput,
  CreateSupportTicketInput,
  CreateTripRequestInput,
  DataRepository,
  DriverTripTransitionStatus,
  PassengerRepository,
  UpdateTripStatusOptions,
} from './repository';
export type { RouteResult, RouteSource } from './routing';
export type { DriverRealtimeCallbacks };
