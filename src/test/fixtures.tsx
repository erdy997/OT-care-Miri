import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { Appointment, AttendanceDetail, Discipline, PatientSummary } from '@/types';
import { AppDataContext } from '@/hooks/useAppData';
import { I18nProvider } from '@/i18n';
import { ToastProvider } from '@/hooks/useToast';
import { DEFAULT_SETTINGS } from '@/services/settings';

const CODES = ['PEDIATRIC', 'PSYCHIATRIC', 'ORTHOPAEDIC', 'MEDICAL', 'SURGICAL', 'RETURN_TO_WORK', 'RETURN_TO_DRIVE'] as const;
const NAMES = ['Pediatric', 'Psychiatric', 'Orthopaedic', 'Medical', 'Surgical', 'Return to Work', 'Return to Drive'];
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const ICONS = ['Baby', 'Brain', 'Bone', 'Stethoscope', 'Scissors', 'Briefcase', 'Car'];

export const disciplines: Discipline[] = CODES.map((code, i) => ({
  id: `d${i + 1}`,
  code,
  name_en: NAMES[i],
  name_ms: NAMES[i],
  description: i === 5 ? 'Vocational Rehabilitation' : i === 6 ? 'Driving Rehabilitation' : null,
  color: COLORS[i],
  icon: ICONS[i],
  sort_order: i + 1,
  is_active: true,
}));

export const patients: PatientSummary[] = Array.from({ length: 6 }, (_, i) => ({
  id: `p${i + 1}`,
  full_name: `Test Patient ${String.fromCharCode(65 + i)}`,
  ic_number: `18041200${String(i + 1).padStart(4, '0')}`.replace(/^(\d{6})(\d{2})(\d{4})$/, '$1-$2-$3'),
  hospital_rn: `RN-${i + 1}`,
  phone: '012-0000000',
  discipline_id: 'd1',
  status: 'active',
}));

export function makeAppointment(over: Partial<Appointment> = {}): Appointment {
  const base: Appointment = {
    id: 'a1',
    appointment_code: 'OT-2026-000001',
    appointment_date: '2026-11-30',
    start_time: '09:00:00',
    end_time: '10:00:00',
    duration_minutes: 60,
    discipline_id: 'd1',
    appointment_type: 'group',
    title: 'Pediatric Sensory Integration',
    therapist_name: 'Therapist One',
    status: 'scheduled',
    session_notes: null,
    cancel_reason: null,
    rescheduled_from_id: null,
    created_by_staff: 'Staff',
    updated_by_staff: 'Staff',
    created_at: '2026-11-27T01:00:00Z',
    updated_at: '2026-11-27T01:00:00Z',
    discipline: disciplines[0],
    planning: { main_focus: 'Sensory', session_objectives: null, planned_activities: null, intervention_notes: null, patient_response: null, recommendations: null, next_appointment_plan: null, next_appointment_date: null },
    members: (['present', 'present', 'absent', 'present'] as const).map((s, i) => ({
      id: `m${i + 1}`,
      appointment_id: 'a1',
      patient_id: patients[i].id,
      individual_notes: null,
      patient_response: null,
      patient: patients[i],
      attendance: { id: `at${i + 1}`, appointment_patient_id: `m${i + 1}`, appointment_id: 'a1', patient_id: patients[i].id, status: s, remarks: null, marked_at: null, marked_by_staff: null, updated_at: '' },
    })),
  };
  return { ...base, ...over };
}

export function attendanceFrom(appts: Appointment[]): AttendanceDetail[] {
  return appts.flatMap((a) =>
    a.members.map((m) => ({
      attendance_id: m.attendance!.id,
      attendance_status: m.attendance!.status,
      marked_at: null,
      marked_by_staff: null,
      remarks: null,
      appointment_patient_id: m.id,
      individual_notes: null,
      patient_response: null,
      appointment_id: a.id,
      appointment_code: a.appointment_code,
      appointment_date: a.appointment_date,
      start_time: a.start_time,
      end_time: a.end_time,
      duration_minutes: a.duration_minutes,
      appointment_type: a.appointment_type,
      title: a.title,
      therapist_name: a.therapist_name,
      appointment_status: a.status,
      discipline_id: a.discipline_id,
      discipline_code: a.discipline!.code,
      discipline_name_en: a.discipline!.name_en,
      discipline_name_ms: a.discipline!.name_ms,
      discipline_color: a.discipline!.color,
      patient_id: m.patient_id,
      patient_name: m.patient.full_name,
      ic_number: m.patient.ic_number,
      hospital_rn: m.patient.hospital_rn,
      phone: m.patient.phone,
    })),
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider initial="en">
      <ToastProvider>
        <AppDataContext.Provider
          value={{
            disciplines,
            disciplineById: new Map(disciplines.map((d) => [d.id, d])),
            settings: DEFAULT_SETTINGS,
            staff: [{ id: 's1', staff_name: 'Therapist One', designation: null, is_active: true }],
            loading: false,
            error: null,
            actingStaff: 'Therapist One',
            setActingStaff: () => {},
            refresh: async () => {},
          }}
        >
          <MemoryRouter>{children}</MemoryRouter>
        </AppDataContext.Provider>
      </ToastProvider>
    </I18nProvider>
  );
}
