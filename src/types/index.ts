// Domain types for OT CARE – mirror the Supabase schema.

export type DisciplineCode =
  | 'PEDIATRIC'
  | 'PSYCHIATRIC'
  | 'ORTHOPAEDIC'
  | 'MEDICAL'
  | 'SURGICAL'
  | 'RETURN_TO_WORK'
  | 'RETURN_TO_DRIVE';

export interface Discipline {
  id: string;
  code: DisciplineCode;
  name_en: string;
  name_ms: string;
  description: string | null;
  color: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
}

export type PatientStatus = 'active' | 'on_hold' | 'discharged' | 'inactive';
export type Gender = 'male' | 'female';

export interface Patient {
  id: string;
  full_name: string;
  ic_number: string;
  ic_normalized?: string;
  hospital_rn: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  phone: string;
  diagnosis: string;
  discipline_id: string;
  clinical_notes: string | null;
  status: PatientStatus;
  created_by_staff: string | null;
  updated_by_staff: string | null;
  created_at: string;
  updated_at: string;
}

export type PatientInput = Omit<
  Patient,
  'id' | 'ic_normalized' | 'created_at' | 'updated_at' | 'created_by_staff' | 'updated_by_staff'
>;

export type AppointmentType = 'individual' | 'group';
export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'rescheduled';
export type AttendanceStatus = 'present' | 'absent' | 'cancelled' | 'rescheduled' | 'pending';

export interface Attendance {
  id: string;
  appointment_patient_id: string;
  appointment_id: string;
  patient_id: string;
  status: AttendanceStatus;
  remarks: string | null;
  marked_at: string | null;
  marked_by_staff: string | null;
  updated_at: string;
}

export interface TherapyPlanning {
  id?: string;
  appointment_id?: string;
  main_focus: string | null;
  session_objectives: string | null;
  planned_activities: string | null;
  intervention_notes: string | null;
  patient_response: string | null;
  recommendations: string | null;
  next_appointment_plan: string | null;
  next_appointment_date: string | null;
  updated_by_staff?: string | null;
  updated_at?: string;
}

export type PatientSummary = Pick<
  Patient,
  'id' | 'full_name' | 'ic_number' | 'hospital_rn' | 'phone' | 'discipline_id' | 'status'
>;

export interface AppointmentMember {
  id: string;
  appointment_id: string;
  patient_id: string;
  individual_notes: string | null;
  patient_response: string | null;
  patient: PatientSummary;
  attendance: Attendance | null;
}

export interface Appointment {
  id: string;
  appointment_code: string;
  appointment_date: string; // YYYY-MM-DD (Asia/Kuching)
  start_time: string; // HH:MM[:SS]
  end_time: string;
  duration_minutes: number;
  discipline_id: string;
  appointment_type: AppointmentType;
  title: string | null;
  therapist_name: string;
  status: AppointmentStatus;
  session_notes: string | null;
  cancel_reason: string | null;
  rescheduled_from_id: string | null;
  created_by_staff: string | null;
  updated_by_staff: string | null;
  created_at: string;
  updated_at: string;
  discipline?: Discipline;
  members: AppointmentMember[];
  planning: TherapyPlanning | null;
}

export interface AttendanceDetail {
  attendance_id: string;
  attendance_status: AttendanceStatus;
  marked_at: string | null;
  marked_by_staff: string | null;
  remarks: string | null;
  appointment_patient_id: string;
  individual_notes: string | null;
  patient_response: string | null;
  appointment_id: string;
  appointment_code: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  appointment_type: AppointmentType;
  title: string | null;
  therapist_name: string;
  appointment_status: AppointmentStatus;
  discipline_id: string;
  discipline_code: DisciplineCode;
  discipline_name_en: string;
  discipline_name_ms: string;
  discipline_color: string;
  patient_id: string;
  patient_name: string;
  ic_number: string;
  hospital_rn: string | null;
  phone: string;
}

export interface StaffMember {
  id: string;
  staff_name: string;
  designation: string | null;
  is_active: boolean;
}

export interface AppSettings {
  operating_hours: { start: string; end: string };
  working_days: number[];
  slot_minutes: number;
  default_duration: { individual: number; group: number };
  unit_name: string;
  hospital_name: string;
}

export interface AuditLog {
  id: string;
  table_name: string;
  record_id: string | null;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  staff_name: string | null;
  actor_email: string | null;
  changed_fields: string[] | null;
  reason: string | null;
  created_at: string;
}

export interface AppointmentFilters {
  from?: string;
  to?: string;
  disciplineId?: string;
  type?: AppointmentType;
  therapist?: string;
  attendance?: AttendanceStatus;
  status?: AppointmentStatus;
  search?: string;
}
