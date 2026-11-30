# OT CARE – Hospital Miri

**Occupational Therapy Appointment, Attendance & Management System**
Unit Terapi Carakerja, Hospital Miri, Sarawak · Bahasa Melayu / English · Asia/Kuching

> **Status: pre-production.** This system must be reviewed and approved by Hospital Miri ICT and hospital management before it holds real patient data. No legal or institutional compliance (e.g. PDPA 2010, MOH ICT policy) is claimed.

> **Demo mode.** A browser-only demo with fictional data exists for local testing only (`VITE_DEMO_MODE=true npm run dev`, or `npm run build:demo` for a single offline file; login `demo@otcare.demo` / `demo1234`). The GitHub Pages workflow always builds the live Supabase app with demo mode off, and fails if the Supabase secrets are missing.

> **Clinic link (no sign-in screen).** Settings → *Clinic link* turns the unit password into a bookmarkable link that signs staff in automatically and keeps them signed in on that device. The password travels only in the URL fragment (never sent to any server) and is removed from the address bar on load. Database security is unchanged. Anyone with the link can open the system, so share it privately; change the unit password in Supabase to cancel every link.

---

## 1. What it does

| Module | Highlights |
|---|---|
| **Dashboard** (landing page) | Appointments today, total patients, individual / group, present / absent / pending, attendance rate, **seven discipline cards**, 4 charts (by discipline, attendance by discipline, 6-month trend, individual vs group), today's schedule. Everything is calculated from database rows. |
| **Appointments** | Create, edit, cancel (with reason), reschedule (creates a linked new appointment), mark completed, restore, delete (reason + audit). Search and filter by date range, discipline, type, therapist, attendance and status. |
| **Group appointments** | One appointment holds **up to 4 patients** (enforced in the UI, the RPC and a database trigger with row locking). Each member has their own attendance, notes and response; the therapy plan is shared. Removing a member never deletes the patient. |
| **Calendar** | Day, week and month views organised by time, configurable operating hours / slot size, click an empty slot to book, overlapping sessions shown side by side. |
| **Overlap detection** | Before saving, the app warns about the same therapist, the same patient, or any other session in the same slot. Nothing is saved until the user presses **Save anyway**. |
| **Patients** | Register / edit, search by name, IC or hospital number, masked IC in lists (reveal on the profile), duplicate prevention (IC and hospital no. are unique in the database; name + DOB / name + phone give warnings), profile with appointment, attendance and therapy-planning history. |
| **Attendance** | One-click Present / Absent / Pending per patient, server-side timestamp + staff name, daily register, monthly summary per discipline, absent-patient list. |
| **Therapy planning** | Main focus, objectives, planned activities, intervention notes, patient response, recommendations, next-appointment plan and date. |
| **Disciplines** | Pediatric, Psychiatric, Orthopaedic, Medical, Surgical, Return to Work (Vocational Rehabilitation), Return to Drive (Driving Rehabilitation) — each with colour, icon, own statistics, upcoming list, absences and reports. |
| **Reports** | 8 PDF and 5 Excel reports (see §6) with filters for dates, discipline, type, attendance status and therapist. |
| **Settings** | Operating hours, working days, slot size, default durations, staff-name list, recent audit log, shared-login notice. |

### Attendance rate — calculation method

```
Attendance rate = Present ÷ (Present + Absent) × 100
```

* **Excluded from the denominator:** Cancelled, Rescheduled, and Pending (not yet recorded, e.g. future sessions).
* Each patient in a group appointment has their own attendance record, so each member counts separately.
* When nothing has been recorded the rate is shown as "—", never as 0 %.
* Appointment counts on the dashboard exclude cancelled and rescheduled appointments (a rescheduled appointment is counted once, at its new time).

---

## 2. Architecture

```
 Browser (React SPA, GitHub Pages)                 Supabase (hosted)
 ┌───────────────────────────────┐   HTTPS   ┌──────────────────────────────────┐
 │ pages/ → components/          │──────────▶│ Auth (email + password, sessions) │
 │ hooks/ (auth, app data, i18n) │  anon key │ PostgREST API                     │
 │ services/ (Supabase calls,    │  + user   │ PostgreSQL 15+                    │
 │   PDF / Excel builders)       │   JWT     │  • 9 tables + authorised_users    │
 │ utils/ (pure logic, tested)   │           │  • RLS on every table             │
 └───────────────────────────────┘           │  • triggers: max 4, attendance,   │
                                             │    audit log, timestamps          │
   PDF (jsPDF) and Excel (ExcelJS)           │  • RPCs: create / reschedule /    │
   are generated in the browser.             │    delete / remove member         │
                                             └──────────────────────────────────┘
```

* **Frontend:** React 18, Vite 6, TypeScript (strict), Tailwind CSS, React Router (HashRouter for GitHub Pages), Recharts, jsPDF + jspdf-autotable, ExcelJS, lucide-react icons.
* **Backend:** Supabase Auth + PostgreSQL + Row Level Security. Business rules live in the database so they hold even if someone calls the API directly.
* **Only the public anon key is used in the browser.** The service-role key is never needed by the app and must never be put in this project.

### Project structure

```
ot-care/
├── index.html, package.json, vite.config.ts, tailwind.config.js, tsconfig*.json
├── .env.example                 ← copy to .env.local (never commit .env files)
├── .github/workflows/
│   ├── ci.yml                   ← tests + build + database tests on every push / PR
│   └── deploy.yml               ← build with secrets and publish to GitHub Pages
├── supabase/migrations/         ← SQL migrations (run in order)
│   ├── 20261127000001_schema.sql
│   ├── 20261127000002_functions_triggers.sql
│   ├── 20261127000003_rls_policies.sql
│   └── 20261127000004_reference_data.sql   (7 disciplines + default settings)
├── database/
│   ├── setup_all.sql            ← all migrations in one file (npm run db:bundle)
│   ├── authorise_unit_account.sql
│   ├── seed/demo_fictional_data.sql   ← OPTIONAL, fictional, test projects only
│   └── tests/                   ← RLS + business-rule tests on local PostgreSQL
├── docs/                        ← security checklist, deployment checklist, test results
└── src/
    ├── main.tsx, App.tsx, index.css
    ├── pages/        Dashboard, Appointments, AppointmentDetail, Calendar, Patients,
    │                 PatientProfile, Attendance, Disciplines, Reports, Settings, Login
    ├── components/   ui/, layout/, appointments/, patients/, charts/, domain.tsx
    ├── services/     supabase calls per table + reports/ (PDF & Excel builders)
    ├── hooks/        useAuth, useAppData, useAsync, useToast
    ├── i18n/         English / Bahasa Melayu switch
    ├── lib/          supabase client
    ├── types/        domain types
    ├── utils/        time (Asia/Kuching), attendance, overlap, validation, stats, …
    └── test/         Vitest unit + component tests
```

### Database tables

`patients`, `disciplines`, `appointments`, `appointment_patients`, `attendance`, `therapy_planning`, `audit_logs`, `staff_attribution`, `settings`, plus `authorised_users` (the allow-list that RLS checks). UUID primary keys, foreign keys with explicit delete rules, `created_at` / `updated_at` on every table, check constraints and indexes. A view, `v_attendance_detail` (security invoker), feeds reports.

Key rules enforced in PostgreSQL:

* Group appointment ≤ 4 patients, individual = 1 (trigger with `FOR UPDATE` lock, so two people can't both add a 5th patient at once).
* Every member gets exactly one attendance row automatically; attendance is linked to its member with a composite foreign key so it can't point at the wrong patient or appointment.
* Cancelling or rescheduling an appointment updates every member's attendance; Present/Absent cannot be recorded on a cancelled appointment.
* Duplicate IC numbers are rejected (normalised: `180412-00-0011` = `180412000011`); hospital numbers are unique.
* Patients cannot be deleted from the app (`ON DELETE RESTRICT` + no delete policy); use the status field.
* Every insert / update / delete on clinical tables is written to `audit_logs` with changed fields, staff name, reason, user id and email. Users can read but never change the audit log.

---

## 3. Installation and deployment, step by step

### Step 1 — Download the project
Unzip `ot-care-hospital-miri.zip` (or clone the repository). Install **Node.js 20 or 22**. Then:
```bash
cd ot-care
npm install
```

### Step 2 — Create a Supabase project
1. Sign in at <https://supabase.com> → **New project**.
2. Choose the **Singapore (ap-southeast-1)** region (closest to Sarawak). Confirm with Hospital Miri ICT whether hosting patient data outside Malaysia is permitted before using real data.
3. Use a strong database password and store it in the hospital's password manager.

### Step 3 — Configure the database
Open **SQL Editor** in the Supabase dashboard.

### Step 4 — Run the SQL migrations
Either paste `database/setup_all.sql` and press **Run**, or run the four files in `supabase/migrations/` in name order. (With the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)

Optional, **test projects only**: run `database/seed/demo_fictional_data.sql` to load 12 fictional patients and sample appointments. Never run it in the production project.

### Step 5 — Configure authentication
1. **Authentication → Providers → Email:** keep Email enabled. **Turn OFF "Allow new users to sign up"** so nobody can create their own account.
2. **Authentication → Users → Add user → Create new user:** create the shared unit account (e.g. a unit mailbox), tick *Auto confirm*, and set a long password (16+ characters).
3. In **SQL Editor**, open `database/authorise_unit_account.sql`, replace the email, and run it. Until this is done the account can sign in but sees no data.
4. **Authentication → URL configuration:** set *Site URL* to your deployed address (e.g. `https://<github-user>.github.io/<repo>/`).
5. Recommended: **Authentication → Sessions** — set an inactivity timeout (e.g. 8 hours) suited to a shared clinic computer.

### Step 6 — Configure environment variables
From **Project Settings → API** copy the *Project URL* and the *anon public* key.
```bash
cp .env.example .env.local
# edit .env.local:
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...   # the anon key — NOT the service_role key
```
Run locally with `npm run dev` and open the printed address. Without these values the app shows a "not configured" screen.

### Step 7 — Create a GitHub repository
Create a **private** repository (e.g. `ot-care`). GitHub Pages from a private repository needs a paid GitHub plan; with a free plan the repository must be public — that is acceptable only because the repository holds source code and no data or secrets.

### Step 8 — Upload the project files
```bash
git init && git add . && git commit -m "OT CARE initial version"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```
`.gitignore` already excludes `.env*`, `node_modules`, `dist`, and any `.pdf` / `.xlsx` exports.

### Step 9 — Configure GitHub Secrets
Repository → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | anon public key |

Optional repository **variable** `VITE_BASE_PATH` — only if you use a custom domain (set it to `/`). By default the workflow uses `/<repo-name>/`.

### Step 10 — Run GitHub Actions
Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**. Then push to `main` or open **Actions → Deploy to GitHub Pages → Run workflow**. `ci.yml` runs the unit tests, the build and the database tests on every push and pull request.

### Step 11 — Publish the application
When the deploy job finishes, the site is at `https://<user>.github.io/<repo>/` (shown in the job summary). Put this address into Supabase *Site URL* (Step 5.4).

### Step 12 — Test the deployed application
Work through `docs/DEPLOYMENT_CHECKLIST.md` → "Acceptance test". It covers login, a group appointment with 4 patients, separate attendance, overlap warning, reports, logout and the RLS check.

### Hosting alternatives
GitHub Pages serves a static site that anyone can *load*; patient data is still protected by Supabase Auth and RLS. If Hospital Miri ICT requires the application itself to be reachable only from the hospital network, build with `npm run build` and serve the `dist/` folder from an internal web server (IIS / Nginx / Apache) or a provider ICT approves (e.g. Cloudflare Pages with Cloudflare Access, Netlify, Vercel). Set `VITE_BASE_PATH=/` (or the sub-path) at build time.

---

## 4. Security summary

See **`docs/SECURITY_CHECKLIST.md`** for the full checklist.

* RLS is enabled on every table. The `anon` role has no privileges at all; signed-in users must also be in `authorised_users`.
* No public read/write policies exist. Patients cannot be deleted; the audit log is read-only.
* Only the anon key is shipped to the browser; there is no service-role key anywhere in the project.
* Inputs are validated in the browser **and** by database constraints. Database errors are converted into friendly messages; raw SQL details are not shown.
* IC numbers are masked in lists and reports unless a user deliberately reveals them.
* Pages are marked `noindex`; report files carry a confidentiality footer.

### Shared login — limitations (please read)
The unit uses **one shared account**. The database can only prove that "the unit account" made a change. The staff name recorded with each change is typed by the user and **cannot be verified**, so it is not proof of who acted. A leaked password exposes all records until it is changed, and you cannot revoke access for one person without changing it for everyone.

**Recommendation:** if formal staff-level accountability is required, move to individual accounts. No redesign is needed: create one Supabase user per staff member, add each to `authorised_users` (role `therapist` / `admin`), and link it in `staff_attribution.auth_user_id`. The audit log already records `actor_user_id` and `actor_email`.

### Backups
Supabase Pro includes daily backups (7 days); enable **Point-in-Time Recovery** if the hospital's retention policy requires it. Also take a scheduled encrypted `pg_dump` to hospital-approved storage, and test a restore at least every quarter. Never store dumps or report exports in GitHub.

---

## 5. Testing

```bash
npm install
npm run build        # TypeScript check + production build
npm test             # 49 Vitest unit / component / report tests
npm run test:db      # migrations + RLS + business rules on a throw-away local PostgreSQL 15+
```
Results from the last run are in **`docs/TEST_RESULTS.md`**.

---

## 6. Reports

| PDF | Excel |
|---|---|
| Daily appointment schedule | Full appointment list |
| Weekly appointment schedule | Attendance records |
| Monthly appointment schedule | Discipline summary |
| Monthly attendance report | Monthly statistics |
| Discipline performance report | Patient appointment history |
| Patient attendance history | |
| Absent patient list | |
| Group appointment report | |

PDFs: A4, heading **HOSPITAL MIRI / OCCUPATIONAL THERAPY UNIT**, report title, reporting period, filters, generated timestamp (Asia/Kuching), page numbers ("Page x of y") and a confidentiality footer. No logos or official seals are included.
Excel: a *Summary* sheet first, then data sheets with named columns, real date / time cells (`dd/mm/yyyy`, `hh:mm`), percentages, frozen header row, autofilter and column widths.

---

## 7. Configuration reference

| Where | Setting |
|---|---|
| `.env.local` / GitHub secrets | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BASE_PATH` |
| App → Settings | operating hours, working days, slot size, default individual / group durations, staff names |
| `settings` table | `hospital_name`, `unit_name` (printed on reports) |
| `disciplines` table | names (EN / BM), colours, icons, order |

---

## 8. Known limitations

* The app was **not** deployed or run against a hosted Supabase project during development (no credentials were available). The SQL was executed and tested on PostgreSQL 16 with a stand-in for Supabase's `auth` schema, and the UI was exercised in Chromium against a simulated API that served data from that database. Run the Step 12 acceptance test after your first deployment.
* Shared login limits individual accountability (see §4).
* Overlap detection warns; it does not forbid double-booking, because the unit sometimes runs parallel sessions deliberately.
* No SMS / WhatsApp reminders or billing module (not in scope).
