import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO_URL, demoFetch } from '@/demo/backend';

/** Demo build: runs entirely in the browser with fictional data (no Supabase). */
export const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

/** True when real Supabase settings were provided at build time (or demo mode). */
export const isSupabaseConfigured =
  isDemoMode || (/^https:\/\/.+/.test(url) && anonKey.length > 20 && !url.includes('YOUR-PROJECT-REF') && !anonKey.includes('YOUR-'));

// Storage that falls back to memory when localStorage is blocked.
const memory = new Map<string, string>();
const safeStorage = {
  getItem: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return memory.get(k) ?? null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      memory.set(k, v);
    }
  },
  removeItem: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      memory.delete(k);
    }
  },
};

// When not configured we still create a client with a dummy URL so imports
// work; the app shows a configuration screen instead of calling it.
export const supabase: SupabaseClient = createClient(
  isDemoMode ? DEMO_URL : isSupabaseConfigured ? url : 'https://not-configured.invalid',
  isDemoMode ? 'demo-anon-key' : isSupabaseConfigured ? anonKey : 'not-configured',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: !isDemoMode,
      storageKey: isDemoMode ? 'ot-care-demo-auth' : 'ot-care-auth',
      storage: safeStorage,
    },
    ...(isDemoMode ? { global: { fetch: demoFetch } } : {}),
  },
);

/** Throws the Supabase error if present, otherwise returns data. */
export function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}
