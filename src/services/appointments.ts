import { supabase, unwrap } from '@/lib/supabase';
import type {
  Appointment,
  AppointmentFilters,
  AppointmentMember,
  AppointmentType,
  Attendance,
  Discipline,
  TherapyPlanning,
} from '@/types';
import type { SlotLike } from '@/utils/overlap';

const MEMBER_SELECT =
  'id, appointment_id, patient_id, individual_notes, patient_response, created_at, ' +
  'patient:patients(id, full_name, ic_number, hospital_rn, phone, discipline_id, status), attendance(*)';

export const APPOINTMENT_SELECT =
  `*, discipline:disciplines(*), planning:therapy_planning(*), members:appointment_patients(${MEMBER_SELECT})`;

/** PostgREST returns one-to-one embeds as an object or a 1-item array depending on FK shape. */
function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

type RawMember = Omit<AppointmentMember, 'attendance' | 'patient'> & {
  created_at?: string;
  attendance: Attendance | Attendance[] | null;
  patient: AppointmentMember['patient'] | AppointmentMember['patient'][];
};

type RawAppointment = Omit<Appointment, 'members' | 'planning' | 'discipline'> & {
  members?: RawMember[] | null;
  planning?: TherapyPlanning | TherapyPlanning[] | null;
  discipline?: Discipline | Discipline[] | null;
};

export function normalizeAppointment(raw: RawAppointment): Appointment {
  const members = (raw.members ?? [])
    .slice()
    .sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
    .map((m) => ({
      id: m.id,
      appointment_id: m.appointment_id,
      patient_id: m.patient_id,
      individual_notes: m.individual_notes,
      patient_response: m.patient_response,
      patient: one(m.patient)!,
      attendance: one(m.attendance),
    }));
  return {
    ...(raw as Appointment),
    discipline: one(raw.discipline) ?? undefined,
    planning: one(raw.planning),
    members,
  };
}

export async function listAppointments(f: AppointmentFilters = {}): Promise<Appointment[]> {
  let q = supabase.from('appointments').select(APPOINTMENT_SELECT);
  if (f.from) q = q.gte('appointment_date', f.from);
  if (f.to) q = q.lte('appointment_date', f.to);
  if (f.disciplineId) q = q.eq('discipline_id', f.disciplineId);
  if (f.type) q = q.eq('appointment_type', f.type);
  if (f.status) q = q.eq('status', f.status);
  if (f.therapist) q = q.ilike('therapist_name', `%${f.therapist.replace(/[%_]/g, '')}%`);
  q = q.order('appointment_date').order('start_time').limit(2000);
  const rows = unwrap(await q) as unknown as RawAppointment[];
  let list = rows.map(normalizeAppointment);
  if (f.attendance) list = list.filter((a) => a.members.some((m) => m.attendance?.status === f.attendance));
  if (f.search) {
    const s = f.search.trim().toLowerCase();
    list = list.filter(
      (a) =>
        a.appointment_code.toLowerCase().includes(s) ||
        (a.title ?? '').toLowerCase().includes(s) ||
        a.therapist_name.toLowerCase().includes(s) ||
        a.members.some(
          (m) =>
            m.patient?.full_name.toLowerCase().includes(s) ||
            (m.patient?.hospital_rn ?? '').toLowerCase().includes(s) ||
            m.patient?.ic_number.replace(/\D/g, '').includes(s.replace(/\D/g, '') || '§'),
        ),
    );
  }
  return list;
}

export async function getAppointment(id: string): Promise<Appointment> {
  const raw = unwrap(await supabase.from('appointments').select(APPOINTMENT_SELECT).eq('id', id).single());
  return normalizeAppointment(raw as unknown as RawAppointment);
}

/** Light-weight rows used for overlap detection on a given date. */
export async function listSlotsForDate(date: string): Promise<SlotLike[]> {
  const rows = unwrap(
    await supabase
      .from('appointments')
      .select('id, appointment_code, title, appointment_date, start_time, end_time, therapist_name, status, members:appointment_patients(patient_id)')
      .eq('appointment_date', date),
  ) as unknown as Array<Omit<SlotLike, 'patient_ids'> & { members: { patient_id: string }[] }>;
  return rows.map((r) => ({ ...r, patient_ids: (r.members ?? []).map((m) => m.patient_id) }));
}

export interface AppointmentCreateInput {
  appointment_date: string;
  start_time: string;
  end_time: string;
  discipline_id: string;
  appointment_type: AppointmentType;
  title?: string;
  therapist_name: string;
  session_notes?: string;
  patient_ids: string[];
  staff_name: string;
}

export type PlanningInput = Partial<Omit<TherapyPlanning, 'id' | 'appointment_id' | 'updated_at' | 'updated_by_staff'>>;

export async function createAppointment(input: AppointmentCreateInput, planning: PlanningInput = {}): Promise<string> {
  const { patient_ids, ...appt } = input;
  const res = await supabase.rpc('create_appointment', {
    p_appointment: appt,
    p_patient_ids: patient_ids,
    p_planning: planning,
  });
  if (res.error) throw res.error;
  return res.data as string;
}

export type AppointmentPatch = Partial<
  Pick<Appointment, 'appointment_date' | 'start_time' | 'end_time' | 'discipline_id' | 'appointment_type' | 'title' | 'therapist_name' | 'session_notes'>
>;

export async function updateAppointment(id: string, patch: AppointmentPatch, staff: string): Promise<void> {
  unwrap(await supabase.from('appointments').update({ ...patch, updated_by_staff: staff }).eq('id', id).select('id').single());
}

export async function setAppointmentStatus(
  id: string,
  status: 'scheduled' | 'completed' | 'cancelled',
  staff: string,
  reason?: string,
): Promise<void> {
  const patch: Record<string, unknown> = { status, updated_by_staff: staff };
  if (status === 'cancelled') patch.cancel_reason = reason?.trim() || null;
  unwrap(await supabase.from('appointments').update(patch).eq('id', id).select('id').single());
}

export async function rescheduleAppointment(
  id: string,
  date: string,
  start: string,
  end: string,
  staff: string,
  reason: string,
  therapist?: string,
): Promise<string> {
  const res = await supabase.rpc('reschedule_appointment', {
    p_appointment_id: id,
    p_new_date: date,
    p_new_start: start,
    p_new_end: end,
    p_staff_name: staff,
    p_reason: reason,
    p_therapist_name: therapist ?? null,
  });
  if (res.error) throw res.error;
  return res.data as string;
}

export async function deleteAppointment(id: string, staff: string, reason: string): Promise<void> {
  const res = await supabase.rpc('delete_appointment', { p_appointment_id: id, p_staff_name: staff, p_reason: reason });
  if (res.error) throw res.error;
}

export async function addPatientToAppointment(appointmentId: string, patientId: string, staff: string): Promise<void> {
  unwrap(
    await supabase
      .from('appointment_patients')
      .insert({ appointment_id: appointmentId, patient_id: patientId, updated_by_staff: staff })
      .select('id')
      .single(),
  );
}

export async function removePatientFromAppointment(memberId: string, staff: string, reason?: string): Promise<void> {
  const res = await supabase.rpc('remove_appointment_patient', {
    p_appointment_patient_id: memberId,
    p_staff_name: staff,
    p_reason: reason ?? null,
  });
  if (res.error) throw res.error;
}

export async function updateMemberNotes(
  memberId: string,
  patch: { individual_notes?: string | null; patient_response?: string | null },
  staff: string,
): Promise<void> {
  unwrap(await supabase.from('appointment_patients').update({ ...patch, updated_by_staff: staff }).eq('id', memberId).select('id').single());
}

export async function savePlanning(appointmentId: string, planning: PlanningInput, staff: string): Promise<void> {
  const clean: Record<string, unknown> = { appointment_id: appointmentId, updated_by_staff: staff };
  for (const [k, v] of Object.entries(planning)) clean[k] = typeof v === 'string' ? v.trim() || null : v ?? null;
  unwrap(await supabase.from('therapy_planning').upsert(clean, { onConflict: 'appointment_id' }).select('id').single());
}

export interface PatientAppointmentHistory {
  member_id: string;
  individual_notes: string | null;
  patient_response: string | null;
  attendance: Attendance | null;
  appointment: Appointment;
}

export async function listPatientHistory(patientId: string): Promise<PatientAppointmentHistory[]> {
  const rows = unwrap(
    await supabase
      .from('appointment_patients')
      .select('id, individual_notes, patient_response, attendance(*), appointment:appointments(*, discipline:disciplines(*), planning:therapy_planning(*))')
      .eq('patient_id', patientId),
  ) as unknown as Array<{
    id: string;
    individual_notes: string | null;
    patient_response: string | null;
    attendance: Attendance | Attendance[] | null;
    appointment: RawAppointment | RawAppointment[];
  }>;
  return rows
    .map((r) => ({
      member_id: r.id,
      individual_notes: r.individual_notes,
      patient_response: r.patient_response,
      attendance: one(r.attendance),
      appointment: normalizeAppointment({ ...one(r.appointment)!, members: [] }),
    }))
    .sort((a, b) =>
      (b.appointment.appointment_date + b.appointment.start_time).localeCompare(a.appointment.appointment_date + a.appointment.start_time),
    );
}

/** Distinct therapist names used so far (for filters). */
export async function listTherapistNames(): Promise<string[]> {
  const rows = unwrap(await supabase.from('appointments').select('therapist_name').order('therapist_name').limit(5000)) as {
    therapist_name: string;
  }[];
  return Array.from(new Set(rows.map((r) => r.therapist_name.trim()))).filter(Boolean);
}

export type AppointmentStatRow = Pick<Appointment, 'id' | 'appointment_date' | 'discipline_id' | 'appointment_type' | 'status' | 'therapist_name'>;

/** Light rows for dashboard / report counts. */
export async function listAppointmentStatRows(from: string, to: string): Promise<AppointmentStatRow[]> {
  const out: AppointmentStatRow[] = [];
  for (let page = 0; page < 20; page++) {
    const rows = unwrap(
      await supabase
        .from('appointments')
        .select('id, appointment_date, discipline_id, appointment_type, status, therapist_name')
        .gte('appointment_date', from)
        .lte('appointment_date', to)
        .order('appointment_date')
        .order('id')
        .range(page * 1000, page * 1000 + 999),
    ) as AppointmentStatRow[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Appointments that took place or are planned (cancelled and rescheduled-away rows are excluded from counts). */
export function isCountedAppointment(a: Pick<Appointment, 'status'>): boolean {
  return a.status === 'scheduled' || a.status === 'completed';
}
