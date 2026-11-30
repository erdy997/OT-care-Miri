import { timeToMinutes } from './time';

export interface SlotLike {
  id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  therapist_name: string;
  status: string;
  appointment_code?: string;
  title?: string | null;
  patient_ids: string[];
}

export interface OverlapWarning {
  appointment: SlotLike;
  kinds: Array<'therapist' | 'patient' | 'time'>;
  patientIds: string[];
}

/** Two half-open ranges [aStart, aEnd) and [bStart, bEnd) overlap. */
export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(bStart) < timeToMinutes(aEnd);
}

/**
 * Finds existing active appointments that clash with a proposed slot.
 * - 'therapist': same therapist booked at the same time
 * - 'patient':   one of the selected patients already booked
 * - 'time':      any other appointment in the same slot (informational)
 * Cancelled/rescheduled appointments are ignored. Back-to-back slots
 * (one ends 10:00, next starts 10:00) do not overlap.
 */
export function detectOverlaps(
  proposed: Omit<SlotLike, 'id' | 'status'> & { id?: string },
  existing: SlotLike[],
): OverlapWarning[] {
  const therapist = proposed.therapist_name.trim().toLowerCase();
  const out: OverlapWarning[] = [];
  for (const a of existing) {
    if (a.id === proposed.id) continue;
    if (a.status === 'cancelled' || a.status === 'rescheduled') continue;
    if (a.appointment_date !== proposed.appointment_date) continue;
    if (!timesOverlap(proposed.start_time, proposed.end_time, a.start_time, a.end_time)) continue;
    const kinds: OverlapWarning['kinds'] = [];
    if (therapist && a.therapist_name.trim().toLowerCase() === therapist) kinds.push('therapist');
    const shared = a.patient_ids.filter((p) => proposed.patient_ids.includes(p));
    if (shared.length) kinds.push('patient');
    if (!kinds.length) kinds.push('time');
    out.push({ appointment: a, kinds, patientIds: shared });
  }
  return out;
}

/** True when any warning is a hard clash (therapist or patient double-booked). */
export function hasSeriousOverlap(warnings: OverlapWarning[]): boolean {
  return warnings.some((w) => w.kinds.includes('therapist') || w.kinds.includes('patient'));
}
