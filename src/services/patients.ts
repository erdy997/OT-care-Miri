import { supabase, unwrap } from '@/lib/supabase';
import type { Patient, PatientInput, PatientStatus } from '@/types';
import { formatIC, normalizeIC, type DuplicateMatch } from '@/utils/patients';

export interface PatientQuery {
  search?: string;
  disciplineId?: string;
  status?: PatientStatus | 'all';
  limit?: number;
  offset?: number;
}

/** Escape characters with meaning inside a PostgREST or() filter. */
function sanitizeSearch(s: string): string {
  return s.replace(/[,()*%\\:"]/g, ' ').trim().slice(0, 80);
}

export async function listPatients(q: PatientQuery = {}): Promise<{ rows: Patient[]; count: number }> {
  let query = supabase.from('patients').select('*', { count: 'exact' }).order('full_name');
  if (q.disciplineId) query = query.eq('discipline_id', q.disciplineId);
  if (q.status && q.status !== 'all') query = query.eq('status', q.status);
  const s = q.search ? sanitizeSearch(q.search) : '';
  if (s) {
    const ic = normalizeIC(s);
    const parts = [`full_name.ilike.*${s}*`, `hospital_rn.ilike.*${s}*`, `ic_number.ilike.*${s}*`];
    if (ic.length >= 4) parts.push(`ic_normalized.ilike.*${ic}*`);
    query = query.or(parts.join(','));
  }
  const limit = q.limit ?? 50;
  const offset = q.offset ?? 0;
  query = query.range(offset, offset + limit - 1);
  const res = await query;
  if (res.error) throw res.error;
  return { rows: (res.data ?? []) as Patient[], count: res.count ?? 0 };
}

export async function getPatient(id: string): Promise<Patient> {
  return unwrap(await supabase.from('patients').select('*').eq('id', id).single());
}

/** Candidates for duplicate detection: same IC, same RN, or same name. */
export async function findDuplicateCandidates(input: { full_name: string; ic_number: string; hospital_rn?: string | null }): Promise<DuplicateMatch['patient'][]> {
  const parts: string[] = [];
  const ic = normalizeIC(input.ic_number || '');
  if (ic) parts.push(`ic_normalized.eq.${sanitizeSearch(ic)}`);
  const rn = sanitizeSearch(input.hospital_rn || '');
  if (rn) parts.push(`hospital_rn.ilike.${rn}`);
  const firstWords = sanitizeSearch(input.full_name || '').split(' ').filter(Boolean).slice(0, 2).join(' ');
  if (firstWords.length >= 3) parts.push(`full_name.ilike.*${firstWords}*`);
  if (!parts.length) return [];
  return unwrap(
    await supabase
      .from('patients')
      .select('id, full_name, ic_number, hospital_rn, phone, date_of_birth')
      .or(parts.join(','))
      .limit(20),
  );
}

function clean(input: Partial<PatientInput>): Partial<PatientInput> {
  const out: Partial<PatientInput> = { ...input };
  if (out.full_name !== undefined) out.full_name = out.full_name.trim().replace(/\s+/g, ' ');
  if (out.ic_number !== undefined) out.ic_number = formatIC(out.ic_number);
  if (out.hospital_rn !== undefined) out.hospital_rn = out.hospital_rn?.trim().toUpperCase() || null;
  if (out.phone !== undefined) out.phone = out.phone.trim();
  if (out.diagnosis !== undefined) out.diagnosis = out.diagnosis.trim();
  if (out.date_of_birth !== undefined) out.date_of_birth = out.date_of_birth || null;
  if (out.gender !== undefined) out.gender = out.gender || null;
  if (out.clinical_notes !== undefined) out.clinical_notes = out.clinical_notes?.trim() || null;
  return out;
}

export async function createPatient(input: PatientInput, staff: string): Promise<Patient> {
  return unwrap(
    await supabase
      .from('patients')
      .insert({ ...clean(input), created_by_staff: staff, updated_by_staff: staff })
      .select()
      .single(),
  );
}

export async function updatePatient(id: string, input: Partial<PatientInput>, staff: string): Promise<Patient> {
  return unwrap(
    await supabase
      .from('patients')
      .update({ ...clean(input), updated_by_staff: staff })
      .eq('id', id)
      .select()
      .single(),
  );
}

export async function countPatients(): Promise<{ total: number; active: number }> {
  const [all, active] = await Promise.all([
    supabase.from('patients').select('id', { count: 'exact', head: true }),
    supabase.from('patients').select('id', { count: 'exact', head: true }).eq('status', 'active'),
  ]);
  if (all.error) throw all.error;
  if (active.error) throw active.error;
  return { total: all.count ?? 0, active: active.count ?? 0 };
}
