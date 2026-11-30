// Fictional demo data, generated relative to "today" in Asia/Kuching.
// Mirrors database/seed/demo_fictional_data.sql. No real person's data.
import { addDays, todayKuching } from '@/utils/time';

export type Row = Record<string, unknown> & { id: string };
export interface DemoDb {
  seq: number;
  disciplines: Row[];
  settings: Row[];
  staff_attribution: Row[];
  patients: Row[];
  appointments: Row[];
  appointment_patients: Row[];
  attendance: Row[];
  therapy_planning: Row[];
  audit_logs: Row[];
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const D = [
  ['PEDIATRIC', 'Pediatric', 'Pediatrik', 'Paediatric occupational therapy', '#257de0', 'Baby'],
  ['PSYCHIATRIC', 'Psychiatric', 'Psikiatrik', 'Mental health occupational therapy', '#f47230', 'Brain'],
  ['ORTHOPAEDIC', 'Orthopaedic', 'Ortho', 'Orthopaedic and hand therapy', '#00b894', 'Bone'],
  ['MEDICAL', 'Medical', 'Medikal', 'Medical / neurological rehabilitation', '#f2a600', 'Stethoscope'],
  ['SURGICAL', 'Surgical', 'Surgical', 'Post-surgical rehabilitation', '#ee7fac', 'Scissors'],
  ['RETURN_TO_WORK', 'Return to Work', 'Kembali Bekerja', 'Vocational Rehabilitation', '#008a17', 'Briefcase'],
  ['RETURN_TO_DRIVE', 'Return to Drive', 'Kembali Memandu', 'Driving Rehabilitation', '#6a4ce2', 'Car'],
];

const P: [string, string, string, string, number, string][] = [
  ['Adam Danish (DEMO)', '180412-00-0011', '2018-04-12', 'male', 0, 'Autism spectrum disorder (fictional)'],
  ['Nur Alya (DEMO)', '190807-00-0022', '2019-08-07', 'female', 0, 'Global developmental delay (fictional)'],
  ['Jayden Lim (DEMO)', '170221-00-0031', '2017-02-21', 'male', 0, 'Sensory processing difficulty (fictional)'],
  ['Siti Hajar (DEMO)', '180930-00-0042', '2018-09-30', 'female', 0, 'ADHD (fictional)'],
  ['Ramesh Kumar (DEMO)', '850515-00-0051', '1985-05-15', 'male', 1, 'Schizophrenia, stable (fictional)'],
  ['Mary Anak Jalong (DEMO)', '900101-00-0062', '1990-01-01', 'female', 1, 'Major depressive disorder (fictional)'],
  ['Tan Wei Ming (DEMO)', '780622-00-0071', '1978-06-22', 'male', 2, 'Distal radius fracture (fictional)'],
  ['Fatimah Zahra (DEMO)', '660314-00-0082', '1966-03-14', 'female', 3, 'Left CVA with hemiparesis (fictional)'],
  ['Ah Kow (DEMO)', '590809-00-0091', '1959-08-09', 'male', 4, 'Post flexor tendon repair (fictional)'],
  ['Johnny Ngau (DEMO)', '820117-00-0101', '1982-01-17', 'male', 5, 'Low back injury, work-related (fictional)'],
  ['Lucy Wong (DEMO)', '750228-00-0112', '1975-02-28', 'female', 6, 'Post-stroke driving assessment (fictional)'],
  ['Hafiz Iskandar (DEMO)', '880405-00-0121', '1988-04-05', 'male', 3, 'Traumatic brain injury (fictional)'],
];

const THERAPISTS = ['Demo Therapist Aina', 'Demo Therapist Brandon', 'Demo Therapist Chong', 'Demo Therapist Dayang'];

export function buildSeed(): DemoDb {
  const now = new Date().toISOString();
  const today = todayKuching();
  const stamp = { created_at: now, updated_at: now };
  const db: DemoDb = { seq: 0, disciplines: [], settings: [], staff_attribution: [], patients: [], appointments: [], appointment_patients: [], attendance: [], therapy_planning: [], audit_logs: [] };
  db.disciplines = D.map(([code, en, ms, desc, color, icon], i) => ({ id: uid(), code, name_en: en, name_ms: ms, description: desc, color, icon, sort_order: i + 1, is_active: true, ...stamp }));
  const set = (key: string, value: unknown) => db.settings.push({ id: uid(), key, value, description: null, updated_by_staff: null, ...stamp });
  set('operating_hours', { start: '08:00', end: '17:00' });
  set('working_days', [1, 2, 3, 4, 5]);
  set('slot_minutes', 30);
  set('default_duration', { individual: 45, group: 60 });
  set('unit_name', 'OCCUPATIONAL THERAPY UNIT');
  set('hospital_name', 'HOSPITAL MIRI');
  db.staff_attribution = THERAPISTS.map((n, i) => ({ id: uid(), staff_name: n, designation: i === 2 ? 'Occupational Therapist U44' : 'Occupational Therapist U41', auth_user_id: null, is_active: true, ...stamp }));
  db.patients = P.map(([name, ic, dob, g, d, dx], i) => ({
    id: uid(),
    full_name: name,
    ic_number: ic,
    ic_normalized: ic.replace(/[^0-9A-Za-z]/g, '').toUpperCase(),
    hospital_rn: `DEMO-RN-${String(i + 1).padStart(4, '0')}`,
    date_of_birth: dob,
    gender: g,
    phone: `01${2 + (i % 7)}-000 ${String(i + 1).padStart(4, '0')}`,
    diagnosis: dx,
    discipline_id: db.disciplines[d].id,
    clinical_notes: '[DEMO] Fictional record',
    status: 'active',
    created_by_staff: 'Demo Seed',
    updated_by_staff: 'Demo Seed',
    ...stamp,
  }));
  const p = db.patients;
  const dis = db.disciplines;

  const appt = (date: string, start: string, end: string, d: number, type: string, title: string, ther: string, members: Row[], plan: Record<string, string>, status = 'scheduled', attend?: string) => {
    db.seq++;
    const id = uid();
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    db.appointments.push({
      id, appointment_code: `OT-${date.slice(0, 4)}-${String(db.seq).padStart(6, '0')}`, appointment_date: date, start_time: `${start}:00`, end_time: `${end}:00`,
      duration_minutes: eh * 60 + em - (sh * 60 + sm), discipline_id: dis[d].id, appointment_type: type, title, therapist_name: ther, status,
      session_notes: null, cancel_reason: status === 'cancelled' ? 'Patient requested (demo)' : null, rescheduled_from_id: null, created_by_staff: 'Demo Seed', updated_by_staff: 'Demo Seed', ...stamp,
    });
    members.forEach((m) => {
      const mid = uid();
      db.appointment_patients.push({ id: mid, appointment_id: id, patient_id: m.id, individual_notes: null, patient_response: null, updated_by_staff: 'Demo Seed', ...stamp });
      const s = status === 'cancelled' ? 'cancelled' : attend ?? 'pending';
      db.attendance.push({ id: uid(), appointment_patient_id: mid, appointment_id: id, patient_id: m.id, status: s, remarks: null, marked_at: s === 'pending' ? null : now, marked_by_staff: 'Demo Seed', ...stamp });
    });
    db.therapy_planning.push({ id: uid(), appointment_id: id, main_focus: null, session_objectives: null, planned_activities: null, intervention_notes: null, patient_response: null, recommendations: null, next_appointment_plan: null, next_appointment_date: null, updated_by_staff: 'Demo Seed', ...stamp, ...plan });
  };

  appt(today, '09:00', '10:00', 0, 'group', 'Pediatric Sensory Integration', THERAPISTS[0], p.slice(0, 4), { main_focus: 'Sensory modulation', session_objectives: 'Improve self-regulation during structured play', planned_activities: 'Obstacle course, swing, tactile bin' });
  appt(today, '10:30', '11:15', 2, 'individual', 'Hand therapy review', THERAPISTS[2], [p[6]], { main_focus: 'Wrist ROM and grip strength', session_objectives: 'Increase grip strength' });
  appt(today, '14:00', '14:45', 3, 'individual', 'ADL retraining', THERAPISTS[1], [p[7]], { main_focus: 'Upper limb function for dressing' });
  const rot = [p[0], p[4], p[6], p[7], p[8], p[9], p[10]];
  for (let i = 1; i <= 24; i++) {
    const h = 8 + (i % 6);
    appt(addDays(today, -(i * 2 + 1)), `${String(h).padStart(2, '0')}:30`, `${String(h + 1).padStart(2, '0')}:15`, i % 7, 'individual', 'Follow-up session', THERAPISTS[i % 4], [rot[i % 7]], { main_focus: 'Follow-up' }, i % 9 === 0 ? 'cancelled' : 'completed', i % 4 === 0 ? 'absent' : 'present');
  }
  appt(addDays(today, 3), '09:00', '10:00', 1, 'group', 'Psychosocial skills group', THERAPISTS[3], [p[4], p[5]], { main_focus: 'Social skills and coping' });
  return db;
}
