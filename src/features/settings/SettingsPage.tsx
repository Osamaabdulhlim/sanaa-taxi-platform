import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Database,
  Download,
  Hash,
  Info,
  LogOut,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { clearRouteCache, getDataMode } from '../../services';
import { useDriverStore } from '../../store';
import type { VehicleCategory } from '../../types';
import { useFormatYER } from '../../utils';

export interface SettingsPageProps {
  onBack?: () => void;
}

const APP_VERSION = '1.0.0';

const VEHICLE_CATEGORY_LABELS: Record<VehicleCategory, string> = {
  economy: 'اقتصادية (Economy)',
  comfort: 'مريحة (Comfort)',
  family: 'عائلية (Family)',
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function SettingsPage({ onBack }: SettingsPageProps) {
  const pricingRule = useDriverStore((s) => s.pricingRule);
  const useEasternArabicDigits = useDriverStore((s) => s.useEasternArabicDigits);
  const soundAlertsEnabled = useDriverStore((s) => s.soundAlertsEnabled);
  const setUseEasternArabicDigits = useDriverStore(
    (s) => s.setUseEasternArabicDigits,
  );
  const setSoundAlertsEnabled = useDriverStore((s) => s.setSoundAlertsEnabled);
  const resetDemoData = useDriverStore((s) => s.resetDemoData);
  const signOut = useDriverStore((s) => s.signOut);
  const formatAmount = useFormatYER();

  const isMockMode = getDataMode() === 'mock';

  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // حالة التثبيت كتطبيق (PWA)
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallEvent(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setInstallEvent(null);
    }
  };

  const handleClearCache = () => {
    clearRouteCache();
    setNotice('تم مسح ذاكرة المسارات المؤقتة بنجاح.');
  };

  const handleResetDemo = async () => {
    if (!isMockMode || isResetting) return;
    setIsResetting(true);
    await resetDemoData();
    setIsResetting(false);
    setConfirmReset(false);
    setNotice('تمت إعادة ضبط البيانات التجريبية إلى الحالة الافتراضية.');
  };

  return (
    <div className="space-y-4">
      {/* الترويسة */}
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع إلى المزيد"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-dark hover:bg-slate-50 active:scale-95"
          >
            <ArrowRight size={18} />
          </button>
        )}
        <div>
          <h2 className="text-lg font-extrabold text-navy-dark">الإعدادات</h2>
          <p className="text-xs text-slate-500">
            تفضيلات العرض والتنبيهات وبيانات تسعيرة المدينة
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-xs font-semibold text-action-green"
        >
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* تثبيت التطبيق كتطبيق جوال (PWA) */}
      {!isInstalled && (installEvent || isIOS) && (
        <section className="rounded-2xl bg-navy-dark p-4 text-white space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold text-taxi-yellow">
                تثبيت تطبيق تاكسي صنعاء
              </p>
              <p className="mt-0.5 text-[11px] text-slate-300">
                أضف التطبيق إلى الشاشة الرئيسية للوصول السريع.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (installEvent) {
                  void handleInstallApp();
                } else {
                  setShowIOSGuide(true);
                }
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-taxi-yellow px-3.5 py-2 text-xs font-extrabold text-navy-dark active:scale-95"
            >
              <Download size={15} />
              <span>تثبيت</span>
            </button>
          </div>
        </section>
      )}

      {/* مصدر البيانات وأدوات الصيانة */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-navy-dark">
            <Database size={17} className="text-navy-dark" />
            <span>مصدر البيانات</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isMockMode
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-green-50 text-action-green border border-green-200'
            }`}
          >
            {isMockMode ? 'تجريبي (Mock)' : 'متصل (Supabase)'}
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleClearCache}
            className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-slate-200 bg-soft-surface/60 px-3.5 py-2.5 text-xs font-bold text-navy-dark hover:bg-soft-surface active:scale-[0.99]"
          >
            <span className="inline-flex items-center gap-2">
              <Trash2 size={15} className="text-slate-600" />
              مسح ذاكرة المسارات المؤقتة
            </span>
          </button>

          {isMockMode && !confirmReset && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-red-200 bg-white px-3.5 py-2.5 text-xs font-bold text-danger-red hover:bg-red-50 active:scale-[0.99]"
            >
              <span className="inline-flex items-center gap-2">
                <RotateCcw size={15} />
                إعادة ضبط البيانات التجريبية
              </span>
            </button>
          )}

          {isMockMode && confirmReset && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2.5">
              <p className="text-xs font-semibold leading-relaxed text-danger-red">
                سيتم مسح جميع الرحلات والتذاكر التجريبية الحالية وإرجاع الرصيد للحالة الابتدائية. هل تريد المتابعة؟
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => void handleResetDemo()}
                  className="min-h-[40px] rounded-lg bg-danger-red px-3 text-xs font-bold text-white disabled:opacity-60"
                >
                  {isResetting ? 'جارٍ الإعادة...' : 'تأكيد إعادة الضبط'}
                </button>
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-navy-dark"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-navy-dark hover:bg-slate-50 active:scale-[0.99]"
          >
            <span className="inline-flex items-center gap-2">
              <LogOut size={15} className="text-slate-600" />
              {isMockMode ? 'تجربة شاشة تسجيل الدخول' : 'تسجيل الخروج'}
            </span>
          </button>
        </div>
      </section>

      {/* تفضيلات العرض والتنبيهات */}
      <section className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-soft-surface text-navy-dark">
              <Hash size={17} />
            </div>
            <div>
              <p className="text-xs font-extrabold text-navy-dark">
                صيغة الأرقام المالية
              </p>
              <p className="text-[11px] text-slate-500">
                {useEasternArabicDigits
                  ? 'أرقام عربية مشرقية (١٢٣)'
                  : 'أرقام قياسية (123)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            dir="ltr"
            aria-checked={useEasternArabicDigits}
            aria-label="تبديل صيغة الأرقام"
            onClick={() => setUseEasternArabicDigits(!useEasternArabicDigits)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              useEasternArabicDigits ? 'bg-navy-dark' : 'bg-slate-300'
            }`}
          >
            <span
              className={`h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                useEasternArabicDigits ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-soft-surface text-navy-dark">
              <Bell size={17} />
            </div>
            <div>
              <p className="text-xs font-extrabold text-navy-dark">
                تفضيلات عرض التنبيهات
              </p>
              <p className="text-[11px] text-slate-500">
                {soundAlertsEnabled
                  ? 'نغمة التنبيه مفعّلة عند وصول طلب جديد'
                  : 'عرض التنبيهات بصمت'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            dir="ltr"
            aria-checked={soundAlertsEnabled}
            aria-label="تبديل تنبيهات الطلبات"
            onClick={() => setSoundAlertsEnabled(!soundAlertsEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              soundAlertsEnabled ? 'bg-action-green' : 'bg-slate-300'
            }`}
          >
            <span
              className={`h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                soundAlertsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* سياسة تسعيرة المدينة النشطة (للقراءة فقط) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-navy-dark">
            سياسة تسعيرة المدينة النشطة
          </h3>
          <span className="text-[10px] font-medium text-slate-400">
            للقراءة فقط
          </span>
        </div>

        {!pricingRule ? (
          <p className="text-xs text-slate-500">
            لا توجد قاعدة تسعيرة محمّلة حالياً.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">المدينة / الفئة</span>
              <span className="font-bold text-navy-dark">
                {pricingRule.city} ·{' '}
                {VEHICLE_CATEGORY_LABELS[pricingRule.vehicleCategory]}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">أجرة فتح العداد</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatAmount(pricingRule.baseFareYer)}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">تكلفة الكيلومتر</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatAmount(pricingRule.perKmYer)}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">تكلفة الدقيقة</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatAmount(pricingRule.perMinuteYer)}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">الحد الأدنى للأجرة</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatAmount(pricingRule.minimumFareYer)}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">عمولة المنصة</span>
              <span className="font-extrabold text-navy-dark tabular-nums">
                {Math.round(pricingRule.commissionRate * 100)}%
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-600">خطوة تقريب الأجرة</span>
              <span className="font-extrabold text-navy-dark">
                <span dir="ltr" className="tabular-nums">
                  {formatAmount(pricingRule.roundingStepYer)}
                </span>
              </span>
            </div>
          </div>
        )}
      </section>

      {/* إصدار التطبيق */}
      <footer className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5 font-semibold text-navy-dark">
          <Info size={14} className="text-slate-400" />
          تاكسي صنعاء - واجهة السائق
        </span>
        <span dir="ltr" className="font-bold tabular-nums">
          v{APP_VERSION}
        </span>
      </footer>

      {/* دليل التثبيت لأجهزة iOS */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-md items-center justify-center bg-slate-900/60 p-5"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full rounded-2xl bg-white p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-navy-dark">
              تثبيت التطبيق على iPhone / iPad
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.
              <br />
              2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="min-h-[44px] w-full rounded-xl bg-navy-dark text-xs font-bold text-white"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
