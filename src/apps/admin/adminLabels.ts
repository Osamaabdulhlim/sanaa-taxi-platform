import type {
  DriverStatus,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
  TripCancelledBy,
  TripPaymentMethod,
  TripStatus,
  VehicleCategory,
  WalletTransactionType,
} from '../../types';

export const DRIVER_STATUS_LABELS: Record<DriverStatus, string> = {
  OFFLINE: 'غير متصل',
  ONLINE_IDLE: 'متاح للطلبات',
  BUSY: 'في رحلة نشطة',
  SUSPENDED: 'موقوف',
};

export const DRIVER_STATUS_STYLES: Record<DriverStatus, string> = {
  OFFLINE: 'bg-slate-100 text-slate-700 border-slate-200',
  ONLINE_IDLE: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  BUSY: 'bg-blue-50 text-blue-700 border-blue-200',
  SUSPENDED: 'bg-red-50 text-[#DC2626] border-red-200',
};

export const VEHICLE_CATEGORY_LABELS: Record<VehicleCategory, string> = {
  economy: 'اقتصادية',
  comfort: 'مريحة',
  family: 'عائلية',
};

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  PENDING: 'بانتظار سائق',
  EN_ROUTE_TO_PICKUP: 'السائق في الطريق',
  ARRIVED_AT_PICKUP: 'وصل لنقطة الالتقاء',
  IN_PROGRESS: 'الرحلة جارية',
  COMPLETED: 'مكتملة',
  CANCELLED: 'ملغاة',
};

export const TRIP_STATUS_STYLES: Record<TripStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  EN_ROUTE_TO_PICKUP: 'bg-blue-50 text-blue-700 border-blue-200',
  ARRIVED_AT_PICKUP: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200',
  COMPLETED: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  CANCELLED: 'bg-red-50 text-[#DC2626] border-red-200',
};

export const TRIP_PAYMENT_LABELS: Record<TripPaymentMethod, string> = {
  cash: 'نقداً',
  wallet: 'المحفظة',
};

export const TRIP_CANCELLED_BY_LABELS: Record<TripCancelledBy, string> = {
  driver: 'السائق',
  passenger: 'الراكب',
  admin: 'الإدارة',
  system: 'النظام',
};

export const WALLET_TX_TYPE_LABELS: Record<WalletTransactionType, string> = {
  TOP_UP: 'شحن رصيد',
  BONUS: 'مكافأة / حافز',
  TRIP_EARNING: 'إيراد رحلة',
  WITHDRAWAL: 'سحب رصيد',
  COMMISSION_DEDUCTION: 'خصم عمولة',
  ADJUSTMENT: 'تسوية إدارية',
};

export const WALLET_TX_TYPE_STYLES: Record<WalletTransactionType, string> = {
  TOP_UP: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  BONUS: 'bg-teal-50 text-teal-700 border-teal-200',
  TRIP_EARNING: 'bg-blue-50 text-blue-700 border-blue-200',
  WITHDRAWAL: 'bg-orange-50 text-orange-700 border-orange-200',
  COMMISSION_DEDUCTION: 'bg-red-50 text-[#DC2626] border-red-200',
  ADJUSTMENT: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد المعالجة',
  resolved: 'تم الحل',
  closed: 'مغلقة',
};

export const TICKET_STATUS_STYLES: Record<SupportTicketStatus, string> = {
  open: 'bg-amber-50 text-amber-800 border-amber-200',
  in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
  resolved: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
  closed: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const TICKET_CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  payment: 'الدفع والمحفظة',
  trip_issue: 'مشكلة في رحلة',
  account: 'الحساب والتوثيق',
  safety: 'السلامة والأمان',
  other: 'أخرى',
};

export const TICKET_PRIORITY_LABELS: Record<SupportTicketPriority, string> = {
  low: 'منخفضة',
  normal: 'عادية',
  high: 'عالية',
  urgent: 'عاجلة',
};

export const TICKET_PRIORITY_STYLES: Record<SupportTicketPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  normal: 'bg-blue-50 text-blue-700',
  high: 'bg-amber-50 text-amber-800',
  urgent: 'bg-red-50 text-[#DC2626]',
};

export function formatDateTimeAr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-YE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
