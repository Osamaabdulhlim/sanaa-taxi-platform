/**
 * مساعد توحيد والتحقق من أرقام الجوال اليمنية (Pure Helper — بدون أي استيراد من store أو services).
 * يقبل البادئات اليمنية الشائعة: 77 / 78 / 73 / 71 / 70 (9 أرقام محلية)
 * مع قبول الصيغ المزوّدة بـ 0 أو 967 أو 00967 أو +967 والمسافات أو الشرطات.
 * يُوحِّد الناتج دائماً إلى الصيغة الدولية القياسية: +9677XXXXXXXX
 */

const YEMEN_MOBILE_LOCAL_REGEX = /^7[01378]\d{7}$/;

/**
 * يحوّل الأرقام العربية المشرقية (٠-٩) إلى أرقام لاتينية (0-9) قبل التنظيف.
 */
function toLatinDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * يوحّد رقم الجوال اليمني إلى صيغة +9677XXXXXXXX أو يرجع null إذا كان غير صالح.
 */
export function normalizeYemenPhone(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const cleaned = toLatinDigits(input).trim().replace(/[^\d+]/g, '');
  if (!cleaned) return null;

  let digits = cleaned.replace(/^\+/, '');
  if (digits.startsWith('00967')) {
    digits = digits.slice(5);
  } else if (digits.startsWith('967')) {
    digits = digits.slice(3);
  }

  if (digits.startsWith('0') && digits.length === 10) {
    digits = digits.slice(1);
  }

  if (!YEMEN_MOBILE_LOCAL_REGEX.test(digits)) {
    return null;
  }

  return `+967${digits}`;
}

export function isValidYemenPhone(input: string): boolean {
  return normalizeYemenPhone(input) !== null;
}

export function assertValidYemenPhone(input: string): string {
  const normalized = normalizeYemenPhone(input);
  if (!normalized) {
    throw new Error(
      'رقم الهاتف اليمني غير صالح. يجب أن يبدأ بـ 77 أو 78 أو 73 أو 71 أو 70 ويتكون من 9 أرقام.',
    );
  }
  return normalized;
}
