import { addDays, addMonths, ageFromDob, endOfMonth, formatTime12, isoWeekday, monthGrid, nowTimeKuching, startOfWeek, timeSlots, todayKuching } from '@/utils/time';
import { dobFromMyKad, findPossibleDuplicates, formatIC, genderFromMyKad, maskIC, normalizeIC, validateIC } from '@/utils/patients';
import { attendanceRate, countAttendance, formatRate } from '@/utils/attendance';
import { detectOverlaps, hasSeriousOverlap, timesOverlap } from '@/utils/overlap';
import { canAddPatient, validateAppointment, validatePatient } from '@/utils/validation';
import { disciplineStats, lastMonths, monthlyTrend } from '@/utils/stats';
import { layoutDay } from '@/utils/calendarLayout';
import { friendlyError } from '@/utils/errors';
import { attendanceFrom, disciplines, makeAppointment } from './fixtures';

describe('time (Asia/Kuching)', () => {
  it('uses Kuching date regardless of UTC date', () => {
    // 2026-11-29 17:30 UTC = 2026-11-30 01:30 in Kuching (UTC+8)
    expect(todayKuching(new Date('2026-11-29T17:30:00Z'))).toBe('2026-11-30');
    expect(nowTimeKuching(new Date('2026-11-29T17:30:00Z'))).toBe('01:30');
    expect(todayKuching(new Date('2026-11-30T15:59:00Z'))).toBe('2026-11-30');
  });
  it('does calendar arithmetic', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(isoWeekday('2026-11-30')).toBe(1); // Monday
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30');
    const grid = monthGrid('2026-11-15');
    expect(grid).toHaveLength(42);
    expect(isoWeekday(grid[0])).toBe(1);
  });
  it('formats and slots times', () => {
    expect(formatTime12('09:00:00')).toBe('9:00 AM');
    expect(formatTime12('12:30')).toBe('12:30 PM');
    expect(formatTime12('00:15')).toBe('12:15 AM');
    expect(timeSlots('08:00', '10:00', 30)).toEqual(['08:00', '08:30', '09:00', '09:30']);
    expect(ageFromDob('2018-04-12', '2026-04-11')).toBe(7);
    expect(ageFromDob('2018-04-12', '2026-04-12')).toBe(8);
  });
});

describe('patient utilities', () => {
  it('masks IC numbers for listings', () => {
    expect(maskIC('180412-00-0011')).toBe('******-**-0011');
    expect(maskIC('180412000011')).toBe('******-**-0011');
    expect(maskIC('A1234567')).toBe('****4567');
    expect(maskIC('180412-00-0011')).not.toContain('180412');
  });
  it('normalises and validates IC', () => {
    expect(normalizeIC('180412-00 0011')).toBe('180412000011');
    expect(formatIC('180412000011')).toBe('180412-00-0011');
    expect(validateIC('180412-00-0011').ok).toBe(true);
    expect(validateIC('').ok).toBe(false);
    expect(validateIC('1804120000').ok).toBe(false); // 10 digits
    expect(validateIC('181312-00-0011').ok).toBe(false); // month 13
    expect(validateIC('A12345678').ok).toBe(true); // passport
    expect(validateIC('<script>').ok).toBe(false);
  });
  it('derives DOB and gender from MyKad', () => {
    expect(dobFromMyKad('180412-00-0011', new Date('2026-01-01'))).toBe('2018-04-12');
    expect(dobFromMyKad('850515-00-0051', new Date('2026-01-01'))).toBe('1985-05-15');
    expect(genderFromMyKad('180412-00-0011')).toBe('male');
    expect(genderFromMyKad('180412-00-0012')).toBe('female');
  });
  it('detects duplicate patients', () => {
    const existing = [
      { id: '1', full_name: 'Siti Hajar binti Ahmad', ic_number: '180930-00-0042', hospital_rn: 'RN-4', phone: '012-000 0004', date_of_birth: '2018-09-30' },
      { id: '2', full_name: 'Tan Wei Ming', ic_number: '780622-00-0071', hospital_rn: null, phone: '014-000 0007', date_of_birth: '1978-06-22' },
    ];
    const sameIC = findPossibleDuplicates({ full_name: 'Other', ic_number: '180930000042' }, existing);
    expect(sameIC).toHaveLength(1);
    expect(sameIC[0].blocking).toBe(true);
    const sameRN = findPossibleDuplicates({ full_name: 'X', ic_number: '111111-11-1111', hospital_rn: 'rn-4' }, existing);
    expect(sameRN[0].reasons).toContain('hospital_rn');
    const nameDob = findPossibleDuplicates({ full_name: 'TAN WEI MING', ic_number: 'P123456', date_of_birth: '1978-06-22' }, existing);
    expect(nameDob[0].blocking).toBe(false);
    expect(nameDob[0].reasons).toEqual(['name_dob']);
    expect(findPossibleDuplicates({ full_name: 'Siti Hajar', ic_number: '180930000042' }, existing, '1')).toHaveLength(0);
  });
  it('validates required patient fields', () => {
    const e = validatePatient({ full_name: '', ic_number: '12', phone: 'abc', diagnosis: '', discipline_id: '' });
    expect(Object.keys(e).sort()).toEqual(['diagnosis', 'discipline_id', 'full_name', 'ic_number', 'phone']);
    expect(validatePatient({ full_name: 'Ali', ic_number: '180412-00-0011', phone: '012-3456789', diagnosis: 'CP', discipline_id: 'd1' })).toEqual({});
  });
});

describe('attendance rate', () => {
  it('excludes cancelled, rescheduled and pending from the denominator', () => {
    const c = countAttendance(['present', 'present', 'present', 'absent', 'cancelled', 'rescheduled', 'pending']);
    expect(c).toMatchObject({ present: 3, absent: 1, cancelled: 1, rescheduled: 1, pending: 1, total: 7 });
    expect(attendanceRate(c)).toBe(75);
    expect(formatRate(attendanceRate(c))).toBe('75.0%');
  });
  it('returns null (not 0%) when nothing is recorded', () => {
    expect(attendanceRate(countAttendance(['pending', 'cancelled']))).toBeNull();
    expect(formatRate(null)).toBe('—');
  });
});

describe('overlap detection', () => {
  const existing = [
    { id: 'x', appointment_date: '2026-11-30', start_time: '09:00:00', end_time: '10:00:00', therapist_name: 'Aina', status: 'scheduled', patient_ids: ['p1', 'p2'] },
    { id: 'y', appointment_date: '2026-11-30', start_time: '09:30', end_time: '10:30', therapist_name: 'Bob', status: 'cancelled', patient_ids: ['p3'] },
    { id: 'z', appointment_date: '2026-12-01', start_time: '09:00', end_time: '10:00', therapist_name: 'Aina', status: 'scheduled', patient_ids: ['p1'] },
  ];
  it('treats back-to-back slots as non-overlapping', () => {
    expect(timesOverlap('09:00', '10:00', '10:00', '11:00')).toBe(false);
    expect(timesOverlap('09:00', '10:00', '09:59', '11:00')).toBe(true);
  });
  it('flags same therapist and same patient, ignores cancelled and other dates', () => {
    const w = detectOverlaps({ appointment_date: '2026-11-30', start_time: '09:30', end_time: '10:15', therapist_name: 'aina ', patient_ids: ['p2'] }, existing);
    expect(w).toHaveLength(1);
    expect(w[0].appointment.id).toBe('x');
    expect(w[0].kinds).toEqual(['therapist', 'patient']);
    expect(hasSeriousOverlap(w)).toBe(true);
  });
  it('reports a plain time clash as informational and skips itself when editing', () => {
    const w = detectOverlaps({ appointment_date: '2026-11-30', start_time: '09:00', end_time: '09:30', therapist_name: 'Chong', patient_ids: ['p9'] }, existing);
    expect(w[0].kinds).toEqual(['time']);
    expect(hasSeriousOverlap(w)).toBe(false);
    expect(detectOverlaps({ id: 'x', appointment_date: '2026-11-30', start_time: '09:00', end_time: '10:00', therapist_name: 'Aina', patient_ids: ['p1'] }, existing)).toHaveLength(0);
  });
});

describe('appointment validation – group maximum of four', () => {
  const base = { appointment_date: '2026-11-30', start_time: '09:00', end_time: '10:00', discipline_id: 'd1', therapist_name: 'Aina', staff_name: 'Aina' };
  it('accepts 1–4 patients in a group and rejects 5', () => {
    expect(validateAppointment({ ...base, appointment_type: 'group', patient_ids: ['1', '2', '3', '4'] })).toEqual({});
    expect(validateAppointment({ ...base, appointment_type: 'group', patient_ids: ['1', '2', '3', '4', '5'] }).patient_ids).toMatch(/at most 4/);
  });
  it('requires exactly one patient for individual', () => {
    expect(validateAppointment({ ...base, appointment_type: 'individual', patient_ids: ['1', '2'] }).patient_ids).toBeTruthy();
    expect(validateAppointment({ ...base, appointment_type: 'individual', patient_ids: [] }).patient_ids).toBeTruthy();
  });
  it('rejects duplicates and bad times', () => {
    expect(validateAppointment({ ...base, appointment_type: 'group', patient_ids: ['1', '1'] }).patient_ids).toMatch(/twice/);
    expect(validateAppointment({ ...base, appointment_type: 'group', patient_ids: ['1'], end_time: '08:00' }).end_time).toBeTruthy();
    expect(validateAppointment({ ...base, appointment_type: 'group', patient_ids: ['1'], start_time: '07:00' }, { operatingStart: '08:00', operatingEnd: '17:00' }).start_time).toMatch(/operating/);
  });
  it('canAddPatient enforces capacity', () => {
    expect(canAddPatient('group', 3)).toBe(true);
    expect(canAddPatient('group', 4)).toBe(false);
    expect(canAddPatient('individual', 0)).toBe(true);
    expect(canAddPatient('individual', 1)).toBe(false);
  });
});

describe('dashboard statistics', () => {
  const g = makeAppointment();
  const ind = makeAppointment({
    id: 'a2',
    appointment_type: 'individual',
    discipline_id: 'd3',
    discipline: disciplines[2],
    appointment_date: '2026-10-05',
    members: [{ ...makeAppointment().members[0], id: 'mx', appointment_id: 'a2', attendance: { ...makeAppointment().members[0].attendance!, id: 'atx', status: 'absent' } }],
  });
  const att = attendanceFrom([g, ind]);
  it('separates disciplines and counts each group member', () => {
    const s = disciplineStats(disciplines, [g, ind], att);
    const ped = s.find((x) => x.discipline.code === 'PEDIATRIC')!;
    const ort = s.find((x) => x.discipline.code === 'ORTHOPAEDIC')!;
    expect(ped.appointments).toBe(1);
    expect(ped.group).toBe(1);
    expect(ped.attendance.present).toBe(3);
    expect(ped.attendance.absent).toBe(1);
    expect(ped.rate).toBe(75);
    expect(ped.patientsSeen).toBe(3);
    expect(ort.individual).toBe(1);
    expect(ort.rate).toBe(0);
    expect(s.find((x) => x.discipline.code === 'SURGICAL')!.rate).toBeNull();
  });
  it('builds monthly trends', () => {
    expect(lastMonths('2026-01-15', 3)).toEqual(['2025-11', '2025-12', '2026-01']);
    const t = monthlyTrend(['2026-10', '2026-11'], [g, ind], att);
    expect(t[0]).toMatchObject({ month: '2026-10', appointments: 1, individual: 1, group: 0, absent: 1, rate: 0 });
    expect(t[1]).toMatchObject({ month: '2026-11', appointments: 1, group: 1, present: 3, rate: 75 });
  });
});

describe('calendar layout', () => {
  it('places overlapping appointments side by side', () => {
    const out = layoutDay(
      [
        { id: 1, start_time: '09:00', end_time: '10:00' },
        { id: 2, start_time: '09:30', end_time: '10:30' },
        { id: 3, start_time: '11:00', end_time: '11:30' },
      ],
      '08:00',
    );
    const byId = Object.fromEntries(out.map((o) => [o.item.id, o]));
    expect(byId[1].lanes).toBe(2);
    expect(byId[2].lane).toBe(1);
    expect(byId[3].lanes).toBe(1);
    expect(byId[1].top).toBe(60);
    expect(byId[1].height).toBe(60);
  });
});

describe('friendly errors', () => {
  it('maps database errors without leaking details', () => {
    expect(friendlyError({ message: 'GROUP_LIMIT: A group appointment can have at most 4 patients.' })).toMatch(/at most 4/);
    expect(friendlyError({ code: '23505', message: 'duplicate key value violates unique constraint "ux_patients_ic"' })).toMatch(/IC number is already registered/);
    expect(friendlyError({ code: '42501', message: 'permission denied for table patients' })).toMatch(/not authorised/);
    expect(friendlyError({ code: 'XX000', message: 'internal: relation secret_table' })).not.toMatch(/secret_table/);
  });
});
