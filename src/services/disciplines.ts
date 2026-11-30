import { supabase, unwrap } from '@/lib/supabase';
import type { Discipline } from '@/types';

export async function listDisciplines(): Promise<Discipline[]> {
  return unwrap(await supabase.from('disciplines').select('*').order('sort_order'));
}

export async function updateDiscipline(id: string, patch: Partial<Pick<Discipline, 'name_en' | 'name_ms' | 'color' | 'description' | 'is_active'>>) {
  return unwrap(await supabase.from('disciplines').update(patch).eq('id', id).select().single());
}
