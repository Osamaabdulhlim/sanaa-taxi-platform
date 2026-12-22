/**
 * أدوات التعامل مع العملة اليمنية (YER).
 * قاعدة العمل: جميع المبالغ المالية بالريال اليمني تُخزَّن وتُحسب كأرقام صحيحة (Integer) بدون كسور عشرية.
 * هذه الوحدة مشتركة وقابلة لإعادة الاستخدام في تطبيق السائق والراكب ولوحة تحكم الأدمن.
 */

export const DEFAULT_CURRENCY_CODE = 'YER' as const;
export const DEFAULT_CURRENCY_SYMBOL = 'ر.ي' as const;

export interface FormatYEROptions {
  /** إظهار رمز العملة (ر.ي) بجانب الرقم. الافتراضي: true */
  showSymbol?: boolean;
  /** استخدام الأرقام العربية المشرقية (٠-٩) بدلاً من (0-9). الافتراضي: false */
  useEasternArabicDigits?: boolean;
}

/** تحويل الصفر السالب (-0) إلى 0 وضمان إرجاع عدد صحيح آمن دائماً */
export function toIntegerYER(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error('المبلغ المالي يجب أن يكون رقماً صالحاً (finite number).');
  }
  const rounded = Math.round(amount);
  return rounded === 0 ? 0 : rounded;
}

/**
 * تقريب مبلغ الأجرة إلى أقرب مضاعف صحيح للخطوة المحددة (الافتراضي: 100 ريال يمني).
 * ترجع دائماً عدداً صحيحاً (Integer) بدون كسور عشرية.
 *
 * مثال:
 * - roundFareYER(1240) => 1200
 * - roundFareYER(1260) => 1300
 * - roundFareYER(1260.45, 50) => 1250
 */
export function roundFareYER(amount: number, step = 100): number {
  if (!Number.isFinite(amount)) {
    throw new Error('المبلغ المالي يجب أن يكون رقماً صالحاً (finite number).');
  }
  if (!Number.isFinite(step) || step <= 0 || !Number.isInteger(step)) {
    throw new Error('قيمة التقريب (step) يجب أن تكون عدداً صحيحاً موجباً.');
  }

  const rounded = Math.round(amount / step) * step;
  return rounded === 0 ? 0 : Math.trunc(rounded);
}

/**
 * تنسيق المبلغ بالريال اليمني (YER) كعدد صحيح بدون كسور عشرية مع فواصل الآلاف.
 *
 * مثال:
 * - formatYER(2500) => "2,500 ر.ي"
 * - formatYER(2500.7) => "2,501 ر.ي"
 * - formatYER(2500, { showSymbol: false }) => "2,500"
 * - formatYER(-500) => "-500 ر.ي"
 */
export function formatYER(
  amount: number,
  options: FormatYEROptions = {},
): string {
  const { showSymbol = true, useEasternArabicDigits = false } = options;

  if (!Number.isFinite(amount)) {
    return showSymbol ? `0 ${DEFAULT_CURRENCY_SYMBOL}` : '0';
  }

  const integerAmount = toIntegerYER(amount);
  const locale = useEasternArabicDigits ? 'ar-YE' : 'en-US';

  const formattedNumber = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(integerAmount);

  return showSymbol
    ? `${formattedNumber} ${DEFAULT_CURRENCY_SYMBOL}`
    : formattedNumber;
}
