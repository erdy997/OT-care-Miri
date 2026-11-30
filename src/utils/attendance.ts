import type { AttendanceStatus } from '@/types';

/**
 * ATTENDANCE RATE — calculation method
 * ------------------------------------
 *   rate = Present / (Present + Absent) × 100
 *
 * Excluded from the denominator:
 *   • Cancelled   – the session did not take place
 *   • Rescheduled – the session moved to another appointment (counted there)
 *   • Pending     – attendance not yet recorded (e.g. future sessions)
 *
 * Each patient in a group appointment is counted separately, because each
 * has their own attendance record. Returns null when the denominator is 0.
 */
export interface AttendanceCounts {
  present: number;
  absent: number;
  cancelled: number;
  rescheduled: number;
  pending: number;
  total: number;
}

export function emptyCounts(): AttendanceCounts {
  return { present: 0, absent: 0, cancelled: 0, rescheduled: 0, pending: 0, total: 0 };
}

export function countAttendance(statuses: Iterable<AttendanceStatus>): AttendanceCounts {
  const c = emptyCounts();
  for (const s of statuses) {
    c[s]++;
    c.total++;
  }
  return c;
}

export function attendanceRate(c: Pick<AttendanceCounts, 'present' | 'absent'>): number | null {
  const denom = c.present + c.absent;
  if (denom === 0) return null;
  return (c.present / denom) * 100;
}

export function formatRate(rate: number | null, digits = 1): string {
  return rate === null ? '—' : `${rate.toFixed(digits)}%`;
}

export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['present', 'absent', 'pending', 'cancelled', 'rescheduled'];
