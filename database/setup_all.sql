-- OT CARE – Hospital Miri: complete database setup (generated from supabase/migrations).
-- Run once in Supabase Dashboard > SQL Editor on a NEW project.

-- >>> 20261127000001_schema.sql
-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- Migration 001: core schema
-- Target: Supabase (PostgreSQL 15+)
-- All clinic wall-clock values (appointment_date, start_time, end_time)
-- are stored as LOCAL Asia/Kuching time (UTC+8, no daylight saving).
-- Audit / record timestamps are timestamptz (stored in UTC).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Generic updated_at trigger function
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 0. authorised_users
-- Which Supabase Auth users may access OT CARE data at all.
-- Initially holds the single shared unit account. Individual staff
-- accounts can be added later without changing any other table.
-- ---------------------------------------------------------------------
create table public.authorised_users (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  label       text not null default 'OT Unit shared account',
  role        text not null default 'unit' check (role in ('unit', 'admin', 'therapist')),
  created_at  timestamptz not null default now()
);

comment on table public.authorised_users is
  'Allow-list of auth users permitted to read/write OT CARE data. RLS policies call public.is_authorised().';

-- ---------------------------------------------------------------------
-- 1. disciplines
-- ---------------------------------------------------------------------
create table public.disciplines (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z_]{2,40}$'),
  name_en     text not null check (length(btrim(name_en)) between 2 and 80),
  name_ms     text not null check (length(btrim(name_ms)) between 2 and 80),
  description text,
  color       text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon        text not null,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger trg_disciplines_updated_at
  before update on public.disciplines
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 8. staff_attribution
-- Configurable list of staff names used for attribution while the
-- unit uses one shared login. auth_user_id is reserved for a future
-- migration to individual accounts.
-- ---------------------------------------------------------------------
create table public.staff_attribution (
  id            uuid primary key default gen_random_uuid(),
  staff_name    text not null check (length(btrim(staff_name)) between 2 and 120),
  designation   text,
  auth_user_id  uuid references auth.users (id) on delete set null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index ux_staff_attribution_name on public.staff_attribution (lower(btrim(staff_name)));
create unique index ux_staff_attribution_auth_user on public.staff_attribution (auth_user_id) where auth_user_id is not null;

create trigger trg_staff_attribution_updated_at
  before update on public.staff_attribution
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 2. patients
-- ---------------------------------------------------------------------
create table public.patients (
  id                uuid primary key default gen_random_uuid(),
  full_name         text not null check (length(btrim(full_name)) between 2 and 200),
  ic_number         text not null check (ic_number ~ '^[0-9A-Za-z-]{6,20}$'),
  -- Normalised IC (no dashes, upper-case) used to block duplicate registrations.
  ic_normalized     text generated always as (upper(regexp_replace(ic_number, '[^0-9A-Za-z]', '', 'g'))) stored,
  hospital_rn       text check (hospital_rn is null or hospital_rn ~ '^[0-9A-Za-z/-]{3,30}$'),
  date_of_birth     date check (date_of_birth is null or date_of_birth >= date '1900-01-01'),
  gender            text check (gender is null or gender in ('male', 'female')),
  phone             text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  diagnosis         text not null check (length(btrim(diagnosis)) between 2 and 500),
  discipline_id     uuid not null references public.disciplines (id) on delete restrict,
  clinical_notes    text,
  status            text not null default 'active'
                    check (status in ('active', 'on_hold', 'discharged', 'inactive')),
  created_by_staff  text,
  updated_by_staff  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index ux_patients_ic on public.patients (ic_normalized);
create unique index ux_patients_hospital_rn on public.patients (upper(hospital_rn)) where hospital_rn is not null;
create index ix_patients_name on public.patients (lower(full_name));
create index ix_patients_discipline on public.patients (discipline_id);
create index ix_patients_status on public.patients (status);

create trigger trg_patients_updated_at
  before update on public.patients
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. appointments
-- One row per session. A group session is ONE row with up to four
-- members in appointment_patients.
-- ---------------------------------------------------------------------
create sequence public.appointment_code_seq;

create table public.appointments (
  id                   uuid primary key default gen_random_uuid(),
  appointment_code     text not null unique
                       default ('OT-' || to_char(now() at time zone 'Asia/Kuching', 'YYYY') || '-'
                                || lpad(nextval('public.appointment_code_seq')::text, 6, '0')),
  appointment_date     date not null,
  start_time           time not null,
  end_time             time not null,
  duration_minutes     integer generated always as ((extract(epoch from (end_time - start_time)) / 60)::integer) stored,
  discipline_id        uuid not null references public.disciplines (id) on delete restrict,
  appointment_type     text not null check (appointment_type in ('individual', 'group')),
  title                text check (title is null or length(title) <= 200),
  therapist_name       text not null check (length(btrim(therapist_name)) between 2 and 120),
  status               text not null default 'scheduled'
                       check (status in ('scheduled', 'completed', 'cancelled', 'rescheduled')),
  session_notes        text,
  cancel_reason        text,
  rescheduled_from_id  uuid references public.appointments (id) on delete set null,
  created_by_staff     text,
  updated_by_staff     text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint chk_appointment_time_order check (end_time > start_time)
);

create index ix_appointments_date on public.appointments (appointment_date, start_time);
create index ix_appointments_discipline_date on public.appointments (discipline_id, appointment_date);
create index ix_appointments_therapist_date on public.appointments (lower(therapist_name), appointment_date);
create index ix_appointments_status on public.appointments (status);
create index ix_appointments_rescheduled_from on public.appointments (rescheduled_from_id);

create trigger trg_appointments_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. appointment_patients (members of an appointment)
-- Removing a member deletes only this link (and its attendance row);
-- the patient's main record is never deleted (ON DELETE RESTRICT).
-- ---------------------------------------------------------------------
create table public.appointment_patients (
  id                uuid primary key default gen_random_uuid(),
  appointment_id    uuid not null references public.appointments (id) on delete cascade,
  patient_id        uuid not null references public.patients (id) on delete restrict,
  individual_notes  text,
  patient_response  text,
  updated_by_staff  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint ux_appointment_patient unique (appointment_id, patient_id),
  -- Target for the composite FK from attendance (guarantees consistency).
  constraint ux_appointment_patient_triplet unique (id, appointment_id, patient_id)
);

create index ix_appointment_patients_patient on public.appointment_patients (patient_id);

create trigger trg_appointment_patients_updated_at
  before update on public.appointment_patients
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. attendance — exactly one row per appointment member
-- ---------------------------------------------------------------------
create table public.attendance (
  id                      uuid primary key default gen_random_uuid(),
  appointment_patient_id  uuid not null unique,
  appointment_id          uuid not null references public.appointments (id) on delete cascade,
  patient_id              uuid not null references public.patients (id) on delete restrict,
  status                  text not null default 'pending'
                          check (status in ('present', 'absent', 'cancelled', 'rescheduled', 'pending')),
  remarks                 text,
  marked_at               timestamptz,
  marked_by_staff         text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint fk_attendance_member
    foreign key (appointment_patient_id, appointment_id, patient_id)
    references public.appointment_patients (id, appointment_id, patient_id)
    on delete cascade
);

create index ix_attendance_appointment on public.attendance (appointment_id);
create index ix_attendance_patient on public.attendance (patient_id);
create index ix_attendance_status on public.attendance (status);

create trigger trg_attendance_updated_at
  before update on public.attendance
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 6. therapy_planning — one shared plan per appointment.
-- Per-patient notes/response live in appointment_patients.
-- ---------------------------------------------------------------------
create table public.therapy_planning (
  id                     uuid primary key default gen_random_uuid(),
  appointment_id         uuid not null unique references public.appointments (id) on delete cascade,
  main_focus             text,
  session_objectives     text,
  planned_activities     text,
  intervention_notes     text,
  patient_response       text,
  recommendations        text,
  next_appointment_plan  text,
  next_appointment_date  date,
  updated_by_staff       text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create trigger trg_therapy_planning_updated_at
  before update on public.therapy_planning
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 7. audit_logs — written only by SECURITY DEFINER triggers
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id              uuid primary key default gen_random_uuid(),
  table_name      text not null,
  record_id       uuid,
  action          text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  staff_name      text,
  actor_user_id   uuid,
  actor_email     text,
  changed_fields  text[],
  reason          text,
  old_data        jsonb,
  new_data        jsonb,
  created_at      timestamptz not null default now()
);

create index ix_audit_logs_record on public.audit_logs (table_name, record_id);
create index ix_audit_logs_created on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------
-- 9. settings — key/value configuration (operating hours, durations…)
-- ---------------------------------------------------------------------
create table public.settings (
  id                uuid primary key default gen_random_uuid(),
  key               text not null unique check (key ~ '^[a-z_]{2,60}$'),
  value             jsonb not null,
  description       text,
  updated_by_staff  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger trg_settings_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();

-- >>> 20261127000002_functions_triggers.sql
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

-- >>> 20261127000003_rls_policies.sql
-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- Migration 003: Row Level Security & privileges
--
-- Principles
--  * RLS is ENABLED on every table. There are NO policies for the
--    `anon` role, so unauthenticated requests see nothing.
--  * Being signed in is not enough: the user must also be listed in
--    public.authorised_users (checked by public.is_authorised()).
--  * Patients cannot be deleted from the app (use status instead).
--  * audit_logs is read-only for users; rows are written by triggers.
-- =====================================================================

-- Remove default broad privileges first.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke all on sequences from anon;

revoke all on all tables in schema public from authenticated;

-- Table privileges for signed-in users (RLS narrows them further).
grant select on public.authorised_users to authenticated;
grant select, update on public.disciplines to authenticated;
grant select, insert, update on public.staff_attribution to authenticated;
grant select, insert, update on public.patients to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.appointment_patients to authenticated;
grant select, update on public.attendance to authenticated;
grant select, insert, update on public.therapy_planning to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert, update on public.settings to authenticated;
grant select on public.v_attendance_detail to authenticated;
grant usage on sequence public.appointment_code_seq to authenticated;

-- The attendance insert happens inside a trigger running as the caller.
grant insert on public.attendance to authenticated;

-- Enable RLS everywhere.
alter table public.authorised_users     enable row level security;
alter table public.disciplines          enable row level security;
alter table public.staff_attribution    enable row level security;
alter table public.patients             enable row level security;
alter table public.appointments         enable row level security;
alter table public.appointment_patients enable row level security;
alter table public.attendance           enable row level security;
alter table public.therapy_planning     enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.settings             enable row level security;

-- authorised_users: a user may only see their own row (used by the app
-- to tell an authenticated-but-unauthorised user why access is denied).
create policy authorised_users_select_own on public.authorised_users
  for select to authenticated
  using (user_id = auth.uid());

-- disciplines
create policy disciplines_select on public.disciplines
  for select to authenticated using (public.is_authorised());
create policy disciplines_update on public.disciplines
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- staff_attribution
create policy staff_select on public.staff_attribution
  for select to authenticated using (public.is_authorised());
create policy staff_insert on public.staff_attribution
  for insert to authenticated with check (public.is_authorised());
create policy staff_update on public.staff_attribution
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- patients (no delete policy: deleting patients is not allowed from the app)
create policy patients_select on public.patients
  for select to authenticated using (public.is_authorised());
create policy patients_insert on public.patients
  for insert to authenticated with check (public.is_authorised());
create policy patients_update on public.patients
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- appointments
create policy appointments_select on public.appointments
  for select to authenticated using (public.is_authorised());
create policy appointments_insert on public.appointments
  for insert to authenticated with check (public.is_authorised());
create policy appointments_update on public.appointments
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());
create policy appointments_delete on public.appointments
  for delete to authenticated using (public.is_authorised());

-- appointment_patients
create policy appointment_patients_select on public.appointment_patients
  for select to authenticated using (public.is_authorised());
create policy appointment_patients_insert on public.appointment_patients
  for insert to authenticated with check (public.is_authorised());
create policy appointment_patients_update on public.appointment_patients
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());
create policy appointment_patients_delete on public.appointment_patients
  for delete to authenticated using (public.is_authorised());

-- attendance (rows are created by trigger; deleted only by cascade)
create policy attendance_select on public.attendance
  for select to authenticated using (public.is_authorised());
create policy attendance_insert on public.attendance
  for insert to authenticated with check (public.is_authorised());
create policy attendance_update on public.attendance
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- therapy_planning
create policy therapy_planning_select on public.therapy_planning
  for select to authenticated using (public.is_authorised());
create policy therapy_planning_insert on public.therapy_planning
  for insert to authenticated with check (public.is_authorised());
create policy therapy_planning_update on public.therapy_planning
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- audit_logs: read-only
create policy audit_logs_select on public.audit_logs
  for select to authenticated using (public.is_authorised());

-- settings
create policy settings_select on public.settings
  for select to authenticated using (public.is_authorised());
create policy settings_insert on public.settings
  for insert to authenticated with check (public.is_authorised());
create policy settings_update on public.settings
  for update to authenticated using (public.is_authorised()) with check (public.is_authorised());

-- >>> 20261127000004_reference_data.sql
-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- Migration 004: reference data (required) — the seven OT disciplines
-- and default settings. Contains NO patient data.
-- =====================================================================

insert into public.disciplines (code, name_en, name_ms, description, color, icon, sort_order) values
  ('PEDIATRIC',      'Pediatric',      'Pediatrik',             'Paediatric occupational therapy',              '#257de0', 'Baby',        1),
  ('PSYCHIATRIC',    'Psychiatric',    'Psikiatrik',            'Mental health occupational therapy',           '#f47230', 'Brain',       2),
  ('ORTHOPAEDIC',    'Orthopaedic',    'Ortho',                 'Orthopaedic and hand therapy',                 '#00b894', 'Bone',        3),
  ('MEDICAL',        'Medical',        'Medikal',               'Medical / neurological rehabilitation',        '#f2a600', 'Stethoscope', 4),
  ('SURGICAL',       'Surgical',       'Surgical',              'Post-surgical rehabilitation',                 '#ee7fac', 'Scissors',    5),
  ('RETURN_TO_WORK', 'Return to Work', 'Kembali Bekerja',       'Vocational Rehabilitation',                    '#008a17', 'Briefcase',   6),
  ('RETURN_TO_DRIVE','Return to Drive','Kembali Memandu',       'Driving Rehabilitation',                       '#6a4ce2', 'Car',         7)
on conflict (code) do nothing;

insert into public.settings (key, value, description) values
  ('operating_hours',       '{"start":"08:00","end":"17:00"}',                       'Daily clinic operating hours (Asia/Kuching)'),
  ('working_days',          '[1,2,3,4,5]',                                            'ISO weekdays the unit operates (1 = Monday)'),
  ('slot_minutes',          '30',                                                     'Time-slot granularity in the daily schedule'),
  ('default_duration',      '{"individual":45,"group":60}',                          'Default appointment duration in minutes'),
  ('unit_name',             '"OCCUPATIONAL THERAPY UNIT"',                           'Department name printed on reports'),
  ('hospital_name',         '"HOSPITAL MIRI"',                                       'Hospital name printed on reports')
on conflict (key) do nothing;
