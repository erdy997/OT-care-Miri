-- =====================================================================
-- OT CARE – database tests (business rules + RLS)
-- Each block runs in a transaction that is rolled back.
-- =====================================================================
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'ot.unit@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@example.test')
on conflict do nothing;
insert into public.authorised_users (user_id) values ('11111111-1111-1111-1111-111111111111') on conflict do nothing;

-- ---------------------------------------------------------------- T1 anon
begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.patients;
    raise exception 'T1 FAILED: anon could read patients';
  exception when insufficient_privilege then
    raise notice 'T1 ok: anon denied on patients';
  end;
  begin
    perform count(*) from public.v_attendance_detail;
    raise exception 'T1 FAILED: anon could read view';
  exception when insufficient_privilege then
    raise notice 'T1 ok: anon denied on v_attendance_detail';
  end;
end $$;
rollback;

-- ---------------------------------------------------------------- T2 authenticated but NOT authorised
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","email":"stranger@example.test"}';
do $$
declare n int;
begin
  select count(*) into n from public.patients;
  assert n = 0, 'T2 FAILED: unauthorised user sees patients';
  select count(*) into n from public.appointments;
  assert n = 0, 'T2 FAILED: unauthorised user sees appointments';
  select count(*) into n from public.v_attendance_detail;
  assert n = 0, 'T2 FAILED: unauthorised user sees attendance view';
  begin
    insert into public.patients (full_name, ic_number, phone, diagnosis, discipline_id)
    values ('X', '000000-00-0000', '0120000000', 'x', gen_random_uuid());
    raise exception 'T2 FAILED: unauthorised insert allowed';
  exception when insufficient_privilege or check_violation then
    raise notice 'T2 ok: unauthorised insert rejected';
  end;
  begin
    perform public.create_appointment('{}'::jsonb, array[gen_random_uuid()]);
    raise exception 'T2 FAILED: unauthorised RPC allowed';
  exception when insufficient_privilege then
    raise notice 'T2 ok: unauthorised RPC rejected';
  end;
  raise notice 'T2 ok: unauthorised user sees 0 rows';
end $$;
rollback;

-- ---------------------------------------------------------------- T3 authorised user: full workflow
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","email":"ot.unit@example.test"}';
do $$
declare
  n int;
  v_disc uuid;
  v_pat uuid[];
  v_extra uuid;
  v_appt uuid;
  v_new uuid;
  v_member uuid;
  v_status text;
begin
  select count(*) into n from public.patients;
  assert n = 12, format('T3 FAILED: expected 12 demo patients, got %s', n);
  select count(*) into n from public.disciplines;
  assert n = 7, 'T3 FAILED: expected 7 disciplines';

  select id into v_disc from public.disciplines where code = 'PEDIATRIC';
  select array_agg(id order by hospital_rn) into v_pat from public.patients;

  -- Group appointment with four patients
  v_appt := public.create_appointment(
    jsonb_build_object('appointment_date', '2026-11-30', 'start_time', '09:00', 'end_time', '10:00',
                       'discipline_id', v_disc, 'appointment_type', 'group',
                       'title', 'Pediatric Sensory Integration', 'therapist_name', 'Test Therapist',
                       'staff_name', 'Test Staff'),
    v_pat[1:4],
    '{"main_focus":"Sensory integration"}'::jsonb);
  select count(*) into n from public.appointment_patients where appointment_id = v_appt;
  assert n = 4, 'T3 FAILED: group should have 4 members';
  select count(*) into n from public.attendance where appointment_id = v_appt and status = 'pending';
  assert n = 4, 'T3 FAILED: each member must get its own pending attendance row';
  select count(*) into n from public.therapy_planning where appointment_id = v_appt and main_focus = 'Sensory integration';
  assert n = 1, 'T3 FAILED: shared plan not created';
  raise notice 'T3 ok: group appointment with 4 patients + 4 attendance rows';

  -- Fifth patient rejected
  begin
    insert into public.appointment_patients (appointment_id, patient_id) values (v_appt, v_pat[5]);
    raise exception 'T3 FAILED: 5th patient accepted';
  exception when raise_exception then
    assert sqlerrm like 'GROUP_LIMIT%', 'T3 FAILED: wrong error ' || sqlerrm;
    raise notice 'T3 ok: 5th patient rejected (%)', sqlerrm;
  end;

  -- RPC with 5 patients rejected
  begin
    perform public.create_appointment(
      jsonb_build_object('appointment_date', '2026-11-30', 'start_time', '11:00', 'end_time', '12:00',
                         'discipline_id', v_disc, 'appointment_type', 'group', 'therapist_name', 'T'),
      v_pat[1:5]);
    raise exception 'T3 FAILED: RPC accepted 5 patients';
  exception when raise_exception then
    assert sqlerrm like 'GROUP_LIMIT%', 'T3 FAILED: wrong error ' || sqlerrm;
    raise notice 'T3 ok: RPC rejects 5 patients';
  end;

  -- Individual with 2 patients rejected
  begin
    perform public.create_appointment(
      jsonb_build_object('appointment_date', '2026-11-30', 'start_time', '11:00', 'end_time', '12:00',
                         'discipline_id', v_disc, 'appointment_type', 'individual', 'therapist_name', 'T'),
      v_pat[1:2]);
    raise exception 'T3 FAILED: individual accepted 2 patients';
  exception when raise_exception then
    raise notice 'T3 ok: individual rejects 2 patients';
  end;

  -- Duplicate member rejected
  begin
    perform public.create_appointment(
      jsonb_build_object('appointment_date', '2026-11-30', 'start_time', '11:00', 'end_time', '12:00',
                         'discipline_id', v_disc, 'appointment_type', 'group', 'therapist_name', 'T'),
      array[v_pat[1], v_pat[1]]);
    raise exception 'T3 FAILED: duplicate member accepted';
  exception when raise_exception then
    raise notice 'T3 ok: duplicate member rejected';
  end;

  -- Separate attendance per member
  update public.attendance set status = 'present', marked_by_staff = 'Test Staff'
   where appointment_id = v_appt and patient_id = v_pat[1];
  update public.attendance set status = 'absent', marked_by_staff = 'Test Staff'
   where appointment_id = v_appt and patient_id = v_pat[3];
  select count(*) into n from public.attendance where appointment_id = v_appt and status = 'present';
  assert n = 1, 'T3 FAILED: present count';
  select count(*) into n from public.attendance where appointment_id = v_appt and status = 'pending';
  assert n = 2, 'T3 FAILED: other members must stay pending';
  select count(*) into n from public.attendance where appointment_id = v_appt and patient_id = v_pat[1] and marked_at is not null;
  assert n = 1, 'T3 FAILED: marked_at not stamped';
  raise notice 'T3 ok: separate attendance per group member, timestamp stamped';

  -- Group -> individual blocked while 4 members
  begin
    update public.appointments set appointment_type = 'individual' where id = v_appt;
    raise exception 'T3 FAILED: type change allowed';
  exception when raise_exception then
    raise notice 'T3 ok: group->individual blocked with >1 member';
  end;

  -- Remove a member: patient record kept, attendance row removed, audit with staff
  select id into v_member from public.appointment_patients where appointment_id = v_appt and patient_id = v_pat[4];
  perform public.remove_appointment_patient(v_member, 'Remover Staff', 'Family request');
  select count(*) into n from public.patients where id = v_pat[4];
  assert n = 1, 'T3 FAILED: patient record deleted';
  select count(*) into n from public.attendance where appointment_patient_id = v_member;
  assert n = 0, 'T3 FAILED: attendance not removed with member';
  select count(*) into n from public.audit_logs
   where table_name = 'appointment_patients' and record_id = v_member and action = 'DELETE'
     and staff_name = 'Remover Staff' and reason = 'Family request';
  assert n = 1, 'T3 FAILED: removal not audited';
  raise notice 'T3 ok: remove member keeps patient, audited';

  -- Cancel -> attendance cancelled; marking present then refused
  update public.appointments set status = 'cancelled', cancel_reason = 'Therapist on leave', updated_by_staff = 'Test Staff'
   where id = v_appt;
  select count(*) into n from public.attendance where appointment_id = v_appt and status <> 'cancelled';
  assert n = 0, 'T3 FAILED: attendance not cancelled';
  begin
    update public.attendance set status = 'present' where appointment_id = v_appt and patient_id = v_pat[2];
    raise exception 'T3 FAILED: present allowed on cancelled appointment';
  exception when raise_exception then
    raise notice 'T3 ok: cannot mark present on cancelled appointment';
  end;
  -- Restore to scheduled -> pending
  update public.appointments set status = 'scheduled' where id = v_appt;
  select count(*) into n from public.attendance where appointment_id = v_appt and status = 'pending';
  assert n = 3, 'T3 FAILED: restore should reset to pending';
  raise notice 'T3 ok: cancel / restore sync attendance';

  -- Reschedule
  v_new := public.reschedule_appointment(v_appt, '2026-12-02', '09:00', '10:00', 'Test Staff', 'Clinic closed');
  select status into v_status from public.appointments where id = v_appt;
  assert v_status = 'rescheduled', 'T3 FAILED: old not rescheduled';
  select count(*) into n from public.attendance where appointment_id = v_appt and status = 'rescheduled';
  assert n = 3, 'T3 FAILED: old attendance not rescheduled';
  select count(*) into n from public.attendance where appointment_id = v_new and status = 'pending';
  assert n = 3, 'T3 FAILED: new appointment members missing';
  select count(*) into n from public.appointments where id = v_new and rescheduled_from_id = v_appt;
  assert n = 1, 'T3 FAILED: reschedule link missing';
  select count(*) into n from public.therapy_planning where appointment_id = v_new and main_focus = 'Sensory integration';
  assert n = 1, 'T3 FAILED: plan not carried over';
  raise notice 'T3 ok: reschedule creates linked appointment';

  -- Delete with audit
  begin
    perform public.delete_appointment(v_new, 'Test Staff', '');
    raise exception 'T3 FAILED: delete without reason allowed';
  exception when raise_exception then
    raise notice 'T3 ok: delete requires reason';
  end;
  assert public.delete_appointment(v_new, 'Test Staff', 'Created in error'), 'T3 FAILED: delete returned false';
  select count(*) into n from public.appointments where id = v_new;
  assert n = 0, 'T3 FAILED: not deleted';
  select count(*) into n from public.attendance where appointment_id = v_new;
  assert n = 0, 'T3 FAILED: attendance not cascaded';
  select count(*) into n from public.audit_logs
   where table_name = 'appointments' and record_id = v_new and action = 'DELETE'
     and staff_name = 'Test Staff' and reason = 'Created in error'
     and actor_user_id = '11111111-1111-1111-1111-111111111111';
  assert n = 1, 'T3 FAILED: delete not audited';
  raise notice 'T3 ok: delete audited with staff, reason and actor';

  -- Duplicate IC (different formatting) rejected
  begin
    insert into public.patients (full_name, ic_number, phone, diagnosis, discipline_id)
    values ('Duplicate Person', '18041200 0011', '0120000000', 'Test', v_disc);
    raise exception 'T3 FAILED: duplicate IC accepted';
  exception when check_violation then
    raise notice 'T3 ok: invalid IC format rejected';
  end;
  begin
    insert into public.patients (full_name, ic_number, phone, diagnosis, discipline_id)
    values ('Duplicate Person', '180412000011', '0120000000', 'Test', v_disc);
    raise exception 'T3 FAILED: duplicate IC accepted';
  exception when unique_violation then
    raise notice 'T3 ok: duplicate IC rejected';
  end;

  -- Invalid time range rejected
  begin
    insert into public.appointments (appointment_date, start_time, end_time, discipline_id, appointment_type, therapist_name)
    values ('2026-11-30', '10:00', '09:00', v_disc, 'individual', 'T');
    raise exception 'T3 FAILED: end before start accepted';
  exception when check_violation then
    raise notice 'T3 ok: end before start rejected';
  end;

  -- Patients cannot be deleted from the app
  begin
    delete from public.patients where id = v_pat[12];
    raise exception 'T3 FAILED: patient delete allowed';
  exception when insufficient_privilege then
    raise notice 'T3 ok: patient delete denied';
  end;

  -- audit_logs is read-only
  begin
    insert into public.audit_logs (table_name, action) values ('x', 'INSERT');
    raise exception 'T3 FAILED: audit insert allowed';
  exception when insufficient_privilege then
    raise notice 'T3 ok: audit_logs write denied';
  end;
  begin
    delete from public.audit_logs;
    raise exception 'T3 FAILED: audit delete allowed';
  exception when insufficient_privilege then
    raise notice 'T3 ok: audit_logs delete denied';
  end;

  -- Reporting view works for authorised user
  select count(*) into n from public.v_attendance_detail;
  assert n > 0, 'T3 FAILED: view empty';
  raise notice 'T3 ok: v_attendance_detail returns % rows', n;
end $$;
rollback;

-- ---------------------------------------------------------------- T4 demo seed attendance figures
do $$
declare n_present int; n_absent int; n_cancel int;
begin
  select count(*) filter (where status = 'present'), count(*) filter (where status = 'absent'), count(*) filter (where status = 'cancelled')
    into n_present, n_absent, n_cancel from public.attendance;
  assert n_present > 0 and n_absent > 0 and n_cancel > 0, 'T4 FAILED: seed attendance mix';
  raise notice 'T4 ok: seed attendance present=% absent=% cancelled=%', n_present, n_absent, n_cancel;
end $$;
