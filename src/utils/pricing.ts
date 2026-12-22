import type { PricingRule, TripSettlement } from '../types';
import { roundFareYER, toIntegerYER } from './currency';

/**
 * أدوات التسعير والتسوية المالية النقية (Pure Functions).
 * تعتمد حصرياً على كائن PricingRule وأدوات العملة في currency.ts دون تثبيت أي أسعار داخل الواجهة.
 * جميع القيم الناتجة بالريال اليمني أعداد صحيحة (Integer) بدون كسور عشرية.
 */

function assertNonNegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} يجب أن يكون رقماً صالحاً غير سالب.`);
  }
}

function assertValidPricingRule(rule: PricingRule): void {
  assertNonNegativeFinite(rule.baseFareYer, 'أجرة فتح العداد');
  assertNonNegativeFinite(rule.perKmYer, 'سعر الكيلومتر');
  assertNonNegativeFinite(rule.perMinuteYer, 'سعر الدقيقة');
  assertNonNegativeFinite(rule.minimumFareYer, 'الحد الأدنى للأجرة');

  if (!Number.isFinite(rule.commissionRate) || rule.commissionRate < 0 || rule.commissionRate > 1) {
    throw new Error('نسبة العمولة (commissionRate) يجب أن تكون بين 0 و 1.');
  }

  if (!Number.isInteger(rule.roundingStepYer) || rule.roundingStepYer <= 0) {
    throw new Error('خطوة التقريب (roundingStepYer) يجب أن تكون عدداً صحيحاً موجباً.');
  }
}

/**
 * تقدير أجرة الرحلة بالريال اليمني كعدد صحيح (Integer) اعتماداً على المسافة والزمن وقاعدة التسعيرة.
 *
 * المعادلة:
 * rawFare = baseFareYer + (distanceKm * perKmYer) + (durationMin * perMinuteYer)
 * flooredFare = max(rawFare, minimumFareYer)
 * result = roundFareYER(flooredFare, roundingStepYer)
 */
export function estimateFareYER(
  distanceKm: number,
  durationMin: number,
  rule: PricingRule,
): number {
  assertNonNegativeFinite(distanceKm, 'المسافة بالكيلومتر');
  assertNonNegativeFinite(durationMin, 'المدة بالدقائق');
  assertValidPricingRule(rule);

  const rawFare =
    rule.baseFareYer +
    distanceKm * rule.perKmYer +
    durationMin * rule.perMinuteYer;

  const flooredFare = Math.max(rawFare, rule.minimumFareYer);

  return roundFareYER(flooredFare, rule.roundingStepYer);
}

/**
 * حساب التسوية المالية لنهاية الرحلة بالريال اليمني كأعداد صحيحة (Integer).
 * يضمن أن: commissionYer + driverEarningYer === finalFareYer دائماً.
 */
export function calculateTripSettlement(
  finalFareYer: number,
  rule: PricingRule,
): TripSettlement {
  assertNonNegativeFinite(finalFareYer, 'الأجرة النهائية');
  assertValidPricingRule(rule);

  const integerFinalFare = toIntegerYER(finalFareYer);
  const commissionYer = toIntegerYER(integerFinalFare * rule.commissionRate);
  const driverEarningYer = toIntegerYER(integerFinalFare - commissionYer);

  return {
    finalFareYer: integerFinalFare,
    commissionYer,
    driverEarningYer,
  };
}
