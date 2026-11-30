import type { AppointmentStatus, AppointmentType, AttendanceStatus, Discipline, PatientStatus } from '@/types';
import type { Lang } from './time';

type Pair = { en: string; ms: string };

export const ATTENDANCE_LABELS: Record<AttendanceStatus, Pair> = {
  present: { en: 'Present', ms: 'Hadir' },
  absent: { en: 'Absent', ms: 'Tidak Hadir' },
  cancelled: { en: 'Cancelled', ms: 'Dibatalkan' },
  rescheduled: { en: 'Rescheduled', ms: 'Dijadual Semula' },
  pending: { en: 'Pending', ms: 'Belum Direkod' },
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, Pair> = {
  scheduled: { en: 'Scheduled', ms: 'Dijadualkan' },
  completed: { en: 'Completed', ms: 'Selesai' },
  cancelled: { en: 'Cancelled', ms: 'Dibatalkan' },
  rescheduled: { en: 'Rescheduled', ms: 'Dijadual Semula' },
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, Pair> = {
  individual: { en: 'Individual', ms: 'Individu' },
  group: { en: 'Group', ms: 'Berkumpulan' },
};

export const PATIENT_STATUS_LABELS: Record<PatientStatus, Pair> = {
  active: { en: 'Active', ms: 'Aktif' },
  on_hold: { en: 'On hold', ms: 'Ditangguh' },
  discharged: { en: 'Discharged', ms: 'Discaj' },
  inactive: { en: 'Inactive', ms: 'Tidak Aktif' },
};

export function label(pair: Pair, lang: Lang): string {
  return pair[lang];
}

export function disciplineName(d: Pick<Discipline, 'name_en' | 'name_ms'> | undefined | null, lang: Lang): string {
  if (!d) return '';
  return lang === 'ms' ? d.name_ms : d.name_en;
}

/** "Return to Work – Vocational Rehabilitation" style full label */
export function disciplineFullName(d: Pick<Discipline, 'name_en' | 'name_ms' | 'description'> | undefined | null, lang: Lang): string {
  if (!d) return '';
  const name = disciplineName(d, lang);
  return d.description && /Rehabilitation/.test(d.description) ? `${name} – ${d.description}` : name;
}

export const ATTENDANCE_STYLES: Record<AttendanceStatus, string> = {
  present: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
  absent: 'bg-rose-100 text-rose-800 ring-rose-600/20',
  cancelled: 'bg-slate-200 text-slate-700 ring-slate-500/20',
  rescheduled: 'bg-amber-100 text-amber-800 ring-amber-600/20',
  pending: 'bg-sky-100 text-sky-800 ring-sky-600/20',
};

export const APPOINTMENT_STATUS_STYLES: Record<AppointmentStatus, string> = {
  scheduled: 'bg-navy-100 text-navy-800 ring-navy-600/20',
  completed: 'bg-teal-100 text-teal-800 ring-teal-600/20',
  cancelled: 'bg-slate-200 text-slate-700 ring-slate-500/20',
  rescheduled: 'bg-amber-100 text-amber-800 ring-amber-600/20',
};
