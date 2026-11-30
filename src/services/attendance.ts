import { supabase, unwrap } from '@/lib/supabase';
import type { AppointmentType, AttendanceDetail, AttendanceStatus } from '@/types';

export async function setAttendance(attendanceId: string, status: AttendanceStatus, staff: string, remarks?: string | null): Promise<void> {
  const patch: Record<string, unknown> = { status, marked_by_staff: staff };
  if (remarks !== undefined) patch.remarks = remarks?.trim() || null;
  unwrap(await supabase.from('attendance').update(patch).eq('id', attendanceId).select('id').single());
}

export async function setAttendanceForAppointment(appointmentId: string, status: 'present' | 'absent', staff: string): Promise<void> {
  unwrap(
    await supabase
      .from('attendance')
      .update({ status, marked_by_staff: staff })
      .eq('appointment_id', appointmentId)
      .eq('status', 'pending')
      .select('id'),
  );
}

export interface AttendanceQuery {
  from?: string;
  to?: string;
  disciplineId?: string;
  status?: AttendanceStatus;
  type?: AppointmentType;
  therapist?: string;
  patientId?: string;
}

export async function listAttendanceDetail(q: AttendanceQuery = {}): Promise<AttendanceDetail[]> {
  const pageSize = 1000;
  const out: AttendanceDetail[] = [];
  for (let page = 0; page < 20; page++) {
    let query = supabase.from('v_attendance_detail').select('*');
    if (q.from) query = query.gte('appointment_date', q.from);
    if (q.to) query = query.lte('appointment_date', q.to);
    if (q.disciplineId) query = query.eq('discipline_id', q.disciplineId);
    if (q.status) query = query.eq('attendance_status', q.status);
    if (q.type) query = query.eq('appointment_type', q.type);
    if (q.patientId) query = query.eq('patient_id', q.patientId);
    if (q.therapist) query = query.ilike('therapist_name', `%${q.therapist.replace(/[%_]/g, '')}%`);
    query = query
      .order('appointment_date')
      .order('start_time')
      .order('patient_name')
      .range(page * pageSize, page * pageSize + pageSize - 1);
    const rows = unwrap(await query) as AttendanceDetail[];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}
