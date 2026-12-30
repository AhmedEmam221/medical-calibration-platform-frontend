# MedCalibrate frontend handoff

Run npm commands at the Git root alongside package.json. See README.md for accounts and the walkthrough.

## Weekly planning

- src/components/Planner.tsx, Week.tsx and Instrument.tsx implement the admin and customer overviews. The header in src/layouts/AppLayout.tsx offers role-specific shortcuts and a full navigation dialog. AuthLayout, src/styles/app.css and planner.css share the palette.
- src/hooks/useWeek.ts and src/utils/planner.ts use Monday–Sunday date-only ranges. /admin and /admin/schedule fetch every page with scheduled_from and scheduled_to. They exclude cancelled appointments and undated requests. Open /admin/requests to find unscheduled work.
- Days count visits or non-retired equipment due on the date. Status totals use the date scope and search. A request can have multiple report stages. The default selection favors urgent visits awaiting assignment. The schedule retains the original request actions.
- /app loads every page of the customer's equipment. The current week defaults to all dates. Other weeks and selected dates narrow the list. Today restores the date scope. The selected equipment and branch pass into the request form, which validates the selection against the loaded choices. Equipment history opens via #history.
- src/hooks/useQuery.ts hides prior results when a query key changes. The signed-in user keys the route content. The shared modal uses native dialog focus handling. The existing Strict Mode save and logout regressions remain covered.

## Checks

- Baseline 47 tests. Final typecheck and lint clean, all 54 Vitest tests passed, production build passed with demo disabled. Vite still flags the main chunk at about 550 kB. React Router emits future-flag notices in tests.
- Chrome demo route smoke checks covered staff and customer pages, engineer report creation/editing, reviews, lists, forms, role changes, 404s, pagination, history, link navigation, keyboard focus and Escape. Checked week navigation in both directions, daily filters, rescheduling, and mobile selection. Captured both overviews, schedule, report editor and certificate at 375, 768, 1024 and 1440 px. Evidence is local outside Git.
- One-tab ECG walkthrough passed from customer selection through acknowledgement, scheduling, urgent assignment, starting work, saving, submission, technical return, revision, resubmission and both approvals. Blank return comments were blocked. Double-clicking resubmission produced one additional submission. The new due date appeared and the customer downloaded labelled DEMO HTML. The other customer could not access the equipment, request, report or certificate via lists or direct route changes.
- The customer overview loads the authorized inventory in pages of 100 before enabling complete local search and counts. Test latency on a large organization before rollout. Demo state resets on reload.

## Next live check

No isolated Laravel server was listening locally. With demo disabled and disposable test accounts, start at /login, then repeat the README journey. Verify server-side organization isolation, week range filtering with over 100 matching records and authenticated PDF downloads. Flutter integration remains untested.
