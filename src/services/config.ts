/**
 * إعدادات مصدر البيانات في التطبيق.
 * - VITE_DATA_MODE: 'mock' (افتراضياً) أو 'supabase'
 * - VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY: تُستخدم فقط في وضع supabase
 */

export type DataMode = 'mock' | 'supabase';

export interface DataSourceConfig {
  mode: DataMode;
  supabaseUrl: string;
  supabaseAnonKey: string;
  isSupabaseConfigured: boolean;
}

const rawMode = String(import.meta.env.VITE_DATA_MODE ?? '').trim().toLowerCase();
const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const DATA_MODE: DataMode = rawMode === 'supabase' ? 'supabase' : 'mock';

export const SUPABASE_CONFIG = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_CONFIG.url &&
      SUPABASE_CONFIG.anonKey &&
      /^https?:\/\//i.test(SUPABASE_CONFIG.url),
  );
}

export function getDataMode(): DataMode {
  return DATA_MODE;
}

export function getDataSourceConfig(): DataSourceConfig {
  return {
    mode: DATA_MODE,
    supabaseUrl: SUPABASE_CONFIG.url,
    supabaseAnonKey: SUPABASE_CONFIG.anonKey,
    isSupabaseConfigured: isSupabaseConfigured(),
  };
}
