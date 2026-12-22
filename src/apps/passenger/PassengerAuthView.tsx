import { useState } from 'react';
import {
  AlertCircle,
  CarFront,
  CheckCircle2,
  Loader2,
  LogIn,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { getDataMode } from '../../services';
import { usePassengerStore } from '../../store';
import { normalizeYemenPhone } from '../../utils/phone';

export default function PassengerAuthView() {
  const isMockMode = getDataMode() === 'mock';
  const signInPassenger = usePassengerStore((s) => s.signInPassenger);
  const registerPassenger = usePassengerStore((s) => s.registerPassenger);
  const quickMockPassengerLogin = usePassengerStore((s) => s.quickMockPassengerLogin);
  const isSigningIn = usePassengerStore((s) => s.isSigningIn);
  const authError = usePassengerStore((s) => s.authError);
  const authPendingMessage = usePassengerStore((s) => s.authPendingMessage);
  const clearAuthMessages = usePassengerStore((s) => s.clearAuthMessages);

  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [localError, setLocalError] = useState<string | null>(null);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('صنعاء');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const normalizedPreview = phone.trim() ? normalizeYemenPhone(phone) : null;
  const activeError = localError || authError;

  const switchTab = (next: 'login' | 'signup') => {
    setTab(next);
    setLocalError(null);
    clearAuthMessages();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthMessages();
    await signInPassenger(loginEmail, loginPassword);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthMessages();

    if (fullName.trim().length < 2) {
      setLocalError('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
      return;
    }

    const norm = normalizeYemenPhone(phone);
    if (!norm) {
      setLocalError(
        'رقم الهاتف اليمني غير صالح. أدخل 9 أرقام تبدأ بـ 77 أو 78 أو 73 أو 71 أو 70.',
      );
      return;
    }

    if (signupPassword.length < 8) {
      setLocalError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }

    if (signupPassword !== confirmPassword) {
      setLocalError('كلمتا المرور غير متطابقتين.');
      return;
    }

    await registerPassenger({
      fullName: fullName.trim(),
      phone: norm,
      city: city.trim() || 'صنعاء',
      email: signupEmail.trim(),
      password: signupPassword,
    });
  };

  return (
    <div dir="rtl" className="min-h-dvh bg-[#1E293B] px-4 py-8">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center text-white">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FACC15] text-[#1E293B] shadow-lg">
            <CarFront className="h-7 w-7" />
          </div>
          <h1 className="mt-3 text-xl font-black">تاكسي صنعاء — تطبيق الراكب</h1>
          <p className="mt-1 text-xs text-slate-300">
            سجّل دخولك أو أنشئ حسابك لطلب رحلتك بسهولة وأمان داخل صنعاء.
          </p>
          {isMockMode ? (
            <span className="mt-2 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-0.5 text-[11px] font-bold text-[#FACC15]">
              وضع التجربة
            </span>
          ) : null}
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl bg-white p-5 shadow-2xl">
          {/* Tabs */}
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
                tab === 'login'
                  ? 'bg-[#1E293B] text-[#FACC15] shadow-sm'
                  : 'text-slate-600 hover:text-[#1E293B]'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => switchTab('signup')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
                tab === 'signup'
                  ? 'bg-[#1E293B] text-[#FACC15] shadow-sm'
                  : 'text-slate-600 hover:text-[#1E293B]'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              إنشاء حساب جديد
            </button>
          </div>

          {activeError ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{activeError}</span>
            </div>
          ) : null}

          {authPendingMessage ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-[#16A34A]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authPendingMessage}</span>
            </div>
          ) : null}

          {tab === 'login' ? (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">البريد الإلكتروني</span>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">كلمة المرور</span>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <button
                type="submit"
                disabled={isSigningIn}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E293B] py-3 text-sm font-black text-[#FACC15] transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSigningIn ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isSigningIn ? 'جاري تسجيل الدخول...' : 'دخول'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSignup(e)} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">الاسم الكامل</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: أحمد العولقي"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">
                  رقم الهاتف اليمني (77 / 78 / 73 / 71 / 70)
                </span>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="771234567"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
                {phone.trim() ? (
                  <p
                    className={`text-[11px] font-bold ${
                      normalizedPreview ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {normalizedPreview ? (
                      <>
                        الصيغة الموحّدة:{' '}
                        <span dir="ltr" className="tabular-nums">
                          {normalizedPreview}
                        </span>
                      </>
                    ) : (
                      'يرجى إدخال رقم جوال يمني مكوّن من 9 أرقام.'
                    )}
                  </p>
                ) : null}
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">المدينة</span>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="صنعاء"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">البريد الإلكتروني</span>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="passenger@example.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">كلمة المرور</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="8 أحرف فأكثر"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">تأكيد كلمة المرور</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد الإدخال"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-[#1E293B] outline-none focus:border-[#1E293B]"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={isSigningIn}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E293B] py-3 text-sm font-black text-[#FACC15] transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSigningIn ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isSigningIn ? 'جاري إنشاء الحساب...' : 'إنشاء حساب راكب'}
              </button>
            </form>
          )}

          {/* Quick Demo Login in Mock Mode ONLY */}
          {isMockMode ? (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => void quickMockPassengerLogin()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100"
              >
                <Sparkles className="h-4 w-4 text-amber-600" />
                دخول تجريبي سريع (وضع التجربة فقط)
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
