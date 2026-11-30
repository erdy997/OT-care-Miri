# OT CARE – Security Checklist

Tick each item before the system holds real patient data. Items marked **(built in)** are already implemented in this code base; the rest are configuration or organisational steps for Hospital Miri.

## Access control
- [x] Supabase Auth email + password login, logout and persistent session handling **(built in)**
- [x] Row Level Security enabled on all 10 tables **(built in, tested by `npm run test:db`)**
- [x] No privileges or policies for the `anon` role — unauthenticated requests get "permission denied" **(built in, tested)**
- [x] Signed-in users must also be listed in `authorised_users`; anyone else sees zero rows **(built in, tested)**
- [x] No public read/write policies anywhere **(built in)**
- [ ] "Allow new users to sign up" is **disabled** in Supabase Auth
- [ ] Shared unit account uses a long, unique password stored in the hospital password manager
- [ ] Password rotation schedule agreed (e.g. every 90 days and whenever staff leave the unit)
- [ ] Session inactivity timeout configured in Supabase (recommended ≤ 8 h)
- [ ] Staff told to log out on shared computers

## Data protection
- [x] IC numbers masked in lists and reports by default **(built in)**
- [x] Patients cannot be deleted from the app; status is used instead **(built in, tested)**
- [x] Duplicate IC / hospital number rejected by the database **(built in, tested)**
- [x] Input validation in the UI and database check constraints **(built in)**
- [x] Error messages are mapped to friendly text; raw SQL errors are not shown **(built in, tested)**
- [x] PDF/Excel exports carry a confidentiality notice; `.gitignore` blocks `*.pdf`, `*.xlsx` **(built in)**
- [x] `robots: noindex, nofollow` on the web page **(built in)**
- [ ] Hospital ICT has approved the Supabase region (data residency) and the hosting location
- [ ] Policy agreed for where downloaded reports may be stored

## Secrets & source code
- [x] Only the public anon key is used in the browser; no service-role key in the project **(built in)**
- [x] `.env*` files excluded by `.gitignore`; `.env.example` contains placeholders only **(built in)**
- [x] Seed data is 100 % fictional (IC place-of-birth code `00` is never issued) **(built in)**
- [ ] GitHub secrets `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` set; nothing else stored in GitHub
- [ ] GitHub account(s) with write access use two-factor authentication
- [ ] Supabase dashboard accounts use two-factor authentication and are limited to named administrators

## Audit & accountability
- [x] Insert / update / delete on all clinical tables logged to `audit_logs` (changed fields, staff name, reason, user id, email, time) **(built in, tested)**
- [x] Audit log is read-only for application users **(built in, tested)**
- [x] Delete and cancel require a reason; staff name required for changes **(built in)**
- [ ] Management accepts the **shared-login limitation**: the recorded staff name is self-declared and not proof of identity. If formal accountability is required, create individual accounts (supported without schema changes — see README §4)

## Availability & recovery
- [ ] Supabase daily backups confirmed (Pro plan) and PITR enabled if required
- [ ] Scheduled encrypted `pg_dump` to hospital-approved storage
- [ ] Restore test performed and documented
- [ ] Contact person for Supabase / GitHub outages named

## Approval
- [ ] Reviewed by Hospital Miri ICT
- [ ] Approved by hospital management / OT Unit head
- [ ] Until both are ticked, treat OT CARE as a **pre-production** system
