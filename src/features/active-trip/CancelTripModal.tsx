import { useState } from 'react';
import { Loader2, X } from 'lucide-react';

const CANCEL_REASONS = [
  'العميل لا يرد',
  'تعذّر الوصول للموقع',
  'ظروف طارئة',
  'سبب آخر',
] as const;

export interface CancelTripModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<boolean>;
}

export function CancelTripModal({
  isOpen,
  isSubmitting,
  onClose,
  onConfirm,
}: CancelTripModalProps) {
  const [selectedReason, setSelectedReason] = useState<string>(CANCEL_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isOther = selectedReason === 'سبب آخر';

  const handleConfirm = async () => {
    if (isSubmitting) return;

    const finalReason = isOther ? customReason.trim() : selectedReason;
    if (!finalReason) {
      setValidationError('يرجى كتابة سبب الإلغاء قبل التأكيد.');
      return;
    }

    setValidationError(null);
    const ok = await onConfirm(finalReason);
    if (ok) {
      setCustomReason('');
      setSelectedReason(CANCEL_REASONS[0]);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-slate-900/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-trip-title"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="w-full rounded-t-3xl bg-white px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h2 id="cancel-trip-title" className="text-base font-extrabold text-navy-dark">
            إلغاء الرحلة
          </h2>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="إغلاق نافذة الإلغاء"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <p className="mt-3 text-xs font-medium text-slate-500">
          اختر سبب إلغاء الرحلة:
        </p>

        <div className="mt-2.5 space-y-2">
          {CANCEL_REASONS.map((reason) => {
            const isSelected = selectedReason === reason;
            return (
              <button
                key={reason}
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setSelectedReason(reason);
                  setValidationError(null);
                }}
                className={`flex min-h-[46px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-bold transition-colors ${
                  isSelected
                    ? 'border-danger-red bg-red-50 text-danger-red'
                    : 'border-slate-200 bg-white text-navy-dark hover:bg-slate-50'
                }`}
              >
                <span>{reason}</span>
                <span
                  aria-hidden="true"
                  className={`h-4 w-4 rounded-full border-2 ${
                    isSelected
                      ? 'border-danger-red bg-danger-red'
                      : 'border-slate-300 bg-white'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {isOther && (
          <div className="mt-3">
            <label htmlFor="cancel-custom-reason" className="sr-only">
              اكتب سبب الإلغاء
            </label>
            <input
              id="cancel-custom-reason"
              type="text"
              value={customReason}
              disabled={isSubmitting}
              onChange={(e) => {
                setCustomReason(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="اكتب سبب الإلغاء باختصار..."
              className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-navy-dark placeholder:text-slate-400 focus:border-navy-dark focus:outline-none"
            />
          </div>
        )}

        {validationError && (
          <p role="alert" className="mt-2 text-xs font-medium text-danger-red">
            {validationError}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleConfirm()}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-danger-red px-4 py-2.5 text-sm font-extrabold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>جارٍ الإلغاء...</span>
              </>
            ) : (
              'تأكيد الإلغاء'
            )}
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-navy-dark hover:bg-slate-50"
          >
            تراجع
          </button>
        </div>
      </div>
    </div>
  );
}
