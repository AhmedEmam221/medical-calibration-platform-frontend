# API Inventory — Laravel backend (`backend/`)

Source of truth: `backend/routes/api.php`, controllers in `backend/app/Http/Controllers/Api/V1`,
form requests in `backend/app/Http/Requests`, policies in `backend/app/Policies`, and services in
`backend/app/Services`. TypeScript mirrors of every request/response shape live in
`src/types/api.ts`; the gateway contract is `src/services/gateway.ts`.

- **Base URL:** `/api/v1` (e.g. `http://localhost:8000/api/v1`). 52 route rules, 57 HTTP method
  entries because five routes accept both `PUT` and `PATCH`.
- **Auth:** Laravel Sanctum personal access tokens, sent as `Authorization: Bearer <token>`.
  `POST /auth/login` is public and rate-limited (`throttle:login`). Every other `/api/v1` route
  uses `auth:sanctum` + `active` middleware (deactivated accounts are rejected), plus `role:…` on
  dashboards and audit logs. Authorization is also enforced by policies. `GET` requests must send
  `Accept: application/json` to get JSON errors instead of a redirect.
- **Success envelope:** `{ "success": true, "message": "…", "data": …, "meta": {…}? }`
  - Lists are paginated: `data` is the item array; `meta` carries `current_page`, `per_page`
    (default 15, clamped 1–100; notifications/audit logs default 20), `total`, `last_page`,
    `from`, `to` plus endpoint extras (`meta.stages` on pending-review, `meta.unread_count` on
    notifications).
  - Creates return `201`; other successes return `200`; deletes return `200` with `data: null`.
  - Downloads return binary bodies (`Content-Disposition: attachment`, RFC 5987 filename where
    applicable), not the JSON envelope.
- **Error envelope:** `{ "success": false, "message": "…", "error": { "code": "…", "details": {…} } }`
  - `401 UNAUTHENTICATED` (missing/invalid/revoked token) — the frontend clears the session.
  - `401 INVALID_CREDENTIALS` on login; `403 ACCOUNT_DISABLED` for inactive accounts.
  - `403 FORBIDDEN` / `SELF_APPROVAL_FORBIDDEN` / `SEPARATION_OF_DUTIES_VIOLATION`; policy denials
    return `message` + `FORBIDDEN`.
  - `404 NOT_FOUND` (missing ID or unavailable file).
  - `409` workflow conflicts: `INVALID_STATE_TRANSITION`, `ENGINEER_ALREADY_ASSIGNED`,
    `REPORT_ALREADY_EXISTS`, `REPORT_LOCKED`, `REVIEW_ALREADY_IN_PROGRESS` (`details.reviewer_id`),
    `REVIEW_NOT_STARTED`, `REVISION_REQUIRED`, `IDEMPOTENCY_KEY_REUSED`, `STALE_WRITE`
    (`details.entity`, `report_id`, `current_status`, `current_updated_at`, `expected_updated_at`).
  - `422 VALIDATION_ERROR` for Laravel validation failures; `details` is the field → messages map
    (`fieldErrors` in `ApiError`). Also `REPORT_INCOMPLETE` (422) on submit when required content
    or measurements are missing, and `FILE_UPLOAD_FAILED` (422) on document upload.
  - `429` from login throttling.
- **Roles:** `admin`, `customer_service` (operations), `field_engineer`, `technical_reviewer`,
  `final_approver`, `customer`. “Staff” in policies means admin / customer_service /
  technical_reviewer / final_approver. `field_engineer` and `customer` are scoped, not staff.
  - Customer: every list/detail is limited to the customer’s organization(s); cross-organization
    IDs return `403`; equipment/categories are only visible through scoped endpoints; reports are
    visible only in customer-visible statuses (`SUBMITTED`, `UNDER_TECHNICAL_REVIEW`,
    `TECHNICALLY_APPROVED`, `FINAL_APPROVED`, `CERTIFICATE_ISSUED`).
  - Field engineer: only requests where they have an assignment, their own reports, equipment in
    those requests, documents/certificates for those requests, and their own notifications.
    Organizations list/show, audit logs and admin dashboard are `403`.
- **Verification legend** used in the tables:
  - **LIVE** — exercised over HTTP against the local seeded Laravel backend (`http://127.0.0.1:8000`)
    during this work (109 read/auth/authorization checks; login/logout with throwaway tokens only,
    no business records were mutated).
  - **BT** — covered by the backend PHPUnit feature suite (`backend/tests/Feature`, 67 tests
    passing) and/or verified by reading controller + form request + policy; mirrored by the demo
    gateway (`src/mocks/`) and its Vitest suite. Write endpoints were not mutated against the
    seeded live database.
  - **DEMO-GAP** — backend capability missing or intentionally not exposed; the UI only simulates
    it in demo mode (see end of document).

---

## 1. Authentication

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 1 | `POST /auth/login` | Exchange credentials for a Sanctum bearer token | Public, `throttle:login` | `email` (required, email, ≤255), `password` (required, ≤255), `device_name` (optional, ≤100, default `api-client`) | `200` `{ user: User, token, token_type: "Bearer" }`; `401 INVALID_CREDENTIALS`; `403 ACCOUNT_DISABLED`; `422`; `429` | **LIVE** (all 7 seeded roles), **BT** (`AuthTest`) |
| 2 | `POST /auth/logout` | Revoke the current access token | Any authenticated role | none | `200` `data: null` — token can no longer authenticate | **LIVE** (reuse returned `401`) |
| 3 | `GET /auth/me` | Current user profile incl. organization, branch, `organization_ids` | Any authenticated role | none | `200` `User`; `401` if token missing/revoked | **LIVE** (7 roles + no-token `401`) |

## 2. Dashboards (role middleware)

| # | Method & path | Purpose | Access | Payload | Response | Verified |
|---|---|---|---|---|---|---|
| 4 | `GET /dashboard/admin` | Company-wide KPIs: request/report/equipment/certificate counts, recent requests, upcoming calibrations | `role:admin` only | none | `AdminDashboard` (`requests`, `reports`, `equipment`, `certificates`, `organizations`, `engineers`, `recent_requests`, `upcoming_calibrations`) | **LIVE**, **BT** (`DashboardTest`) |
| 5 | `GET /dashboard/customer` | Organization-scoped KPIs, recent requests/certificates, upcoming appointments/calibrations | `role:customer` only | none | `CustomerDashboard` | **LIVE**, **BT** |
| 6 | `GET /dashboard/engineer` | Personal task/report counts, scheduled visits, active tasks, editable reports | `role:field_engineer` only | none | `tasks`, `reports`, `scheduled_visits`, `active_tasks`, `editable_reports` | **LIVE**, **BT** |

Other roles calling a dashboard endpoint receive `403` (verified live for ops/customer on admin,
customer/engineer on pending-review, etc.).

## 3. Organizations & branches

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 7 | `GET /organizations` | List organizations | All roles **except** `field_engineer` (`403`); customers see only their own | Query: `type` (`calibration_company`\|`customer`), `is_active` (bool), `search` (≤100: name/code/city), `page`, `per_page` | Paginated `Organization` (with `branches_count`, `equipment_count`) | **LIVE** (admin/ops/customer/customer2 scoped `total=1`), **BT** |
| 8 | `POST /organizations` | Create organization | `admin`, `customer_service` | `name` required ≤255; `type` required `calibration_company`\|`customer`; `code` optional ≤32 alpha_dash unique; `email` optional email; `phone` ≤32; `address` ≤500; `city` ≤100; `country` ≤100; `contact_person` ≤255; `is_active` bool | `201 Organization`; `403`; `422` | **BT** (not mutated live) |
| 9 | `GET /organizations/{organization}` | Organization detail | Staff; customer only own org | — | `Organization` + counts; `403` cross-org; `404` | **LIVE** (admin/ops/customer) |
| 10 | `PUT\|PATCH /organizations/{organization}` | Update organization | `admin`, `customer_service` | Any of the create fields (all `sometimes`), `code` unique ignoring self; `type` not updatable | `200 Organization`; `403`; `422`; `404` | **BT** |

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 11 | `GET /branches` | List branches | Staff (all branches); customer (own org only); engineer (assigned branches only) | Query: `organization_id`, `is_active`, `search` (name/code/city ≤100), `page`, `per_page` | Paginated `Branch` + `organization`, `equipment_count` | **LIVE** (admin/ops 4, customer 2), **BT** |
| 12 | `POST /branches` | Create branch | `admin`, `customer_service` | `organization_id` required exists; `name` required ≤255; `code` optional ≤32 alpha_dash unique per organization; `address` ≤500; `city` ≤100; `phone` ≤32; `contact_person` ≤255; `is_active` bool | `201 Branch`; `422` | **BT** |
| 13 | `GET /branches/{branch}` | Branch detail | Staff; customer own org; engineer assigned branch | — | `200 Branch`; `403`; `404` | **LIVE** (admin/ops/customer) |
| 14 | `PUT\|PATCH /branches/{branch}` | Update branch | `admin`, `customer_service` | `name`, `code` (unique per org ignoring self), `address`, `city`, `phone`, `contact_person`, `is_active` — all `sometimes` | `200 Branch`; `422` | **BT** |

## 4. Equipment, categories, documents

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 15 | `GET /equipment-categories` | List categories | Any authenticated role (category catalog is not org-scoped) | Query: `search` (name/description ≤100), `page`, `per_page` | Paginated `EquipmentCategory` + `equipment_count` | **LIVE**, **BT** |
| 16 | `POST /equipment-categories` | Create category | `admin`, `customer_service` | `name` required ≤255 unique; `description` optional ≤1000 | `201`; `422` | **BT** |
| 17 | `PUT\|PATCH /equipment-categories/{equipment_category}` | Update category | `admin`, `customer_service` | `name` (unique ignoring self), `description` — `sometimes` | `200`; `422` | **BT** |
| 18 | `GET /equipment` | List equipment | Staff all; customer own org; engineer equipment in requests assigned to them | Query: `organization_id`, `branch_id`, `category_id`, `equipment_operational_status` (`operational`\|`maintenance`\|`out_of_service`\|`retired`), `overdue` (bool), `due_before` (date), `search` (name/manufacturer/model/serial/asset tag), `page`, `per_page` | Paginated `Equipment` + `organization`, `branch`, `category`, `documents_count` | **LIVE** (admin/ops/reviewer/approver 13, engineer 5, customer 7, customer2 6), **BT** |
| 19 | `POST /equipment` | Create equipment | `admin`, `customer_service` | `organization_id`, `branch_id`, `category_id` required exists; `name` required ≤255; `manufacturer`/`model` ≤255; `serial_number` required ≤120 unique per organization; `asset_tag` ≤120; `calibration_interval_months` 1–120 (default 12); `last_calibration_date` date ≤ today; `next_calibration_due_date` date; `equipment_operational_status` in enum; `notes` ≤2000 | `201 Equipment`; `422` | **BT** |
| 20 | `GET /equipment/{equipment}` | Equipment detail | Staff; customer own org; engineer assigned equipment | — | `Equipment` + documents; `403` cross-org; `404` | **LIVE** (admin/ops/customer) |
| 21 | `PUT\|PATCH /equipment/{equipment}` | Update equipment | `admin`, `customer_service` | Same fields as create, all `sometimes` (`serial_number` unique per organization ignoring self; `organization_id` not changeable) | `200 Equipment`; `422` | **BT** |
| 22 | `GET /equipment/{equipment}/calibration-history` | Equipment header + its requests, reports, certificates | Same as equipment view; engineer sees own reports and assigned requests only; customer sees customer-visible reports | — | `{ equipment, requests[], reports[], certificates[] }` (each limited to 100) | **LIVE** (admin/customer), **BT** |
| 23 | `GET /equipment/{equipment}/documents` | List equipment documents | Same as equipment view | — | `EquipmentDocument[]` (not paginated; includes `uploaded_by`) | **LIVE** (admin/customer) |
| 24 | `POST /equipment/{equipment}/documents` | Upload document (`multipart/form-data`) | Staff (`admin`/`customer_service`) or assigned `field_engineer`; customers are `403` | `title` required ≤255; `document_type` optional in `manual`\|`certificate`\|`calibration_report`\|`other` (default `other`); `file` required file ≤5120 KB, mimes `pdf,jpg,jpeg,png,doc,docx` | `201 EquipmentDocument`; `422 FILE_UPLOAD_FAILED`; `403` | **BT** |
| 25 | `GET /equipment-documents/{equipment_document}/download` | Download document file | Staff; customer own org; engineer assigned equipment | — | Binary file download (`Content-Disposition`); `404 NOT_FOUND` when file missing on disk; `403` cross-org | **LIVE** route reached (`404` for missing seeded file on live), **BT** download covered by tests |
| 26 | `DELETE /equipment-documents/{equipment_document}` | Delete document (also removes file) | `admin`, `customer_service` | — | `200 data: null`; `403`; `404` | **BT** |

## 5. Calibration requests

Request statuses: `NEW`, `UNDER_REVIEW`, `SCHEDULED`, `IN_PROGRESS`, `REPORT_SUBMITTED`,
`TECHNICAL_REVIEW`, `TECHNICALLY_APPROVED`, `FINAL_APPROVED`, `CERTIFICATE_ISSUED`,
`RETURNED_FOR_CORRECTION`, `CANCELLED`. Happy path: `NEW → UNDER_REVIEW → SCHEDULED → IN_PROGRESS
→ REPORT_SUBMITTED → TECHNICAL_REVIEW → TECHNICALLY_APPROVED → FINAL_APPROVED → CERTIFICATE_ISSUED`
(with `FINAL_APPROVED` derived/transitional — final approval immediately issues the certificate;
`WorkflowService::deriveRequestStatus` keeps multi-item requests at `CERTIFICATE_ISSUED` only when
every report is certified). Returns branch through `RETURNED_FOR_CORRECTION`, then back after a
corrected resubmission. Request `request_number` format `CR-YYYY-NNNNN`.

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 27 | `GET /calibration-requests` | List requests | Staff all; customer own org; engineer assigned requests only | Query: `status`, `priority`, `organization_id`, `branch_id`, `scheduled_from`, `scheduled_to` (dates), `search` (request number/description), `page`, `per_page` | Paginated `CalibrationRequest` (incl. items/equipment, appointment, active assignment, reports summary, certificates) | **LIVE** (all roles, scoped customer 6 / customer2 5 / engineer 4), **BT** |
| 28 | `POST /calibration-requests` | Create a request in `NEW` | `admin`, `customer_service`, `customer` | `branch_id` required exists; `equipment_ids` required array 1–50 distinct existing IDs; `priority` optional in `LOW`\|`NORMAL`\|`HIGH`\|`URGENT` (default `NORMAL`); `description` optional ≤2000; `organization_id` optional for staff (required in practice), optional/ignored-forcing for customers | `201 CalibrationRequest`; `403` if a customer targets another organization; `422` (`branch_id` mismatch, equipment not in org, retired equipment, etc.) | **BT** |
| 29 | `GET /calibration-requests/{calibration_request}` | Request detail with timeline, reports, certificates, permissions | Staff; customer own org; engineer assigned only | — | `CalibrationRequest`; `403` cross-scope; `404` | **LIVE** (admin/ops/customer; cross-org `403` verified for customer2 on request 1) |
| 30 | `POST /calibration-requests/{calibration_request}/acknowledge` | `NEW → UNDER_REVIEW` | `admin`, `customer_service` | none | `200 CalibrationRequest`; `409 INVALID_STATE_TRANSITION` from other statuses; `403` | **BT** |
| 31 | `POST /calibration-requests/{calibration_request}/schedule` | Create/replace appointment and move to `SCHEDULED` | `admin`, `customer_service` | `scheduled_date` required date ≥ today; `start_time`/`end_time` `H:i`, end after start; `location` ≤255; `notes` ≤1000 | `200 CalibrationRequest`; `422`; `409` unless `UNDER_REVIEW` or `SCHEDULED` | **BT** |
| 32 | `POST /calibration-requests/{calibration_request}/assign-engineer` | Assign or replace active field engineer | `admin`, `customer_service` | `engineer_id` required exists and must be an active `field_engineer`; `notes` optional ≤1000 | `200 CalibrationRequest`; `422` non-engineer/inactive; `409 INVALID_STATE_TRANSITION` unless `SCHEDULED`; `409 ENGINEER_ALREADY_ASSIGNED` if same active engineer | **BT** |
| 33 | `POST /calibration-requests/{calibration_request}/cancel` | Cancel request, appointment and active assignments | `admin`/`customer_service` from `NEW`/`UNDER_REVIEW`/`SCHEDULED`; customer from `NEW`/`UNDER_REVIEW` for own org | `cancellation_reason` required string 3–1000 | `200 CalibrationRequest` (`CANCELLED`); `403`; `422`; `409` from later statuses | **BT** |
| 34 | `POST /calibration-requests/{calibration_request}/reports` | Create a draft calibration report for one equipment item | `admin` or the active assigned `field_engineer`; customers/other engineers/ops `403` | `equipment_id` required exists and must be an item of the request; plus report content fields (see #41): `calibration_date` ≤ today, `next_due_date` > calibration_date, `overall_result`, `summary`, optional `environmental_conditions`, `standards_used[]`, required `measurements[]` | `201 CalibrationReport` (`DRAFT`, version 1); `403`; `409 INVALID_STATE_TRANSITION` unless request is `IN_PROGRESS`/`REPORT_SUBMITTED`/`TECHNICAL_REVIEW`/`TECHNICALLY_APPROVED`/`RETURNED_FOR_CORRECTION`; `409 REPORT_ALREADY_EXISTS` per request+equipment; `422` | **BT**, demo gateway test |

## 6. Engineer tasks

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 35 | `GET /engineer/tasks` | List requests that have assignments | `field_engineer` (own assignments) or `admin` (all / `engineer_id` filter); other roles `403` | Query: `status`, `engineer_id` (admin), `scheduled_from`, `scheduled_to`, `search`, `page`, `per_page` | Paginated `CalibrationRequest` | **LIVE** (engineer 4, admin 7), **BT** |
| 36 | `GET /engineer/tasks/{calibration_request}` | Task detail | `field_engineer` assigned to it, or `admin` | — | `200 CalibrationRequest`; `403` other engineer/unassigned (verified live `403` for engineer on request 1); `404` | **LIVE**, **BT** |
| 37 | `POST /engineer/tasks/{calibration_request}/start` | `SCHEDULED → IN_PROGRESS`, sets `work_started_at` | `field_engineer` who is active assignee, or `admin` | none | `200 CalibrationRequest`; `403`; `409 INVALID_STATE_TRANSITION` unless `SCHEDULED` | **BT** |

## 7. Reports, technical review and final approval

Report statuses: `DRAFT`, `SUBMITTED`, `UNDER_TECHNICAL_REVIEW`, `RETURNED_FOR_CORRECTION`,
`TECHNICALLY_APPROVED`, `FINAL_APPROVED`, `CERTIFICATE_ISSUED`. Editable only in `DRAFT` and
`RETURNED_FOR_CORRECTION`. Each report keeps immutable numbered `versions`; submissions mark the
current version submitted.

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 38 | `GET /reports` | List reports | Staff all; engineer own reports; customer own org in customer-visible statuses only | Query: `status`, `overall_result` (`PASS`\|`FAIL`\|`INCONCLUSIVE`), `equipment_id`, `calibration_request_id`, `engineer_id`, `page`, `per_page` | Paginated `CalibrationReport` + `permissions` | **LIVE** (all roles), **BT** |
| 39 | `GET /reports/pending-review` | Review queues | `technical_reviewer`, `final_approver`, `admin` | Query: `stage` (`technical`\|`final`). Default: reviewer → technical, approver → final, admin → both | Paginated reports; `meta.stages` lists the stage(s) searched. Technical: `SUBMITTED`/`UNDER_TECHNICAL_REVIEW` not authored by caller. Final: `TECHNICALLY_APPROVED` and not technically approved by caller | **LIVE** (reviewer 2, approver 1, admin 3; customers/engineers `403`), **BT** |
| 40 | `GET /reports/{report}` | Report detail with all versions, measurements, standards, reviews, certificate and `permissions` | Staff all; engineer only if author; customer own org and customer-visible status only | — | `200 CalibrationReport`; `403`; `404` | **LIVE** (admin/engineer), **BT** |
| 41 | `PUT\|PATCH /reports/{report}/draft` | Update the working draft version | Author engineer (only) — `admin` cannot edit drafts | Content: `calibration_date` required date ≤ today; `next_due_date` required date > calibration_date; `overall_result` required `PASS`\|`FAIL`\|`INCONCLUSIVE`; `summary` required 5–5000; `environmental_conditions.temperature_c` optional −50..100; `humidity_percent` 0..100; `standards_used` optional ≤20 (`name` required, `certificate_number`, `valid_until` date); `measurements` required 1–200 (`parameter_name` required ≤255, `unit` ≤32, `reference_value`/`tolerance_min`/`tolerance_max` numeric −1e9..1e9, `measured_value` required numeric, `remarks` ≤500). Optional `expected_updated_at` for optimistic locking | `200 CalibrationReport` (`message: "Draft saved."`); `403`; `409 REPORT_LOCKED` unless editable; `409 STALE_WRITE`; `422` | **BT** |
| 42 | `POST /reports/{report}/submit` | Submit the working draft (`DRAFT`/`RETURNED_FOR_CORRECTION → SUBMITTED`), sync request status | Author engineer only | `idempotency_key` optional ≤100; `expected_updated_at` optional date | `200 CalibrationReport`; `meta.idempotent_replay: true` on safe replay with the same key. `409 INVALID_STATE_TRANSITION` from non-submittable status; `409 REVISION_REQUIRED` when a returned report’s content was not updated; `409 IDEMPOTENCY_KEY_REUSED` when reusing a previous submission’s key for a new version; `409 STALE_WRITE`; `422 REPORT_INCOMPLETE` | **BT**, demo gateway tests |
| 43 | `POST /reports/{report}/start-review` | Claim technical review: `SUBMITTED → UNDER_TECHNICAL_REVIEW`, request → `TECHNICAL_REVIEW` | `technical_reviewer`, `admin`; must not be the report author | none | `200 CalibrationReport`; idempotent replay for the same reviewer; `403 SELF_APPROVAL_FORBIDDEN`; `409 REVIEW_ALREADY_IN_PROGRESS` (`details.reviewer_id`); `409 INVALID_STATE_TRANSITION` unless `SUBMITTED` | **BT** |
| 44 | `POST /reports/{report}/review` | Record the technical decision (`approve` → `TECHNICALLY_APPROVED`, `return` → `RETURNED_FOR_CORRECTION`) | `technical_reviewer`, `admin`; not the author; report must be `UNDER_TECHNICAL_REVIEW` | `decision` required `approve`\|`return`; `comments` optional ≤5000, required when `decision=return` | `200 CalibrationReport`; `403`; `409 REVIEW_NOT_STARTED` if not claimed; `409 INVALID_STATE_TRANSITION`; `422` | **BT** |
| 45 | `POST /reports/{report}/final-approval` | Record final decision. `approve` → report `CERTIFICATE_ISSUED`, issues certificate, updates equipment calibration dates, syncs request; `return` → `RETURNED_FOR_CORRECTION` | `final_approver`, `admin`; not the author and **not the technical approver** | `decision` required `approve`\|`return`; `comments` optional ≤5000, required when `decision=return` | `200 CalibrationReport` (with `certificate` on approval); `403 SELF_APPROVAL_FORBIDDEN`; `403 SEPARATION_OF_DUTIES_VIOLATION`; `409 INVALID_STATE_TRANSITION` unless `TECHNICALLY_APPROVED`; `422` | **BT**, demo gateway E2E tests |

Notes on response semantics:
- Final approval sets the report directly to `CERTIFICATE_ISSUED` (the certificate is created in the
  same transaction; `FINAL_APPROVED` is a permitted status value but is immediately superseded).
  Request becomes `CERTIFICATE_ISSUED` once all reports on it are certified; the request’s
  `certificates[]` summary lists issued certificates.
- `verification_code` format `XXXX-XXXX-XXXX`; `certificate_number` format `CERT-YYYY-NNNNN`.
- Equipment `last_calibration_date` / `next_calibration_due_date` are updated from the approved
  report version; `equipment_operational_status` is **not** changed.
- Notifications created by the workflow services: `request.created`, `request.under_review`,
  `request.scheduled`, `request.cancelled`, `task.assigned`, `task.unassigned`, `task.cancelled`,
  `task.started`, `report.submitted`, `report.review_started`, `report.technically_approved`,
  `report.returned_for_correction`, `report.final_returned`, `report.final_approved`, and
  `certificate.issued` (customer-facing certificate notification carrying `certificate_id`,
  `certificate_number`, `request_id`, `equipment_id`).

## 8. Certificates

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 46 | `GET /certificates` | List certificates | Staff all; customer own org; engineer certificates for assigned requests | Query: `status` (`ISSUED`\|`REVOKED`), `organization_id`, `equipment_id`, `calibration_request_id`, `issued_from`, `issued_to`, `search` (certificate number/verification code), `page`, `per_page` | Paginated `Certificate` + `organization`, `equipment`, `request`, `report`, `issued_by` | **LIVE** (customer 2, customer2 0), **BT** |
| 47 | `GET /certificates/{certificate}` | Certificate detail | Staff; customer own org; engineer assigned request | — | `200 Certificate`; `403`; `404` | **LIVE** (admin/customer) |
| 48 | `GET /certificates/{certificate}/download` | Download generated PDF (regenerates if stored file missing) | Same as certificate view; `download` policy mirrors view | — | Binary `application/pdf` with attachment filename; `403`; `404` | **LIVE** (customer → `application/pdf`), **BT** |

Certificate resource has no top-level `equipment_id`; use `equipment.id` or
`calibration_request_id`. There is no public unauthenticated verification endpoint.

## 9. Notifications

Always scoped to the authenticated user (policy: `user_id === auth id`).

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 49 | `GET /notifications` | List own notifications, newest first | Any authenticated role | Query: `unread` (bool), `page`, `per_page` (default 20) | Paginated `AppNotification`; `meta.unread_count` | **LIVE** (all roles), **BT** |
| 50 | `POST /notifications/read-all` | Mark all own notifications read | Any authenticated role | none | `200 { updated: number }` | **BT** |
| 51 | `POST /notifications/{notification}/read` | Mark one own notification read (idempotent) | Owner only | none | `200 AppNotification`; `403` for another user’s notification; `404` | **BT** |

## 10. Audit logs

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 52 | `GET /audit-logs` | Platform audit trail, newest first | `role:admin` + `AuditLogPolicy::viewAny` (admin only); all other roles `403` | Query: `action` (exact or prefix with trailing `*`, e.g. `report.*`), `user_id`, `auditable_type` (short model name or FQCN), `auditable_id`, `date_from`, `date_to`, `search` (description ≤100), `page`, `per_page` (default 20) | Paginated `AuditLog` (`action`, `description`, `user`, `auditable_type`, `auditable_id`, `old_values`, `new_values`, `ip_address`, `user_agent`, `created_at`) | **LIVE** (admin: 78 total at check time; engineer `403`), **BT** |

## 11. Engineer directory

| # | Method & path | Purpose | Access | Payload | Response / errors | Verified |
|---|---|---|---|---|---|---|
| 53 | `GET /engineers` | List field engineers for assignment | `admin`, `customer_service` (`UserPolicy::viewAny`); other roles `403` | Query: `is_active` (bool), `search` (name/email/phone ≤100), `page`, `per_page` | Paginated `UserResource` (`field_engineer` only), ordered by name then id | Demo gateway tests |

---

## Frontend coverage

All 53 endpoints are implemented in `src/services/liveGateway.ts` and exposed through the single
`ApiGateway` interface (`src/services/gateway.ts`). Screens import `api` from `src/services`, never
`fetch` directly. Every endpoint has a mirrored demo implementation in `src/mocks/mockGateway.ts`
that is used **only** when `VITE_DEMO_MODE=true`; no silent fallback exists.

Screens by endpoint group:
- Auth: `LoginPage` (staff `/admin/login`, customer `/login`); session restore via `/auth/me`;
  logout via `/auth/logout`.
- Dashboards: `AdminHomePage` (admin or engineer overview), `CustomerHomePage`.
- Requests: `RequestsListPage`, `RequestFormPage`, `RequestDetailPage` (acknowledge, schedule,
  assign, cancel, start task).
- Tasks: `TasksListPage`, `TaskDetailPage`.
- Reports/review: `ReportsListPage`, `ReviewQueuePage`, `ReportDetailPage`, `ReportEditorPage`.
- Certificates: `CertificatesListPage`, `CertificateDetailPage` (authenticated blob download).
- Equipment/catalog: `EquipmentListPage`, `EquipmentDetailPage`, `EquipmentFormPage`,
  `CustomersPage`, `CustomerDetailPage` (organization/branch management), `SchedulePage`,
  `AuditLogsPage`, `NotificationsPage`, `CustomerBranchesPage`.

## Live vs demo gaps (honest limitations)

| Gap in backend | Frontend behaviour in live mode | Demo-mode handling |
|---|---|---|
| No appointments list/show endpoint | `SchedulePage` builds the schedule from `GET /calibration-requests` (`scheduled_from`/`scheduled_to`); scheduling is done through `POST /calibration-requests/{id}/schedule`. | Same approach against in-memory data. |
| No public certificate verification endpoint | No QR code or public verification link; the UI shows the verification code as text only and states that verification is not publicly available. | Same; demo certificate downloads are clearly labelled sample HTML files (`*-DEMO.html`) — not PDFs and not legally valid. |
| No Flutter field app in this repo / no report endpoint used by Flutter | Engineers use the React web workspace (`/admin/tasks`, `/admin/reports/:id/edit`) to create/update/submit reports. | Same screens; demo mode stands in for the Flutter flow. |
| `/dashboard/admin` is admin-only and `/dashboard/engineer` is field-engineer-only | Non-admin staff landing on `/admin` are routed to role-appropriate screens/data; field engineers get the Engineer Overview built from `GET /dashboard/engineer`. | Same. |
| No user management / permission-management endpoints | No admin user CRUD or role-permission screens (out of scope). | Same. |
| Customers cannot upload equipment documents (policy) | Upload controls are hidden for customers; backend would return `403`. | Mirrored policy. |
| No endpoint to create an organization owner/branch user etc. | Customer/branch management only covers organizations and branches that already exist. | Same. |
| No billing/invoicing, messaging, signatures, legal certification, calendar sync APIs | Not implemented; UI avoids implying these exist. | Same. |
