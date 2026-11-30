import { supabase, unwrap } from '@/lib/supabase';
import type { AppSettings } from '@/types';

export const DEFAULT_SETTINGS: AppSettings = {
  operating_hours: { start: '08:00', end: '17:00' },
  working_days: [1, 2, 3, 4, 5],
  slot_minutes: 30,
  default_duration: { individual: 45, group: 60 },
  unit_name: 'OCCUPATIONAL THERAPY UNIT',
  hospital_name: 'HOSPITAL MIRI',
};

export async function loadSettings(): Promise<AppSettings> {
  const rows = unwrap(await supabase.from('settings').select('key, value')) as { key: string; value: unknown }[];
  const out: AppSettings = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    if (r.key in out) (out as unknown as Record<string, unknown>)[r.key] = r.value;
  }
  return out;
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K], staff: string): Promise<void> {
  unwrap(await supabase.from('settings').upsert({ key, value, updated_by_staff: staff }, { onConflict: 'key' }).select('key').single());
}
