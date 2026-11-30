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
