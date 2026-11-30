import type { Appointment, AttendanceDetail, Discipline } from '@/types';
import { attendanceRate, countAttendance, emptyCounts, type AttendanceCounts } from './attendance';

export interface DisciplineStat {
  discipline: Discipline;
  appointments: number;
  individual: number;
  group: number;
  attendance: AttendanceCounts;
  rate: number | null;
  patientsSeen: number;
}

/** Per-discipline totals from actual database rows. */
export function disciplineStats(
  disciplines: Discipline[],
  appointments: Pick<Appointment, 'id' | 'discipline_id' | 'appointment_type' | 'status'>[],
  attendance: Pick<AttendanceDetail, 'discipline_id' | 'attendance_status' | 'patient_id'>[],
): DisciplineStat[] {
  return disciplines.map((d) => {
    const appts = appointments.filter((a) => a.discipline_id === d.id);
    const att = attendance.filter((a) => a.discipline_id === d.id);
    const counts = countAttendance(att.map((a) => a.attendance_status));
    const seen = new Set(att.filter((a) => a.attendance_status === 'present').map((a) => a.patient_id));
    return {
      discipline: d,
      appointments: appts.length,
      individual: appts.filter((a) => a.appointment_type === 'individual').length,
      group: appts.filter((a) => a.appointment_type === 'group').length,
      attendance: counts,
      rate: attendanceRate(counts),
      patientsSeen: seen.size,
    };
  });
}

export interface MonthTrend {
  month: string; // YYYY-MM
  appointments: number;
  individual: number;
  group: number;
  present: number;
  absent: number;
  rate: number | null;
}

export function monthlyTrend(
  months: string[],
  appointments: Pick<Appointment, 'appointment_date' | 'appointment_type'>[],
  attendance: Pick<AttendanceDetail, 'appointment_date' | 'attendance_status'>[],
): MonthTrend[] {
  return months.map((m) => {
    const appts = appointments.filter((a) => a.appointment_date.startsWith(m));
    const counts = countAttendance(attendance.filter((a) => a.appointment_date.startsWith(m)).map((a) => a.attendance_status));
    return {
      month: m,
      appointments: appts.length,
      individual: appts.filter((a) => a.appointment_type === 'individual').length,
      group: appts.filter((a) => a.appointment_type === 'group').length,
      present: counts.present,
      absent: counts.absent,
      rate: attendanceRate(counts),
    };
  });
}

export function overallCounts(attendance: Pick<AttendanceDetail, 'attendance_status'>[]): AttendanceCounts {
  return attendance.length ? countAttendance(attendance.map((a) => a.attendance_status)) : emptyCounts();
}

/** Last n months ending with the month of `iso`, as YYYY-MM. */
export function lastMonths(iso: string, n: number): string[] {
  const [y, m] = iso.split('-').map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
