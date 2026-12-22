/**
 * طبقة إدارة الحالة (Zustand) — متجر السائق وأنواع التنقل.
 */

export type AppTabId = 'home' | 'map' | 'support' | 'more';
export type MoreSectionId = 'menu' | 'trips' | 'wallet' | 'settings';

export {
  REQUEST_TIMEOUT_SEC,
  useDriverStore,
  type DriverStoreState,
  type InitializeOptions,
} from './useDriverStore';

export {
  usePassengerStore,
  type PassengerStoreState,
  type PassengerTabId,
} from './usePassengerStore';

export {
  useAdminStore,
  type AdminSectionId,
  type AdminStoreState,
  type WalletShortcutTarget,
} from './useAdminStore';
