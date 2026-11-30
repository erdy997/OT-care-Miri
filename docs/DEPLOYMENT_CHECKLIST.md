# OT CARE – Deployment Checklist

## A. Supabase
- [ ] Project created (region agreed with ICT)
- [ ] `database/setup_all.sql` (or the 4 migrations) ran without errors
- [ ] `select count(*) from disciplines;` returns 7
- [ ] Demo seed **not** run on the production project
- [ ] Email sign-ups disabled
- [ ] Unit account created and confirmed
- [ ] `database/authorise_unit_account.sql` run with the unit email
- [ ] Site URL set to the deployed address

## B. GitHub
- [ ] Repository created, code pushed to `main`
- [ ] Secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` added
- [ ] Settings → Pages → Source = **GitHub Actions**
- [ ] `CI` workflow green (tests, build, database tests)
- [ ] `Deploy to GitHub Pages` workflow green; site URL noted

## C. Acceptance test on the deployed site
1. [ ] Open the site in a private window → login page appears (no data visible)
2. [ ] Wrong password → "Incorrect email or password"
3. [ ] Correct login → staff-name prompt → Dashboard is the landing page
4. [ ] Settings: set operating hours; add 2–3 staff names
5. [ ] Patients: register a test patient (use fictional details); try the same IC again → blocked as duplicate
6. [ ] Search the patient by name, by IC and by hospital number
7. [ ] Appointments → New → **Group**, add 4 patients → "Add patient" disappears at 4/4 → save
8. [ ] Open the appointment: mark A Present, B Present, C Absent, D Present → each saved separately; refresh the browser → values persist
9. [ ] Create another appointment at an overlapping time with the same therapist → warning appears, nothing saved until "Save anyway"
10. [ ] Calendar: day / week / month views show the sessions in the right time slots
11. [ ] Filter appointments by discipline → only that discipline appears
12. [ ] Reschedule an appointment → original marked Rescheduled, new linked appointment created
13. [ ] Cancel an appointment (with reason) → all members show Cancelled
14. [ ] Remove a patient from a group → patient still exists in Patients
15. [ ] Delete a test appointment (with reason) → Settings → audit log shows DELETE with staff name and reason
16. [ ] Reports: download each PDF and Excel report; check heading, period, page numbers, masked IC
17. [ ] Dashboard figures match the records you created (present / absent / rate)
18. [ ] Phone check: open the site on a phone, use the menu, mark attendance
19. [ ] Log out → back to login; browser Back button does not show data
20. [ ] RLS check (SQL Editor, run as anon): 
       `set role anon; select * from patients;` → *permission denied*; then `reset role;`
21. [ ] Delete all test records created during acceptance (or use a separate test project)

## D. Go-live
- [ ] Security checklist complete and signed off
- [ ] Staff briefed (shared login rules, logout, staff name, reports handling)
- [ ] Backup and restore procedure documented
