import { supabase, unwrap } from '@/lib/supabase';
import type { StaffMember } from '@/types';

export async function listStaff(includeInactive = false): Promise<StaffMember[]> {
  let q = supabase.from('staff_attribution').select('id, staff_name, designation, is_active').order('staff_name');
  if (!includeInactive) q = q.eq('is_active', true);
  return unwrap(await q);
}

export async function addStaff(staff_name: string, designation: string | null): Promise<StaffMember> {
  return unwrap(
    await supabase
      .from('staff_attribution')
      .insert({ staff_name: staff_name.trim(), designation: designation?.trim() || null })
      .select('id, staff_name, designation, is_active')
      .single(),
  );
}

export async function setStaffActive(id: string, is_active: boolean): Promise<void> {
  unwrap(await supabase.from('staff_attribution').update({ is_active }).eq('id', id).select('id').single());
}
