# OT CARE – Test Results

Run date: 27 November 2026 · Node.js 22 · PostgreSQL 16 · Chromium (Playwright)

All results below come from commands actually executed on this code. Nothing was run against a hosted Supabase project (no credentials were available), so the post-deployment acceptance test in `DEPLOYMENT_CHECKLIST.md` still has to be done.

## Summary

| Command | Result |
|---|---|
| `npm install` | OK — `found 0 vulnerabilities` (npm audit) |
| `npm run build` | OK — `tsc -b` strict type-check passes, Vite production build completes |
| `npm test` | **49 / 49 passed** (5 test files) |
| `npm run test:db` | **26 checks passed**, `✔ database tests passed` |
| UI smoke check (Chromium, desktop 1440 px + iPhone 13) | All 8 sidebar pages, appointment detail, calendar day/week/month and the new-appointment dialog rendered with **0 page errors / 0 console errors**; no horizontal scrolling on the phone viewport (scroll width 390 px = viewport); PDF and Excel downloads triggered from the Reports page produced valid files |

The UI smoke check served the production build and answered the Supabase API calls with rows exported from the local PostgreSQL database after migrations + fictional seed. It verifies rendering, navigation and downloads, not the real Supabase network layer.

## Requirement coverage

| Area (brief §16) | How it was tested |
|---|---|
| Patient registration, validation | `utils.test` (validatePatient, validateIC), DB check constraint test |
| Patient search | Search query builder exercised in UI smoke check; IC normalisation unit-tested |
| Duplicate detection | `utils.test` (findPossibleDuplicates) + DB unique index test (`180412000011` vs `180412-00-0011`) |
| Appointment creation / editing / cancellation | DB T3 (RPC create, cancel → attendance cancelled, restore), `services.test` |
| Individual vs group | component test + DB test (individual rejects 2 patients) |
| **Maximum four patients** | component test (Add hidden at 4/4, one RPC with 4 ids), validation unit test, DB trigger test (5th insert → `GROUP_LIMIT`), RPC with 5 ids rejected |
| **Separate group attendance** | DB T3 (4 attendance rows, marking one leaves the others pending), Excel test (one row per member) |
| Discipline filtering / stats | `utils.test` dashboard statistics (per-discipline separation) |
| Daily / weekly / monthly schedule | calendar layout unit test, PDF schedule tests, UI smoke screenshots |
| Overlap detection | 3 unit tests + component test (warning shown, nothing saved until "Save anyway") |
| Therapy planning | DB T3 (plan created with appointment, carried over on reschedule) |
| PDF download | 7 report kinds + patient history built and inspected (heading, period, timestamp, page numbers, masked IC, BM headings); download verified in Chromium |
| Excel download | 5 workbooks round-tripped (sheets, headers, date/time formats, autofilter, % format) |
| Dashboard calculations | attendance-rate method (excludes cancelled/rescheduled/pending), per-discipline and monthly trend tests |
| Database persistence | DB tests run real INSERT/UPDATE/DELETE through RLS as the `authenticated` role |
| Authentication / RLS | DB T1 (anon denied), T2 (signed-in but not authorised sees 0 rows, cannot insert or call RPCs), T3 (patient delete denied, audit log read-only) |
| Audit | DB T3 (removal and deletion audited with staff, reason and user id) |
| Responsive mobile | UI smoke check on iPhone 13 viewport |
| Timezone | `utils.test`: 17:30 UTC on 29 Nov = 30 Nov 01:30 Asia/Kuching |

## Defects found and fixed during testing

1. Excel: sheet name "History" is reserved by Excel → renamed "Appointment history".
2. Discipline colours failed the colour-blind separation check (blue/violet too close) → replaced with a validated 7-colour palette; badge text now uses standard text colour for contrast.
3. Appointment / patient dialogs could reset typed values if the parent re-rendered → dialogs now reset only when opened.
4. Moderate/critical advisories in `react-router` 6 and `vitest` 3, and `uuid` via ExcelJS → upgraded / overridden; `npm audit` now reports 0.

## Vitest — 49 tests

```
✓ src/test/utils.test.ts > time (Asia/Kuching) > uses Kuching date regardless of UTC date
✓ utils.test.ts > time (Asia/Kuching) > does calendar arithmetic
✓ utils.test.ts > time (Asia/Kuching) > formats and slots times
✓ utils.test.ts > patient utilities > masks IC numbers for listings
✓ utils.test.ts > patient utilities > normalises and validates IC
✓ utils.test.ts > patient utilities > derives DOB and gender from MyKad
✓ utils.test.ts > patient utilities > detects duplicate patients
✓ utils.test.ts > patient utilities > validates required patient fields
✓ utils.test.ts > attendance rate > excludes cancelled, rescheduled and pending from the denominator
✓ utils.test.ts > attendance rate > returns null (not 0%) when nothing is recorded
✓ utils.test.ts > overlap detection > treats back-to-back slots as non-overlapping
✓ utils.test.ts > overlap detection > flags same therapist and same patient, ignores cancelled and other dates
✓ utils.test.ts > overlap detection > reports a plain time clash as informational and skips itself when editing
✓ utils.test.ts > appointment validation – group maximum of four > accepts 1–4 patients in a group and rejects 5
✓ utils.test.ts > appointment validation – group maximum of four > requires exactly one patient for individual
✓ utils.test.ts > appointment validation – group maximum of four > rejects duplicates and bad times
✓ utils.test.ts > appointment validation – group maximum of four > canAddPatient enforces capacity
✓ utils.test.ts > dashboard statistics > separates disciplines and counts each group member
✓ utils.test.ts > dashboard statistics > builds monthly trends
✓ utils.test.ts > calendar layout > places overlapping appointments side by side
✓ utils.test.ts > friendly errors > maps database errors without leaking details
✓ reports.test.ts > PDF reports > builds daily_schedule with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds weekly_schedule with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds monthly_schedule with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds monthly_attendance with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds discipline with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds absent_list with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > builds group with hospital heading, period and page numbers
✓ reports.test.ts > PDF reports > masks IC numbers by default and shows them only when asked
✓ reports.test.ts > PDF reports > lists only absent patients in the absent list
✓ reports.test.ts > PDF reports > produces Bahasa Melayu headings
✓ reports.test.ts > PDF reports > builds a patient history PDF
✓ reports.test.ts > PDF reports > sanitises characters standard PDF fonts cannot show
✓ reports.test.ts > Excel reports > appointment list has a summary sheet, headers, date/time formats and an autofilter
✓ reports.test.ts > Excel reports > attendance sheet has one row per patient (group members separate)
✓ reports.test.ts > Excel reports > discipline summary covers all seven disciplines with a percentage rate
✓ reports.test.ts > Excel reports > monthly statistics cover every month in the range
✓ reports.test.ts > Excel reports > patient history workbook
✓ reports.test.ts > Excel reports > file names are safe
✓ services.test.ts > appointment service > creates appointment + members + plan in one RPC (atomic)
✓ services.test.ts > appointment service > surfaces database errors (e.g. group limit) to the caller
✓ services.test.ts > appointment service > reschedule and delete pass staff name and reason for the audit log
✓ services.test.ts > appointment service > normalises PostgREST embeds (array or object) and keeps member order
✓ app.test.tsx > App without Supabase configuration > shows the configuration screen and never renders patient data
✓ components.test.tsx > AppointmentForm – group appointment > adds up to four patients, then hides Add patient, and saves ONE appointment with four members
✓ components.test.tsx > AppointmentForm – group appointment > an individual appointment accepts only one patient
✓ components.test.tsx > AppointmentForm – group appointment > warns about an overlap and does not save until the user confirms
✓ components.test.tsx > AppointmentForm – group appointment > shows validation errors instead of saving an empty form
✓ components.test.tsx > AttendanceButtons > one click changes status and the current status is pressed
```

## Database tests (`npm run test:db`)

```
T1 ok: anon denied on patients
T1 ok: anon denied on v_attendance_detail
T2 ok: unauthorised insert rejected
T2 ok: unauthorised RPC rejected
T2 ok: unauthorised user sees 0 rows
T3 ok: group appointment with 4 patients + 4 attendance rows
T3 ok: 5th patient rejected (GROUP_LIMIT: A group appointment can have at most 4 patients.)
T3 ok: RPC rejects 5 patients
T3 ok: individual rejects 2 patients
T3 ok: duplicate member rejected
T3 ok: separate attendance per group member, timestamp stamped
T3 ok: group->individual blocked with >1 member
T3 ok: remove member keeps patient, audited
T3 ok: cannot mark present on cancelled appointment
T3 ok: cancel / restore sync attendance
T3 ok: reschedule creates linked appointment
T3 ok: delete requires reason
T3 ok: delete audited with staff, reason and actor
T3 ok: invalid IC format rejected
T3 ok: duplicate IC rejected
T3 ok: end before start rejected
T3 ok: patient delete denied
T3 ok: audit_logs write denied
T3 ok: audit_logs delete denied
T3 ok: v_attendance_detail returns 35 rows
T4 ok: seed attendance present=16 absent=6 cancelled=2
✔ database tests passed
```

## Screenshots (fictional demo data)

`docs/screenshots/` — dashboard, group appointment detail, calendar week / month, new appointment dialog, attendance, reports, phone dashboard.
