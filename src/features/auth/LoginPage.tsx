import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CarFront,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { getDataMode, isSupabaseConfigured } from '../../services';
import { useDriverStore } from '../../store';

export interface LoginPageProps {
  /** يُستدعى عند الدخول المباشر في وضع التجربة أو بعد نجاح تسجيل الدخول */
  onAuthenticated?: () => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const isAuthBusy = useDriverStore((s) => s.isAuthBusy);
  const authError = useDriverStore((s) => s.authError);
  const signIn = useDriverStore((s) => s.signIn);
  const clearAuthError = useDriverStore((s) => s.clearAuthError);
  const setShowDemoLogin = useDriverStore((s) => s.setShowDemoLogin);

  const isMockMode = getDataMode() === 'mock';
  const hasSupabaseConfig = isSupabaseConfigured();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleEnterDemo = () => {
    clearAuthError();
    setShowDemoLogin(false);
    onAuthenticated?.();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isAuthBusy) return;

    setLocalError(null);
    clearAuthError();

    if (isMockMode) {
      handleEnterDemo();
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }

    const ok = await signIn(trimmedEmail, password);
    if (ok) {
      onAuthenticated?.();
    }
  };

  const displayError = localError ?? authError;

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-between bg-navy-dark text-white px-6 pt-12 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      {/* الشعار والهوية */}
      <div className="space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-taxi-yellow text-navy-dark shadow-lg">
            <CarFront size={42} strokeWidth={2.2} />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
            تاكسي صنعاء
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-300">
            تطبيق الكابتن · إدارة الرحلات والأرباح
          </p>

          {isMockMode && (
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-taxi-yellow/40 bg-taxi-yellow/15 px-3 py-1 text-xs font-bold text-taxi-yellow">
              وضع التجربة (Demo)
            </span>
          )}
        </div>

        {/* بطاقة تسجيل الدخول */}
        <section
          aria-labelledby="login-heading"
          className="rounded-3xl bg-white p-6 text-navy-dark shadow-2xl space-y-4"
        >
          <div>
            <h2
              id="login-heading"
              className="text-lg font-extrabold text-navy-dark"
            >
              تسجيل دخول السائق
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {isMockMode
                ? 'يمكنك الدخول مباشرة لتجربة كافة المزايا ببيانات صنعاء التجريبية.'
                : 'سجّل دخولك بحساب السائق المعتمد للوصول إلى الطلبات والمحفظة.'}
            </p>
          </div>

          {!isMockMode && !hasSupabaseConfig && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span className="leading-relaxed">
                متغيرات Supabase غير مضبوطة بعد. تأكد من إعداد{' '}
                <span dir="ltr" className="font-bold">
                  VITE_SUPABASE_URL
                </span>{' '}
                و{' '}
                <span dir="ltr" className="font-bold">
                  VITE_SUPABASE_ANON_KEY
                </span>{' '}
                في ملف البيئة.
              </span>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-danger-red"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span className="leading-relaxed">{displayError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {!isMockMode && (
              <>
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1 block text-xs font-bold text-navy-dark"
                  >
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail
                      size={16}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="login-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="driver@example.com"
                      className="w-full rounded-xl border border-slate-200 bg-soft-surface/70 py-3 pr-10 pl-3 text-left text-sm text-navy-dark placeholder:text-slate-400 focus:border-navy-dark focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1 block text-xs font-bold text-navy-dark"
                  >
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-200 bg-soft-surface/70 py-3 pr-10 pl-10 text-left text-sm text-navy-dark placeholder:text-slate-400 focus:border-navy-dark focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy-dark"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isAuthBusy || (!isMockMode && !hasSupabaseConfig)}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-taxi-yellow px-4 py-3 text-sm font-extrabold text-navy-dark shadow-sm transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAuthBusy ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>جارٍ تسجيل الدخول...</span>
                </>
              ) : isMockMode ? (
                <>
                  <span>دخول مباشر بوضع التجربة</span>
                  <ArrowLeft size={18} />
                </>
              ) : (
                <>
                  <span>تسجيل الدخول</span>
                  <ArrowLeft size={18} />
                </>
              )}
            </button>
          </form>
        </section>
      </div>

      {/* تذييل */}
      <p className="mt-8 text-center text-[11px] text-slate-400">
        جميع المبالغ تُحسب بالريال اليمني (YER) · صنعاء
      </p>
    </div>
  );
}
