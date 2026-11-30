import type { AppointmentType, PatientInput } from '@/types';
import { validateIC } from './patients';
import { timeToMinutes } from './time';

export const MAX_GROUP_PATIENTS = 4;

export type Errors<T extends string = string> = Partial<Record<T, string>>;

type Tx = (en: string, ms: string) => string;
const defaultTx: Tx = (en) => en;

export function validatePatient(p: Partial<PatientInput>, t: Tx = defaultTx): Errors {
  const e: Errors = {};
  if (!p.full_name || p.full_name.trim().length < 2) e.full_name = t('Full name is required.', 'Nama penuh diperlukan.');
  const ic = validateIC(p.ic_number ?? '');
  if (!ic.ok) {
    e.ic_number =
      ic.reason === 'required'
        ? t('IC number is required.', 'No. KP diperlukan.')
        : ic.reason === 'mykad'
          ? t('MyKad must be 12 digits with a valid date (YYMMDD-PB-####).', 'MyKad mesti 12 digit dengan tarikh sah (YYMMDD-PB-####).')
          : t('Use 6–20 letters or digits (passport / other ID).', 'Gunakan 6–20 huruf atau digit (pasport / ID lain).');
  }
  if (!p.phone || !/^[0-9+() -]{7,20}$/.test(p.phone.trim()) || p.phone.replace(/\D/g, '').length < 7)
    e.phone = t('Enter a valid phone number.', 'Masukkan nombor telefon yang sah.');
  if (!p.diagnosis || p.diagnosis.trim().length < 2) e.diagnosis = t('Diagnosis is required.', 'Diagnosis diperlukan.');
  if (!p.discipline_id) e.discipline_id = t('Select a discipline.', 'Pilih disiplin.');
  if (p.hospital_rn && !/^[0-9A-Za-z/-]{3,30}$/.test(p.hospital_rn.trim()))
    e.hospital_rn = t('Use 3–30 letters, digits, "/" or "-".', 'Gunakan 3–30 huruf, digit, "/" atau "-".');
  if (p.date_of_birth) {
    const today = new Date().toISOString().slice(0, 10);
    if (p.date_of_birth > today || p.date_of_birth < '1900-01-01')
      e.date_of_birth = t('Date of birth is not valid.', 'Tarikh lahir tidak sah.');
  }
  return e;
}

export interface AppointmentDraft {
  appointment_date: string;
  start_time: string;
  end_time: string;
  discipline_id: string;
  appointment_type: AppointmentType;
  therapist_name: string;
  patient_ids: string[];
  staff_name: string;
}

export function validateAppointment(
  a: Partial<AppointmentDraft>,
  opts: { operatingStart?: string; operatingEnd?: string } = {},
  t: Tx = defaultTx,
): Errors {
  const e: Errors = {};
  if (!a.appointment_date || !/^\d{4}-\d{2}-\d{2}$/.test(a.appointment_date)) e.appointment_date = t('Select a date.', 'Pilih tarikh.');
  if (!a.start_time) e.start_time = t('Start time is required.', 'Masa mula diperlukan.');
  if (!a.end_time) e.end_time = t('End time is required.', 'Masa tamat diperlukan.');
  if (a.start_time && a.end_time && timeToMinutes(a.end_time) <= timeToMinutes(a.start_time))
    e.end_time = t('End time must be after start time.', 'Masa tamat mesti selepas masa mula.');
  if (a.start_time && a.end_time && opts.operatingStart && opts.operatingEnd) {
    if (timeToMinutes(a.start_time) < timeToMinutes(opts.operatingStart) || timeToMinutes(a.end_time) > timeToMinutes(opts.operatingEnd))
      e.start_time = t(
        `Outside operating hours (${opts.operatingStart}–${opts.operatingEnd}).`,
        `Di luar waktu operasi (${opts.operatingStart}–${opts.operatingEnd}).`,
      );
  }
  if (!a.discipline_id) e.discipline_id = t('Select a discipline.', 'Pilih disiplin.');
  if (!a.appointment_type) e.appointment_type = t('Select an appointment type.', 'Pilih jenis temujanji.');
  if (!a.therapist_name || a.therapist_name.trim().length < 2) e.therapist_name = t('Therapist / staff name is required.', 'Nama jurupulih / staf diperlukan.');
  if (!a.staff_name || a.staff_name.trim().length < 2) e.staff_name = t('Enter your name for the record.', 'Masukkan nama anda untuk rekod.');
  const n = a.patient_ids?.length ?? 0;
  if (n === 0) e.patient_ids = t('Add at least one patient.', 'Tambah sekurang-kurangnya seorang pesakit.');
  else if (a.appointment_type === 'individual' && n > 1) e.patient_ids = t('An individual appointment has exactly one patient.', 'Temujanji individu hanya untuk seorang pesakit.');
  else if (a.appointment_type === 'group' && n > MAX_GROUP_PATIENTS)
    e.patient_ids = t(`A group appointment can have at most ${MAX_GROUP_PATIENTS} patients.`, `Temujanji berkumpulan maksimum ${MAX_GROUP_PATIENTS} pesakit.`);
  if (a.patient_ids && new Set(a.patient_ids).size !== a.patient_ids.length)
    e.patient_ids = t('The same patient was added twice.', 'Pesakit yang sama ditambah dua kali.');
  return e;
}

export function canAddPatient(type: AppointmentType, current: number): boolean {
  return type === 'group' ? current < MAX_GROUP_PATIENTS : current < 1;
}

export function hasErrors(e: Errors): boolean {
  return Object.values(e).some(Boolean);
}
