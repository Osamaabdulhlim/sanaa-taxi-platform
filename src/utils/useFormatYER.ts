import { useCallback } from 'react';
import { useDriverStore } from '../store';
import { formatYER, type FormatYEROptions } from './currency';

/**
 * Hook موحّد لتنسيق مبالغ الريال اليمني (YER) وفق تفضيل السائق لصيغة الأرقام (123 / ١٢٣).
 */
export function useFormatYER() {
  const useEasternArabicDigits = useDriverStore(
    (s) => s.useEasternArabicDigits,
  );

  return useCallback(
    (amount: number, options: Omit<FormatYEROptions, 'useEasternArabicDigits'> = {}) =>
      formatYER(amount, {
        ...options,
        useEasternArabicDigits,
      }),
    [useEasternArabicDigits],
  );
}
