import type { UserRole } from '../types';
import { assertValidYemenPhone } from '../utils/phone';
import { getDataMode } from './config';
import { isSupabaseReady, supabase } from './supabase';

export interface AuthSessionUser {
  id: string;
  email: string | null;
}

export interface SignUpPassengerInput {
  fullName: string;
  phone: string;
  city: string;
  email: string;
  password: string;
}

export interface SignUpPassengerResult {
  user: AuthSessionUser | null;
  requiresEmailConfirmation: boolean;
}

/**
 * قراءة المستخدم المسجل حالياً بأمان.
 * ترجع null في وضع mock أو إذا لم تُضبط مفاتيح Supabase.
 */
export async function getCurrentSessionUser(): Promise<AuthSessionUser | null> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    return null;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      return null;
    }
    return {
      id: data.session.user.id,
      email: data.session.user.email ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * قراءة دور المستخدم الفعلي من public.profiles (مصدر الحقيقة الوحيد للأدوار).
 */
export async function getProfileRole(userId: string): Promise<UserRole | null> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();
    if (error || !data) return null;
    if (data.role === 'driver' || data.role === 'passenger' || data.role === 'admin') {
      return data.role;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * تسجيل حساب راكب جديد عبر Supabase Auth.
 * ملاحظة أمنية: يتم تمرير الاسم والهاتف الموحّد والمدينة فقط في options.data،
 * بينما يفرض Trigger handle_new_user() دور 'passenger' داخل السيرفر.
 */
export async function signUpPassenger(
  input: SignUpPassengerInput,
): Promise<SignUpPassengerResult> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    throw new Error(
      'خدمة Supabase غير مهيّأة حالياً. تحقق من VITE_DATA_MODE و VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.',
    );
  }

  const fullName = input.fullName.trim();
  const city = input.city.trim() || 'صنعاء';
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (fullName.length < 2) {
    throw new Error('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
  }

  const normalizedPhone = assertValidYemenPhone(input.phone);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }
  if (password.length < 8) {
    throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone: normalizedPhone,
        city,
      },
    },
  });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('already registered') || msg.includes('already exists')) {
      throw new Error('البريد الإلكتروني مسجّل مسبقاً. انتقل إلى «تسجيل الدخول».');
    }
    if (msg.includes('database error') || msg.includes('duplicate') || msg.includes('phone')) {
      throw new Error(
        'تعذّر إنشاء الحساب: قد يكون رقم الهاتف مسجّلاً مسبقاً لحساب آخر أو هناك تعارض في البيانات.',
      );
    }
    throw new Error(error.message || 'تعذّر إنشاء حساب الراكب. يرجى المحاولة مرة أخرى.');
  }

  const user = data.user
    ? { id: data.user.id, email: data.user.email ?? null }
    : null;

  return {
    user,
    requiresEmailConfirmation: Boolean(data.user && !data.session),
  };
}

/**
 * تسجيل دخول السائق عبر البريد الإلكتروني وكلمة المرور (وضع Supabase).
 */
export async function signInDriverWithPassword(
  email: string,
  password: string,
): Promise<AuthSessionUser> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    throw new Error(
      'خدمة Supabase غير مهيّأة حالياً. تحقق من VITE_DATA_MODE و VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.',
    );
  }

  const normalizedEmail = email.trim();
  if (!normalizedEmail || !password) {
    throw new Error('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.user) {
    throw new Error(
      error?.message === 'Invalid login credentials'
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : error?.message || 'تعذّر تسجيل الدخول. يرجى المحاولة مرة أخرى.',
    );
  }

  return {
    id: data.user.id,
    email: data.user.email ?? null,
  };
}

/**
 * تسجيل الخروج بأمان من جلسة Supabase.
 */
export async function signOutDriver(): Promise<void> {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    return;
  }

  await supabase.auth.signOut();
}

/**
 * الاستماع لتغيّر حالة الجلسة (دخول / خروج / تجديد التوكن) مع تنظيف كامل.
 */
export function subscribeToAuthState(
  onUserChange: (user: AuthSessionUser | null) => void,
): () => void {
  if (getDataMode() !== 'supabase' || !isSupabaseReady || !supabase) {
    return () => {};
  }

  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onUserChange({
        id: session.user.id,
        email: session.user.email ?? null,
      });
    } else {
      onUserChange(null);
    }
  });

  return () => {
    data.subscription.unsubscribe();
  };
}
