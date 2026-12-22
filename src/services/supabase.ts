import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, SUPABASE_CONFIG } from './config';

/**
 * عميل Supabase الآمن:
 * لا يُلقي أي استثناء ولا يعطّل التطبيق في حال عدم ضبط متغيرات البيئة حالياً.
 */
export const isSupabaseReady: boolean = isSupabaseConfigured();

export const supabase: SupabaseClient | null = isSupabaseReady
  ? createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'خدمة Supabase غير مهيّأة حالياً. تأكد من ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY أو استخدام VITE_DATA_MODE=mock.',
    );
  }
  return supabase;
}
