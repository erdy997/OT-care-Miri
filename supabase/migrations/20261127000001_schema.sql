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
