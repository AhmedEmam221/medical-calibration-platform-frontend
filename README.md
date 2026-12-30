# MedCalibrate — Web Frontend

React + TypeScript front end for the Medical Device Calibration Management Platform. It provides:

- **Operations / staff workspace** (`/admin`) for administrators, customer service, technical
  reviewers, final approvers and field engineers.
- **Customer portal** (`/app`) where hospital/lab customers request calibrations, track progress
  and download issued certificates.

The app talks to the existing Laravel REST API in `../backend` (Sanctum bearer tokens). An opt-in
in-browser **demo mode** (`VITE_DEMO_MODE=true`) provides a fully interactive, clearly labelled
walkthrough without a backend.

---

## Tech stack

- Vite 6, React 18, TypeScript 5.7, React Router 6
- Handcrafted CSS design system (`src/styles/app.css`), Lucide icons
- Vitest + Testing Library + jsdom for tests
- ESLint 9 (flat config) + typescript-eslint

## Requirements

- Node.js 18+ and npm
- For live mode: the Laravel backend running locally (default `http://127.0.0.1:8000`), with its
  database migrated and seeded.

## Quick start

Run these commands from the repository root, alongside `package.json`.

```bash
npm ci
cp .env.example .env       # optional; defaults work for local development
npm run dev                # http://localhost:5173
```

In development, leaving `VITE_API_BASE_URL` unset calls `/api/v1` on the Vite dev server, which is
proxied to `http://127.0.0.1:8000` (see `vite.config.ts`).

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `/api/v1` | Base URL of the Laravel API **including** `/api/v1`. Example: `http://localhost:8000/api/v1`. |
| `VITE_DEMO_MODE` | `false` | Set to exactly `true` to enable the in-browser demo. Never enable in production. |

Both values are read at dev-server/build start (`src/config.ts`).

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start Vite dev server on port 5173 |
| `npm run build` | Type-check (`tsc --noEmit`) and produce a production build in `dist/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | `eslint .` |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Watch mode |

> On Windows PowerShell, if `npm` is blocked by execution policy, use `npm.cmd` / `npx.cmd`.

---

## Live mode (default)

1. Start the Laravel backend (`cd ../backend && php artisan serve`, or via XAMPP/Apache).
2. Start the frontend with `VITE_DEMO_MODE` unset/false.
3. Open `/admin/login` for staff or `/login` for customers.

Backend-seeded development accounts (defined by the backend seeder, **not** stored or shipped by
the frontend; password `Password123!`):

| Role | Email |
|---|---|
| Administrator | `admin@calibpro.test` |
| Customer service / Operations | `ops@calibpro.test` |
| Field engineer 1 | `engineer1@calibpro.test` |
| Field engineer 2 | `engineer2@calibpro.test` |
| Technical reviewer | `reviewer@calibpro.test` |
| Final approver | `approver@calibpro.test` |
| Customer (Cairo Medical) | `customer@cairo-med.test` |
| Customer (Alex Lab) | `customer2@alex-lab.test` |

The UI never contains these credentials; they come from the backend’s `DatabaseSeeder`.

### Authentication and session handling

- `POST /auth/login` returns a Sanctum bearer token. The token and non-sensitive user profile are
  stored in **`sessionStorage`** (`medcalibrate.auth.token`, `medcalibrate.auth.user`); passwords
  are never stored.
- On load, `AuthProvider` re-validates the token with `GET /auth/me`; an invalid token clears the
  session.
- Logout calls `POST /auth/logout` (revoking the token server-side) and clears the stored session.
- Any `401` on an authenticated request clears the session and emits an event that redirects to the
  correct login screen. `403`s are shown as permission errors and never clear the session.
- Authorization is enforced by the Laravel API (policies, role middleware and organization/engineer
  scoping). Route guards in the React router are UX only and are not a security boundary.

---

## Demo mode (opt-in)

```bash
# .env
VITE_DEMO_MODE=true
VITE_API_BASE_URL=http://localhost:8000/api/v1   # unused in demo mode
```

or for one shell: `set VITE_DEMO_MODE=true && npm run dev` (PowerShell:
`$env:VITE_DEMO_MODE="true"; npm run dev`).

Demo mode is **explicitly opt-in**, shows a persistent “Demo data” badge and a banner, and makes
no network requests. There is **no silent fallback**: if live mode cannot reach the API, the UI
shows an error state, never demo data. Mutations in demo mode follow the same validation/workflow
rules as the backend and return the same error envelopes, so failed operations still fail.

### How demo mode works

- `src/mocks/fixtures.ts` defines all fictional data centrally and seeds an in-memory store through
  the same mock workflow functions the UI calls (requests, schedule, assign, task start, reports,
  submissions, reviews, final approval, certificate issuance), keeping statuses, histories,
  notifications and audit logs internally consistent.
- `src/mocks/mockGateway.ts` implements the same `ApiGateway` interface as
  `src/services/liveGateway.ts`. `src/services/index.ts` selects the demo gateway only when
  `DEMO_MODE` is true.
- The demo store is in memory: a full page reload resets fixtures, but the tab’s session survives a
  reload because a valid `demo-token-*` token is re-registered. Tokens revoked by logout stay
  revoked for the lifetime of the page.
- Demo certificate and document downloads are clearly labelled **sample HTML files** generated in
  the browser (`*-DEMO.html`), not PDFs and not legal certificates. Live mode downloads real files
  from the API with the bearer token.

### Demo accounts

All demo accounts use the password **`Demo123!`** (displayed on the demo login screen; clicking an
account fills the form). Nothing is prefilled automatically.

| Role | Name | Email | What to try |
|---|---|---|---|
| Admin | Omar Khaled | `admin@demo.medcalibrate.test` | Full oversight, review queue (technical + final), audit log, customers, equipment |
| Customer service / Ops | Layla Mansour | `ops@demo.medcalibrate.test` | Acknowledge, schedule and assign requests; manage customers/equipment |
| Field engineer | Karim Nabil | `engineer@demo.medcalibrate.test` | Field tasks, start work, create/edit/submit reports |
| Technical reviewer | Dr. Salma Farid | `reviewer@demo.medcalibrate.test` | Claim/approve/return reports in technical review |
| Final approver | Hossam El-Din | `approver@demo.medcalibrate.test` | Approve/return technically approved reports and issue certificates |
| Customer (Nile Care Hospital) | Dr. Nadia Fahmy | `customer@demo.medcalibrate.test` | Request calibration, track status, view/download certificates. Sees only Nile Care data |
| Customer (Delta Diagnostics Center) | Tarek Shawky | `customer2@demo.medcalibrate.test` | Second isolated customer; sees only Delta Diagnostics data |

A second engineer account (`Youssef Adel`, `engineer2@demo.medcalibrate.test`, same password)
exists in fixtures and can sign in; it is intentionally not listed in the demo-account panel.

### Guided demo walkthrough

Keep the same tab open. Sign out and use the links on the sign-in screens to switch portals.
Reloading or entering a new URL in the address bar resets the in-memory demo records.

1. **Customer** (`customer@demo.medcalibrate.test`, `/login`) → **Calibration requests → New request**
   → select a branch and equipment → submit. The request starts in `NEW`.
2. **Operations** (`ops@demo.medcalibrate.test`, `/admin/login`) → open the request → **Acknowledge**
   (`UNDER_REVIEW`) → **Schedule** a future visit (`SCHEDULED`) → **Assign engineer** (Karim Nabil).
3. **Engineer** (`engineer@demo.medcalibrate.test`) → **Field tasks** → open the task → **Start field work**
   (`IN_PROGRESS`) → create a report for the equipment → fill measurements → **Save draft** →
   **Save & submit for review** (`REPORT_SUBMITTED`). This web workspace stands in for the Flutter field app.
4. **Technical reviewer** (`reviewer@demo.medcalibrate.test`) → **Review queue** → open the report →
   **Start technical review** → **Approve** or **Return for correction** (comments required).
5. **Final approver** (`approver@demo.medcalibrate.test`) → **Review queue** → open the technically
   approved report → **Approve**. The certificate is issued immediately (`CERTIFICATE_ISSUED`) and
   the equipment calibration dates update. Returning requires comments.
6. **Customer** signs back in → sees the final status and certificate under **Certificates** →
   opens/downloads the clearly marked demo sample.

You can also explore pre-seeded states in every stage, including a returned report for correction
(Karim’s task for request `CR-…` with the Benchtop Centrifuge), multi-device requests, customer
isolation between Nile Care and Delta Diagnostics, a cancelled request, notifications and audit
logs.

---

## Screens and routes

### Staff workspace (`/admin`, staff roles only)

| Route | Screen | Roles / notes |
|---|---|---|
| `/admin/login` | Staff sign in | Public; demo accounts panel only in demo mode |
| `/admin` | Overview dashboard | Admins see the weekly visit queue and expandable metrics. Engineers see Engineer Overview. Operations staff and reviewers land on their respective queues |
| `/admin/requests` | Calibration requests list | All staff (engineers see assigned requests) |
| `/admin/requests/new` | New request | Admin / customer service |
| `/admin/requests/:id` | Request detail | Acknowledge, schedule, assign engineer, cancel, start task, timeline, reports/certificates, permissions from API |
| `/admin/schedule` | Schedule | Operations view built from scheduled requests |
| `/admin/reviews` | Review queue | Technical reviewer, final approver, admin; stages and counts from `meta.stages` |
| `/admin/reports` | Reports list | All staff (engineers/others scoped by API) |
| `/admin/reports/new` | Create report draft | Admin / field engineer |
| `/admin/reports/:id` | Report detail | Measurements, standards, versions, reviews, decision panel, download certificate; actions driven by `permissions` returned by API |
| `/admin/reports/:id/edit` | Report editor | Draft editing with optimistic-lock `expected_updated_at`, validation, idempotent submission |
| `/admin/tasks` | Field tasks | Admin / field engineer |
| `/admin/tasks/:id` | Task detail | Start work, open/create reports, add equipment documents |
| `/admin/certificates`, `/admin/certificates/:id` | Certificates | Authenticated blob download |
| `/admin/customers`, `/admin/customers/:id` | Customers & branches | Admin / customer service; create/edit organizations and branches |
| `/admin/equipment`, `/admin/equipment/new`, `/admin/equipment/:id`, `/admin/equipment/:id/edit` | Equipment | Scoped by API; equipment history, documents upload/download/delete |
| `/admin/notifications` | Notifications | Unread filter, mark read / mark all read |
| `/admin/audit-logs` | Audit log | Admin only |

### Customer portal (`/app`, `customer` role only)

| Route | Screen |
|---|---|
| `/login` | Customer sign in (demo accounts panel only in demo mode) |
| `/app` | Search devices by name or serial, filter by due date, request calibration and view history. Expand the summary for visits, requests and certificates |
| `/app/branches` | Own branches |
| `/app/equipment`, `/app/equipment/:id` | Own equipment, calibration history, documents (download only) |
| `/app/requests`, `/app/requests/new`, `/app/requests/:id` | Own requests; create new request; cancel while `NEW`/`UNDER_REVIEW`; track timeline |
| `/app/reports/:id` | Customer-visible report status/details (read-only) |
| `/app/certificates`, `/app/certificates/:id` | Own certificates and download |
| `/app/notifications` | Own notifications |

The navigation menu contains all permitted routes. The header offers three shortcuts.
Below 760 px, selected records expand in the list. Back to list returns focus to the record.

The staff queue covers dated visits in the displayed Monday–Sunday week. Open all
requests to see unscheduled work. On the customer overview, Today restores the full
equipment list including overdue devices. Other weeks show devices due in that week.
Day counts cover the full dataset for each date. Status counts reflect the selected
date range and search. A multi-device request can have reports in different review queues.

---

## Project structure

```
src/
  app/          App router + guards, AuthProvider, ToastProvider
  components/   ui.tsx (design-system primitives), domain.tsx (status badges, timeline, tables, preview)
  hooks/        useQuery (abortable loading/error/reload helper)
  layouts/      AuthLayout, AppLayout (responsive shell)
  mocks/        Centralised demo fixtures + in-memory gateway mirroring the API (demo only)
  pages/        Route screens by domain (auth, admin, customer, requests, tasks, reports, certificates, equipment, shared)
  services/     apiClient (fetch, envelope, errors, downloads), gateway contract, liveGateway, session, index
  styles/       app.css
  test/         Vitest setup and helpers
  types/        api.ts — mirrors of backend resources, enums and payloads
  utils/        format, status metadata, links, window events
docs/
  api-inventory.md   Endpoint-by-endpoint inventory, permissions, validation, errors, verification
```

### Architecture notes

- **Single API entry point:** pages import `api` from `src/services`; `ApiGateway` is implemented
  by `liveGateway` and `createMockGateway`. No page calls `fetch` directly.
- **Envelope & errors:** `apiClient` unwraps `{ success, message, data, meta }`, converts failures
  into `ApiError` with `status`, `code`, `details` and `fieldErrors`, and handles `401` session
  clearing, timeouts, aborts and network errors.
- **Downloads:** authenticated requests are sent with the bearer token and saved from a Blob;
  `Content-Disposition` filenames (including RFC 5987 UTF-8) are honoured.
- **Optimistic concurrency and idempotency:** report drafts send `expected_updated_at`; submission
  sends a per-attempt `idempotency_key`; `STALE_WRITE`, `REVISION_REQUIRED`,
  `IDEMPOTENCY_KEY_REUSED`, `REPORT_LOCKED`, `REVIEW_ALREADY_IN_PROGRESS` and other `409`s are
  surfaced clearly with reload/recovery actions.
- **Server-driven permissions:** report/request action panels use `permissions` flags returned by
  the API, while the backend remains the enforcement point.
- **Multi-item requests:** reports are created per equipment item; final approval issues one
  certificate per report and the request becomes `CERTIFICATE_ISSUED` only when all its reports are
  certified.

---

## Tests and verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Current status:

- `npm run typecheck` — clean
- `npm run lint` — 0 errors, 0 warnings
- `npm test` — 4 files, 54 tests passing:
  - `src/services/apiClient.test.ts` (22): query serialization, bearer header, JSON/FormData
    bodies, envelope + error mapping, field errors, 401 session clearing (and exceptions), network
    and timeout errors, authenticated download + filename parsing.
  - `src/mocks/mockGateway.test.ts` (21): seeded fixture consistency; demo accounts; auth, logout
    revocation and reload token revival; customer isolation in both directions; field-engineer
    scoping; workflow rules (review claim/conflict, separation of duties, certificate issuance,
    returned-report revision, idempotency/stale/lock guards, report creation validation); full
    customer-request → certificate end-to-end flow.
  - `src/app/appFlows.test.tsx` (7): staff login via demo account (no password stored), bad
    password error, technical review return requiring comments, report editor validation then
    save, planner filtering, report selection, customer guards and switching accounts.
  - `src/utils/planner.test.ts` (4) covers calendar boundaries, due dates, visit scope and pagination.
- `npm run build` — succeeds (Vite reports a >500 kB chunk-size advisory; the app is a single
  bundle of ~550 kB / 147 kB gzip. A future improvement is route-level code splitting).

Tests run with `VITE_DEMO_MODE=true` and `VITE_API_BASE_URL=http://api.test/api/v1` configured in
`vite.config.ts` so component tests use the seeded in-memory demo gateway and `apiClient` tests
mock `fetch`; no test contacts a real server or database.

### Backend verification performed

- Backend PHPUnit suite: 67 passing (from `backend/`).
- Live read-only HTTP check of 109 requests against the local Laravel API (all roles) covering
  login/logout/me, all dashboards, every `GET` endpoint, organization/engineer scoping, `401`,
  `403`, `404`, `422` and `429`-relevant behavior. No business records were changed; only
  throwaway Sanctum tokens and their login/logout audit entries were created.
- Write endpoints were verified against the backend source, backend feature tests and the mirrored
  demo gateway tests; they were not mutated against the seeded live database. See
  [`docs/api-inventory.md`](docs/api-inventory.md) for per-endpoint detail.

---

## Known limitations and deliberate non-goals

- **No engineer directory API:** in live mode the assign-engineer form takes a numeric engineer
  user ID (with helper text). Demo mode offers named engineer choices. `GET /engineers` would be
  the natural backend addition.
- **No appointments API:** scheduling is done through `POST /calibration-requests/{id}/schedule`;
  the schedule view is derived from request list filters.
- **No public certificate verification endpoint:** the UI shows the verification code as text; no
  QR code or public verification page is generated, and no legal certification claims are made.
  Demo downloads are labelled sample HTML files, never presented as real certificates.
- **Field work on the web:** the Flutter app is out of scope and untouched. The React app provides
  an equivalent engineer workspace for tasks and reports.
- **Out of scope:** billing/invoicing, real messaging, advanced analytics, real signatures, legal
  certification claims, complex calendar integrations, user/permission management screens, offline
  sync, and any changes under `backend/` or `flutter/`.
- **Live dashboard routing:** `/dashboard/admin` is admin-only and `/dashboard/engineer` is
  engineer-only, so staff land on `/admin` which renders either the Operations or Engineer
  overview according to role instead of showing a forbidden screen.
- **Demo store is in-memory:** refreshing resets data to the central fixtures (session survives if
  not logged out). Demo mode must never be enabled for production builds.

## Related documentation

- [`docs/api-inventory.md`](docs/api-inventory.md) — full endpoint inventory, role matrix, request
  validation, errors, workflow transitions and live/demo gaps.
