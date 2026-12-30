# Frontend handoff

## Changes

The Vite app now lives entirely under `frontend/`. Run npm commands there.
`src/hooks/useQuery.ts` clears pending actions on settlement. The old mount flag
stayed false after Strict Mode replayed effect cleanup, leaving the draft editor
disabled. `src/app/auth.tsx` and `toast.tsx` clear prior messages at session changes.
`src/app/appFlows.test.tsx` exercises Strict Mode, the enabled save and submit
buttons after saving, and logout notification cleanup.

## Verification

- All 47 original tests passed before the move. The strengthened editor test failed
  before the fix and passed afterwards.
- Clean npm ci, typecheck, lint, 47 tests and production build passed with demo
  disabled for the build. React Router future flags and the Vite bundle size
  advisory remain. npm was run from a temporary tool directory on this host.
- Chrome demo in one tab took ECG request CR-2026-00012 through acknowledgement,
  scheduling, assignment, field start, draft save, submission, both reviews and
  certificate CERT-2026-00003. Both return forms rejected blank comments.
  Checked updated dates, customer status and the labelled DEMO HTML download.
- Delta lists excluded the Nile Care records. Direct client-side navigation to
  equipment 5, request 12, report 8 and certificate 3 was denied. Rechecked rapid
  account switching after clearing notifications. Checked keyboard sign-in and
  page widths of 375, 768 and 1440 on equipment, editor and certificate screens.
- Compared the supplied v1 contract to workflow routes. Laravel and Flutter were
  not exercised. Demo IDs reset on reload.

## Next check

With a test Laravel instance and demo mode off, sign in at `/login`, create a
request at `/app/requests/new`, and repeat the README walkthrough. Verify the
second customer receives a denial from the API and the issued file is a PDF.
