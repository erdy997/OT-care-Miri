-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- Migration 002: access helper, business rules, audit trail, RPCs, views
-- =====================================================================

-- ---------------------------------------------------------------------
-- Access helper used by every RLS policy.
-- SECURITY DEFINER so it can read authorised_users regardless of RLS.
-- ---------------------------------------------------------------------
create or replace function public.is_authorised()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.authorised_users au where au.user_id = auth.uid()
  );
$$;

revoke all on function public.is_authorised() from public;
grant execute on function public.is_authorised() to authenticated;

-- ---------------------------------------------------------------------
-- RULE: maximum FOUR patients per group appointment, ONE per individual.
-- Locks the parent appointment row so concurrent inserts cannot exceed
-- the limit.
-- ---------------------------------------------------------------------
create or replace function public.enforce_appointment_capacity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_type   text;
  v_count  integer;
  v_max    integer;
begin
  if tg_op = 'UPDATE' and new.appointment_id = old.appointment_id then
    return new;
  end if;

  select appointment_type into v_type
  from public.appointments
  where id = new.appointment_id
  for update;

  if not found then
    raise exception 'APPOINTMENT_NOT_FOUND: Appointment does not exist.' using errcode = 'P0002';
  end if;

  v_max := case when v_type = 'group' then 4 else 1 end;

  select count(*) into v_count
  from public.appointment_patients
  where appointment_id = new.appointment_id;

  if v_count >= v_max then
    if v_type = 'group' then
      raise exception 'GROUP_LIMIT: A group appointment can have at most 4 patients.' using errcode = 'P0001';
    else
      raise exception 'INDIVIDUAL_LIMIT: An individual appointment can have only 1 patient.' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_appointment_patients_capacity
  before insert or update of appointment_id on public.appointment_patients
  for each row execute function public.enforce_appointment_capacity();

-- Prevent switching a multi-patient group appointment to "individual".
create or replace function public.guard_appointment_type_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.appointment_type = 'individual' and old.appointment_type = 'group' then
    if (select count(*) from public.appointment_patients where appointment_id = new.id) > 1 then
      raise exception 'INDIVIDUAL_LIMIT: Remove patients until only one remains before changing to an individual appointment.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_appointments_type_guard
  before update of appointment_type on public.appointments
  for each row execute function public.guard_appointment_type_change();

-- ---------------------------------------------------------------------
-- RULE: every appointment member automatically gets its OWN attendance row.
-- ---------------------------------------------------------------------
create or replace function public.create_member_attendance()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status text;
begin
  select case a.status
           when 'cancelled' then 'cancelled'
           when 'rescheduled' then 'rescheduled'
           else 'pending'
         end
    into v_status
  from public.appointments a
  where a.id = new.appointment_id;

  insert into public.attendance (appointment_patient_id, appointment_id, patient_id, status, marked_by_staff)
  values (new.id, new.appointment_id, new.patient_id, v_status, new.updated_by_staff);

  return new;
end;
$$;

create trigger trg_appointment_patients_attendance
  after insert on public.appointment_patients
  for each row execute function public.create_member_attendance();

-- ---------------------------------------------------------------------
-- RULE: cancelling / rescheduling an appointment updates every member's
-- attendance. Restoring to "scheduled" puts them back to pending.
-- ---------------------------------------------------------------------
create or replace function public.sync_attendance_with_appointment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    if new.status in ('cancelled', 'rescheduled') then
      update public.attendance
         set status = new.status,
             marked_by_staff = coalesce(new.updated_by_staff, marked_by_staff)
       where appointment_id = new.id
         and status is distinct from new.status;
    elsif new.status = 'scheduled' and old.status in ('cancelled', 'rescheduled') then
      update public.attendance
         set status = 'pending',
             marked_by_staff = coalesce(new.updated_by_staff, marked_by_staff)
       where appointment_id = new.id
         and status = old.status;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_appointments_sync_attendance
  after update of status on public.appointments
  for each row execute function public.sync_attendance_with_appointment();

-- ---------------------------------------------------------------------
-- RULE: attendance timestamps are set by the server, and Present/Absent
-- cannot be recorded for a cancelled or rescheduled appointment.
-- ---------------------------------------------------------------------
create or replace function public.guard_attendance_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_appt_status text;
begin
  if new.status is distinct from old.status then
    if new.status in ('present', 'absent') then
      select status into v_appt_status from public.appointments where id = new.appointment_id;
      if v_appt_status in ('cancelled', 'rescheduled') then
        raise exception 'APPOINTMENT_INACTIVE: Attendance cannot be marked for a % appointment.', v_appt_status
          using errcode = 'P0001';
      end if;
    end if;
    new.marked_at := now();
  end if;
  return new;
end;
$$;

create trigger trg_attendance_guard
  before update on public.attendance
  for each row execute function public.guard_attendance_update();

-- ---------------------------------------------------------------------
-- AUDIT TRAIL
-- Writes to audit_logs (users cannot write to it directly).
-- Staff name: transaction setting app.staff_name (set by the RPCs below)
-- or the row's *_by_staff column.
-- ---------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old      jsonb;
  v_new      jsonb;
  v_changed  text[];
  v_staff    text;
  v_reason   text;
  v_email    text;
  v_uid      uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key)
      into v_changed
      from jsonb_each(v_new) n
     where n.value is distinct from (v_old -> n.key)
       and n.key <> 'updated_at';
    if v_changed is null then
      return null; -- nothing really changed
    end if;
  end if;

  v_staff := nullif(btrim(current_setting('app.staff_name', true)), '');
  if v_staff is null and tg_op <> 'DELETE' then
    v_staff := coalesce(v_new ->> 'updated_by_staff', v_new ->> 'marked_by_staff', v_new ->> 'created_by_staff');
  end if;
  v_reason := nullif(btrim(current_setting('app.change_reason', true)), '');

  begin
    v_uid := auth.uid();
    v_email := auth.jwt() ->> 'email';
  exception when others then
    v_uid := null;
    v_email := null;
  end;

  insert into public.audit_logs
    (table_name, record_id, action, staff_name, actor_user_id, actor_email, changed_fields, reason, old_data, new_data)
  values
    (tg_table_name, coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid), tg_op, v_staff, v_uid, v_email,
     v_changed, v_reason, v_old, v_new);

  return null;
end;
$$;

revoke all on function public.audit_row_change() from public;

create trigger trg_audit_patients after insert or update or delete on public.patients
  for each row execute function public.audit_row_change();
create trigger trg_audit_appointments after insert or update or delete on public.appointments
  for each row execute function public.audit_row_change();
create trigger trg_audit_appointment_patients after insert or update or delete on public.appointment_patients
  for each row execute function public.audit_row_change();
create trigger trg_audit_attendance after insert or update or delete on public.attendance
  for each row execute function public.audit_row_change();
create trigger trg_audit_therapy_planning after insert or update or delete on public.therapy_planning
  for each row execute function public.audit_row_change();
create trigger trg_audit_disciplines after insert or update or delete on public.disciplines
  for each row execute function public.audit_row_change();
create trigger trg_audit_settings after insert or update or delete on public.settings
  for each row execute function public.audit_row_change();
create trigger trg_audit_staff_attribution after insert or update or delete on public.staff_attribution
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- RPC: create an appointment, its members and its plan atomically.
-- SECURITY INVOKER: RLS still applies to every statement.
-- ---------------------------------------------------------------------
create or replace function public.create_appointment(
  p_appointment  jsonb,
  p_patient_ids  uuid[],
  p_planning     jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id     uuid;
  v_pid    uuid;
  v_staff  text := nullif(btrim(p_appointment ->> 'staff_name'), '');
  v_type   text := p_appointment ->> 'appointment_type';
begin
  if not public.is_authorised() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  if p_patient_ids is null or cardinality(p_patient_ids) = 0 then
    raise exception 'NO_PATIENTS: Select at least one patient.' using errcode = 'P0001';
  end if;
  if (select count(distinct x) from unnest(p_patient_ids) x) <> cardinality(p_patient_ids) then
    raise exception 'DUPLICATE_MEMBER: The same patient was selected more than once.' using errcode = 'P0001';
  end if;
  if v_type = 'individual' and cardinality(p_patient_ids) > 1 then
    raise exception 'INDIVIDUAL_LIMIT: An individual appointment can have only 1 patient.' using errcode = 'P0001';
  end if;
  if v_type = 'group' and cardinality(p_patient_ids) > 4 then
    raise exception 'GROUP_LIMIT: A group appointment can have at most 4 patients.' using errcode = 'P0001';
  end if;

  perform set_config('app.staff_name', coalesce(v_staff, ''), true);

  insert into public.appointments
    (appointment_date, start_time, end_time, discipline_id, appointment_type, title,
     therapist_name, session_notes, created_by_staff, updated_by_staff)
  values
    ((p_appointment ->> 'appointment_date')::date,
     (p_appointment ->> 'start_time')::time,
     (p_appointment ->> 'end_time')::time,
     (p_appointment ->> 'discipline_id')::uuid,
     v_type,
     nullif(btrim(p_appointment ->> 'title'), ''),
     p_appointment ->> 'therapist_name',
     nullif(p_appointment ->> 'session_notes', ''),
     v_staff, v_staff)
  returning id into v_id;

  foreach v_pid in array p_patient_ids loop
    insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff)
    values (v_id, v_pid, v_staff);
  end loop;

  insert into public.therapy_planning
    (appointment_id, main_focus, session_objectives, planned_activities, intervention_notes,
     patient_response, recommendations, next_appointment_plan, next_appointment_date, updated_by_staff)
  values
    (v_id,
     nullif(p_planning ->> 'main_focus', ''),
     nullif(p_planning ->> 'session_objectives', ''),
     nullif(p_planning ->> 'planned_activities', ''),
     nullif(p_planning ->> 'intervention_notes', ''),
     nullif(p_planning ->> 'patient_response', ''),
     nullif(p_planning ->> 'recommendations', ''),
     nullif(p_planning ->> 'next_appointment_plan', ''),
     nullif(p_planning ->> 'next_appointment_date', '')::date,
     v_staff);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: reschedule. Marks the original as "rescheduled" (attendance of
-- members becomes "rescheduled") and creates a linked new appointment
-- with the same members and plan.
-- ---------------------------------------------------------------------
create or replace function public.reschedule_appointment(
  p_appointment_id  uuid,
  p_new_date        date,
  p_new_start       time,
  p_new_end         time,
  p_staff_name      text default null,
  p_reason          text default null,
  p_therapist_name  text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_old    public.appointments%rowtype;
  v_new_id uuid;
  v_staff  text := nullif(btrim(p_staff_name), '');
begin
  if not public.is_authorised() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;

  select * into v_old from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'APPOINTMENT_NOT_FOUND: Appointment does not exist.' using errcode = 'P0002';
  end if;
  if v_old.status <> 'scheduled' then
    raise exception 'INVALID_STATE: Only scheduled appointments can be rescheduled (current status: %).', v_old.status
      using errcode = 'P0001';
  end if;

  perform set_config('app.staff_name', coalesce(v_staff, ''), true);
  perform set_config('app.change_reason', coalesce(p_reason, ''), true);

  insert into public.appointments
    (appointment_date, start_time, end_time, discipline_id, appointment_type, title,
     therapist_name, rescheduled_from_id, created_by_staff, updated_by_staff)
  values
    (p_new_date, p_new_start, p_new_end, v_old.discipline_id, v_old.appointment_type, v_old.title,
     coalesce(nullif(btrim(p_therapist_name), ''), v_old.therapist_name), v_old.id, v_staff, v_staff)
  returning id into v_new_id;

  insert into public.appointment_patients (appointment_id, patient_id, updated_by_staff)
  select v_new_id, ap.patient_id, v_staff
  from public.appointment_patients ap
  where ap.appointment_id = v_old.id
  order by ap.created_at;

  insert into public.therapy_planning
    (appointment_id, main_focus, session_objectives, planned_activities, updated_by_staff)
  select v_new_id, tp.main_focus, tp.session_objectives, tp.planned_activities, v_staff
  from public.therapy_planning tp
  where tp.appointment_id = v_old.id;

  if not found then
    insert into public.therapy_planning (appointment_id, updated_by_staff) values (v_new_id, v_staff);
  end if;

  update public.appointments
     set status = 'rescheduled',
         cancel_reason = coalesce(nullif(btrim(p_reason), ''), cancel_reason),
         updated_by_staff = v_staff
   where id = v_old.id;

  return v_new_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: permanently delete an appointment with an audit record that
-- carries the staff name and reason.
-- ---------------------------------------------------------------------
create or replace function public.delete_appointment(
  p_appointment_id uuid,
  p_staff_name     text,
  p_reason         text
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if not public.is_authorised() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'REASON_REQUIRED: A reason is required to delete an appointment.' using errcode = 'P0001';
  end if;
  perform set_config('app.staff_name', coalesce(p_staff_name, ''), true);
  perform set_config('app.change_reason', p_reason, true);

  delete from public.appointments where id = p_appointment_id;
  return found;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: remove one patient from an appointment (patient record is kept).
-- ---------------------------------------------------------------------
create or replace function public.remove_appointment_patient(
  p_appointment_patient_id uuid,
  p_staff_name             text default null,
  p_reason                 text default null
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if not public.is_authorised() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  perform set_config('app.staff_name', coalesce(p_staff_name, ''), true);
  perform set_config('app.change_reason', coalesce(p_reason, ''), true);

  delete from public.appointment_patients where id = p_appointment_patient_id;
  return found;
end;
$$;

revoke all on function public.create_appointment(jsonb, uuid[], jsonb) from public, anon;
revoke all on function public.reschedule_appointment(uuid, date, time, time, text, text, text) from public, anon;
revoke all on function public.delete_appointment(uuid, text, text) from public, anon;
revoke all on function public.remove_appointment_patient(uuid, text, text) from public, anon;
grant execute on function public.create_appointment(jsonb, uuid[], jsonb) to authenticated;
grant execute on function public.reschedule_appointment(uuid, date, time, time, text, text, text) to authenticated;
grant execute on function public.delete_appointment(uuid, text, text) to authenticated;
grant execute on function public.remove_appointment_patient(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Reporting view: one row per patient per appointment.
-- security_invoker = true so RLS of the underlying tables applies.
-- ---------------------------------------------------------------------
create or replace view public.v_attendance_detail
with (security_invoker = true)
as
select
  at.id                 as attendance_id,
  at.status             as attendance_status,
  at.marked_at,
  at.marked_by_staff,
  at.remarks,
  ap.id                 as appointment_patient_id,
  ap.individual_notes,
  ap.patient_response,
  a.id                  as appointment_id,
  a.appointment_code,
  a.appointment_date,
  a.start_time,
  a.end_time,
  a.duration_minutes,
  a.appointment_type,
  a.title,
  a.therapist_name,
  a.status              as appointment_status,
  d.id                  as discipline_id,
  d.code                as discipline_code,
  d.name_en             as discipline_name_en,
  d.name_ms             as discipline_name_ms,
  d.color               as discipline_color,
  p.id                  as patient_id,
  p.full_name           as patient_name,
  p.ic_number,
  p.hospital_rn,
  p.phone
from public.attendance at
join public.appointment_patients ap on ap.id = at.appointment_patient_id
join public.appointments a on a.id = at.appointment_id
join public.disciplines d on d.id = a.discipline_id
join public.patients p on p.id = at.patient_id;
