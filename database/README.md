# Database

* **Migrations:** `../supabase/migrations/*.sql` (canonical, Supabase CLI compatible). `setup_all.sql` is the same SQL in one file — regenerate with `npm run db:bundle` after editing migrations.
* **Authorise the unit account:** `authorise_unit_account.sql`.
* **Fictional demo data (test projects only):** `seed/demo_fictional_data.sql`. Idempotent; it skips itself if the demo patients already exist.
* **Tests:** `npm run test:db` starts a throw-away PostgreSQL cluster, applies `tests/00_supabase_auth_mock.sql` (a minimal stand-in for Supabase's `auth` schema and roles — never run this on Supabase), every migration, the demo seed twice, and `tests/10_rules_and_rls_tests.sql`. Requires PostgreSQL 15+ binaries (`initdb`, `pg_ctl`, `psql`).

Tables: `authorised_users`, `disciplines`, `staff_attribution`, `patients`, `appointments`, `appointment_patients`, `attendance`, `therapy_planning`, `audit_logs`, `settings`. View: `v_attendance_detail`. RPCs: `create_appointment`, `reschedule_appointment`, `delete_appointment`, `remove_appointment_patient`.

Deletion rules: deleting an appointment cascades to its members, attendance and plan (and is audited); patients and disciplines are `RESTRICT` (cannot be deleted while referenced, and patients have no delete policy at all).
