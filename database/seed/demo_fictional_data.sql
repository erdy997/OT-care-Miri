-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- OPTIONAL DEMO SEED — 100% FICTIONAL DATA
--
-- * Every name, IC number, phone number and diagnosis below is invented.
--   IC numbers use the place-of-birth code "00", which is not issued,
--   so they cannot belong to a real person.
-- * Use ONLY in a training / test Supabase project.
-- * NEVER run this in the production database.
-- * Appointment dates are relative to "today" in Asia/Kuching so the
--   dashboard has something to show.
-- Run in Supabase SQL Editor (which runs as the postgres role).
-- =====================================================================

do $$
declare
  v_today date := (now() at time zone 'Asia/Kuching')::date;
  d_ped uuid; d_psy uuid; d_ort uuid; d_med uuid; d_sur uuid; d_rtw uuid; d_rtd uuid;
  p uuid[];
  v_appt uuid;
  i int;
begin
  perform set_config('app.staff_name', 'Demo Seed', true);

  select id into d_ped from public.disciplines where code = 'PEDIATRIC';
  select id into d_psy from public.disciplines where code = 'PSYCHIATRIC';
  select id into d_ort from public.disciplines where code = 'ORTHOPAEDIC';
  select id into d_med from public.disciplines where code = 'MEDICAL';
  select id into d_sur from public.disciplines where code = 'SURGICAL';
  select id into d_rtw from public.disciplines where code = 'RETURN_TO_WORK';
  select id into d_rtd from public.disciplines where code = 'RETURN_TO_DRIVE';

  insert into public.staff_attribution (staff_name, designation) values
    ('Demo Therapist Aina', 'Occupational Therapist U41'),
    ('Demo Therapist Brandon', 'Occupational Therapist U41'),
    ('Demo Therapist Chong', 'Occupational Therapist U44'),
    ('Demo Therapist Dayang', 'Occupational Therapist U41')
  on conflict do nothing;

  with ins as (
    insert into public.patients (full_name, ic_number, hospital_rn, date_of_birth, gender, phone, diagnosis, discipline_id, clinical_notes, created_by_staff, updated_by_staff)
    values
      ('Adam Danish (DEMO)',         '180412-00-0011', 'DEMO-RN-0001', '2018-04-12', 'male',   '012-000 0001', 'Autism spectrum disorder (fictional)',      d_ped, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Nur Alya (DEMO)',            '190807-00-0022', 'DEMO-RN-0002', '2019-08-07', 'female', '012-000 0002', 'Global developmental delay (fictional)',    d_ped, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Jayden Lim (DEMO)',          '170221-00-0031', 'DEMO-RN-0003', '2017-02-21', 'male',   '012-000 0003', 'Sensory processing difficulty (fictional)', d_ped, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Siti Hajar (DEMO)',          '180930-00-0042', 'DEMO-RN-0004', '2018-09-30', 'female', '012-000 0004', 'ADHD (fictional)',                          d_ped, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Ramesh Kumar (DEMO)',        '850515-00-0051', 'DEMO-RN-0005', '1985-05-15', 'male',   '013-000 0005', 'Schizophrenia, stable (fictional)',         d_psy, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Mary Anak Jalong (DEMO)',    '900101-00-0062', 'DEMO-RN-0006', '1990-01-01', 'female', '013-000 0006', 'Major depressive disorder (fictional)',     d_psy, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Tan Wei Ming (DEMO)',        '780622-00-0071', 'DEMO-RN-0007', '1978-06-22', 'male',   '014-000 0007', 'Distal radius fracture (fictional)',        d_ort, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Fatimah Zahra (DEMO)',       '660314-00-0082', 'DEMO-RN-0008', '1966-03-14', 'female', '014-000 0008', 'Left CVA with hemiparesis (fictional)',     d_med, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Ah Kow (DEMO)',              '590809-00-0091', 'DEMO-RN-0009', '1959-08-09', 'male',   '016-000 0009', 'Post flexor tendon repair (fictional)',     d_sur, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Johnny Ngau (DEMO)',         '820117-00-0101', 'DEMO-RN-0010', '1982-01-17', 'male',   '017-000 0010', 'Low back injury, work-related (fictional)', d_rtw, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Lucy Wong (DEMO)',           '750228-00-0112', 'DEMO-RN-0011', '1975-02-28', 'female', '018-000 0011', 'Post-stroke driving assessment (fictional)',d_rtd, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed'),
      ('Hafiz Iskandar (DEMO)',      '880405-00-0121', 'DEMO-RN-0012', '1988-04-05', 'male',   '019-000 0012', 'Traumatic brain injury (fictional)',        d_med, '[DEMO] Fictional record', 'Demo Seed', 'Demo Seed')
    on conflict (ic_normalized) do nothing
    returning id, hospital_rn
  )
  select array_agg(id order by hospital_rn) into p from ins;

  if p is null or cardinality(p) < 12 then
    raise notice 'Demo patients already exist — skipping demo appointments.';
    return;
  end if;

  -- Group appointment example: Pediatric Sensory Integration, 4 patients
  insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, title, therapist_name, created_by_staff, updated_by_staff)
  values (v_today, '09:00', '10:00', d_ped, 'group', 'Pediatric Sensory Integration', 'Demo Therapist Aina', 'Demo Seed', 'Demo Seed')
  returning id into v_appt;
  insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff)
  select v_appt, unnest(p[1:4]), 'Demo Seed';
  insert into public.therapy_planning (appointment_id, main_focus, session_objectives, planned_activities, updated_by_staff)
  values (v_appt, 'Sensory modulation', 'Improve self-regulation during structured play', 'Obstacle course, swing, tactile bin', 'Demo Seed');

  -- Individual appointments today
  insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, title, therapist_name, created_by_staff, updated_by_staff)
  values (v_today, '10:30', '11:15', d_ort, 'individual', 'Hand therapy review', 'Demo Therapist Chong', 'Demo Seed', 'Demo Seed')
  returning id into v_appt;
  insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff) values (v_appt, p[7], 'Demo Seed');
  insert into public.therapy_planning (appointment_id, main_focus, session_objectives, updated_by_staff)
  values (v_appt, 'Wrist ROM and grip strength', 'Increase grip strength', 'Demo Seed');

  insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, title, therapist_name, created_by_staff, updated_by_staff)
  values (v_today, '14:00', '14:45', d_med, 'individual', 'ADL retraining', 'Demo Therapist Brandon', 'Demo Seed', 'Demo Seed')
  returning id into v_appt;
  insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff) values (v_appt, p[8], 'Demo Seed');
  insert into public.therapy_planning (appointment_id, main_focus, updated_by_staff) values (v_appt, 'Upper limb function for dressing', 'Demo Seed');

  -- Past appointments over the previous ~8 weeks with recorded attendance
  for i in 1..24 loop
    insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, title, therapist_name, status, created_by_staff, updated_by_staff)
    values (
      v_today - (i * 2 + 1),
      (time '08:30' + make_interval(mins => (i % 6) * 60)),
      (time '09:15' + make_interval(mins => (i % 6) * 60)),
      (array[d_ped, d_psy, d_ort, d_med, d_sur, d_rtw, d_rtd])[(i % 7) + 1],
      'individual',
      'Follow-up session',
      (array['Demo Therapist Aina','Demo Therapist Brandon','Demo Therapist Chong','Demo Therapist Dayang'])[(i % 4) + 1],
      case when i % 9 = 0 then 'cancelled' else 'completed' end,
      'Demo Seed', 'Demo Seed')
    returning id into v_appt;

    insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff)
    values (v_appt, (array[p[1], p[5], p[7], p[8], p[9], p[10], p[11]])[(i % 7) + 1], 'Demo Seed');
    insert into public.therapy_planning (appointment_id, main_focus, updated_by_staff) values (v_appt, 'Follow-up', 'Demo Seed');

    if i % 9 = 0 then
      update public.appointments set status = 'cancelled', cancel_reason = 'Patient requested (demo)' where id = v_appt;
    else
      update public.attendance
         set status = case when i % 4 = 0 then 'absent' else 'present' end,
             marked_by_staff = 'Demo Seed'
       where appointment_id = v_appt;
    end if;
  end loop;

  -- A future group session (psychiatric)
  insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, title, therapist_name, created_by_staff, updated_by_staff)
  values (v_today + 3, '09:00', '10:00', d_psy, 'group', 'Psychosocial skills group', 'Demo Therapist Dayang', 'Demo Seed', 'Demo Seed')
  returning id into v_appt;
  insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff)
  values (v_appt, p[5], 'Demo Seed'), (v_appt, p[6], 'Demo Seed');
  insert into public.therapy_planning (appointment_id, main_focus, updated_by_staff) values (v_appt, 'Social skills and coping', 'Demo Seed');
end;
$$;
