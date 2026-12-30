import type {
  CalibrationReport,
  MeasurementInput,
  PaginatedResult,
  PendingReviewFilters,
  PendingReviewResult,
  ReportContentPayload,
  ReportFilters,
  ReportMeasurement,
  ReportReview,
  ReportStatus,
  ReviewPayload,
  StandardUsed,
} from '../types/api';
import { REPORT_STATUSES } from '../types/api';
import type { CreateReportPayload, SubmitReportPayload, SubmitResult, UpdateDraftPayload } from '../services/gateway';
import {
  bumpIso,
  conflict,
  forbidden,
  localTodayIso,
  notFound,
  nowIso,
  unprocessable,
  validationError,
  type CertificateRow,
  type MockStore,
  type ReportRow,
  type ReportVersionRow,
  type RequestRow,
  type UserRow,
} from './store';
import { paginate, presentReport, userSummary } from './presenters';

const TECHNICAL_REVIEW_ROLES = ['admin', 'technical_reviewer'];
const FINAL_APPROVAL_ROLES = ['admin', 'final_approver'];
const CUSTOMER_VISIBLE: ReportStatus[] = [
  'SUBMITTED',
  'UNDER_TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'FINAL_APPROVED',
  'CERTIFICATE_ISSUED',
];
const REPORTABLE_REQUEST_STATUSES = [
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'RETURNED_FOR_CORRECTION',
];
const RESULT_VALUES = ['PASS', 'FAIL', 'INCONCLUSIVE'];

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return result === '' ? null : result;
}

function numeric(value: unknown): { ok: boolean; value: number | null } {
  if (value === null || value === undefined || value === '') return { ok: true, value: null };
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return { ok: false, value: null };
  return { ok: true, value: parsed };
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function isStaffNonEngineer(actor: UserRow): boolean {
  return actor.role === 'admin' || actor.role === 'customer_service' || actor.role === 'technical_reviewer' || actor.role === 'final_approver';
}

function canViewReport(store: MockStore, actor: UserRow, row: ReportRow): boolean {
  if (isStaffNonEngineer(actor)) return true;
  if (actor.role === 'field_engineer') return row.engineer_id === actor.id;
  if (actor.role === 'customer') {
    const request = store.findRequest(row.calibration_request_id);
    return Boolean(
      request &&
        actor.organization_ids.includes(request.organization_id) &&
        CUSTOMER_VISIBLE.includes(row.status),
    );
  }
  return false;
}

function findVisibleReport(store: MockStore, actor: UserRow, id: number): ReportRow {
  const row = store.findReport(id);
  if (!row) notFound('No query results for model [CalibrationReport].');
  if (!canViewReport(store, actor, row)) forbidden('This action is unauthorized.');
  return row;
}

/* -------------------------------------------------------------------------- */
/* Content validation                                                          */
/* -------------------------------------------------------------------------- */

interface NormalizedContent {
  calibration_date: string;
  next_due_date: string;
  overall_result: ReportContentPayload['overall_result'];
  summary: string;
  environmental_conditions: ReportVersionRow['environmental_conditions'];
  standards_used: ReportVersionRow['standards_used'];
  measurements: MeasurementInput[];
}

function validateContent(payload: Partial<ReportContentPayload>): NormalizedContent {
  const errors: Record<string, string[]> = {};
  const today = localTodayIso();

  const calibrationDate = text(payload.calibration_date);
  if (!calibrationDate) errors.calibration_date = ['The calibration date field is required.'];
  else if (!isDate(calibrationDate)) errors.calibration_date = ['The calibration date must be a valid date.'];
  else if (calibrationDate > today) errors.calibration_date = ['The calibration date must be a date before or equal to today.'];

  const nextDue = text(payload.next_due_date);
  if (!nextDue) errors.next_due_date = ['The next due date field is required.'];
  else if (!isDate(nextDue)) errors.next_due_date = ['The next due date must be a valid date.'];
  else if (calibrationDate && isDate(calibrationDate) && nextDue <= calibrationDate) {
    errors.next_due_date = ['The next due date must be a date after the calibration date.'];
  }

  const result = payload.overall_result as string | undefined;
  if (!result) errors.overall_result = ['The overall result field is required.'];
  else if (!RESULT_VALUES.includes(result)) errors.overall_result = ['The selected overall result is invalid.'];

  const summary = text(payload.summary);
  if (!summary) errors.summary = ['The summary field is required.'];
  else if (summary.length < 5) errors.summary = ['The summary must be at least 5 characters.'];
  else if (summary.length > 5000) errors.summary = ['The summary may not be greater than 5000 characters.'];

  // Environmental conditions
  let environmental: ReportVersionRow['environmental_conditions'] = null;
  if (payload.environmental_conditions && typeof payload.environmental_conditions === 'object') {
    const temp = numeric(payload.environmental_conditions.temperature_c);
    const humidity = numeric(payload.environmental_conditions.humidity_percent);
    if (!temp.ok) errors['environmental_conditions.temperature_c'] = ['The temperature must be a number.'];
    else if (temp.value !== null && (temp.value < -50 || temp.value > 100)) {
      errors['environmental_conditions.temperature_c'] = ['The temperature must be between -50 and 100.'];
    }
    if (!humidity.ok) errors['environmental_conditions.humidity_percent'] = ['The humidity must be a number.'];
    else if (humidity.value !== null && (humidity.value < 0 || humidity.value > 100)) {
      errors['environmental_conditions.humidity_percent'] = ['The humidity must be between 0 and 100.'];
    }
    if (temp.value !== null || humidity.value !== null) {
      environmental = { temperature_c: temp.value, humidity_percent: humidity.value };
    }
  }

  // Standards used
  let standards: StandardUsed[] | null = null;
  if (payload.standards_used && Array.isArray(payload.standards_used) && payload.standards_used.length > 0) {
    if (payload.standards_used.length > 20) {
      errors.standards_used = ['At most 20 standards may be listed.'];
    } else {
      standards = [];
      payload.standards_used.forEach((standard, index) => {
        const name = text(standard?.name);
        if (!name) {
          errors[`standards_used.${index}.name`] = ['The standard name field is required.'];
          return;
        }
        if (name.length > 255) errors[`standards_used.${index}.name`] = ['The standard name may not be greater than 255 characters.'];
        const certNumber = text(standard.certificate_number);
        const validUntil = text(standard.valid_until);
        if (validUntil && !isDate(validUntil)) {
          errors[`standards_used.${index}.valid_until`] = ['The valid until date must be a valid date.'];
        }
        standards?.push({ name, certificate_number: certNumber, valid_until: validUntil });
      });
    }
  }

  // Measurements
  const measurements: MeasurementInput[] = [];
  const rawMeasurements = Array.isArray(payload.measurements) ? payload.measurements : [];
  if (rawMeasurements.length === 0) {
    errors.measurements = ['At least one measurement is required.'];
  } else if (rawMeasurements.length > 200) {
    errors.measurements = ['A report may contain at most 200 measurements.'];
  } else {
    rawMeasurements.forEach((raw, index) => {
      const rowErrorsBefore = Object.keys(errors).length;
      const row = (raw ?? {}) as Partial<MeasurementInput>;
      const parameterName = text(row.parameter_name);
      if (!parameterName) errors[`measurements.${index}.parameter_name`] = ['The parameter name is required.'];
      else if (parameterName.length > 255) {
        errors[`measurements.${index}.parameter_name`] = ['The parameter name may not be greater than 255 characters.'];
      }
      const unit = text(row.unit);
      if (unit && unit.length > 32) errors[`measurements.${index}.unit`] = ['The unit may not be greater than 32 characters.'];

      const measured = numeric(row.measured_value);
      if (measured.value === null) {
        errors[`measurements.${index}.measured_value`] = ['The measured value is required.'];
      } else if (!measured.ok) {
        errors[`measurements.${index}.measured_value`] = ['The measured value must be a number.'];
      }
      const reference = numeric(row.reference_value);
      if (!reference.ok) errors[`measurements.${index}.reference_value`] = ['The reference value must be a number.'];
      const tolMin = numeric(row.tolerance_min);
      if (!tolMin.ok) errors[`measurements.${index}.tolerance_min`] = ['The tolerance min must be a number.'];
      const tolMax = numeric(row.tolerance_max);
      if (!tolMax.ok) errors[`measurements.${index}.tolerance_max`] = ['The tolerance max must be a number.'];
      if (tolMin.ok && tolMax.ok && tolMin.value !== null && tolMax.value !== null && tolMin.value > tolMax.value) {
        errors[`measurements.${index}.tolerance_max`] = ['The tolerance max must be greater than or equal to tolerance min.'];
      }
      const remarks = text(row.remarks);
      if (remarks && remarks.length > 500) errors[`measurements.${index}.remarks`] = ['The remarks may not be greater than 500 characters.'];

      if (Object.keys(errors).length === rowErrorsBefore && parameterName) {
        measurements.push({
          parameter_name: parameterName,
          unit,
          reference_value: reference.value,
          measured_value: measured.value as number,
          tolerance_min: tolMin.value,
          tolerance_max: tolMax.value,
          remarks,
        });
      }
    });
  }

  if (Object.keys(errors).length) validationError(errors);

  return {
    calibration_date: calibrationDate as string,
    next_due_date: nextDue as string,
    overall_result: result as ReportContentPayload['overall_result'],
    summary: summary as string,
    environmental_conditions: environmental,
    standards_used: standards,
    measurements,
  };
}

function buildMeasurements(store: MockStore, inputs: MeasurementInput[]): ReportMeasurement[] {
  return inputs.map((input, index) => {
    const reference = input.reference_value ?? null;
    const measured = input.measured_value;
    const min = input.tolerance_min ?? null;
    const max = input.tolerance_max ?? null;
    const deviation = reference !== null ? Math.round((measured - reference) * 1_000_000) / 1_000_000 : null;
    let passed: boolean | null = null;
    if (min !== null || max !== null) {
      passed = (min === null || measured >= min) && (max === null || measured <= max);
    }
    return {
      id: store.nextId('measurement'),
      parameter_name: input.parameter_name,
      unit: input.unit ?? null,
      reference_value: reference,
      measured_value: measured,
      tolerance_min: min,
      tolerance_max: max,
      deviation,
      passed,
      remarks: input.remarks ?? null,
      sequence: index,
    };
  });
}

function applyContentToVersion(store: MockStore, version: ReportVersionRow, content: NormalizedContent, timestamp: string): void {
  version.calibration_date = content.calibration_date;
  version.next_due_date = content.next_due_date;
  version.overall_result = content.overall_result;
  version.summary = content.summary;
  version.environmental_conditions = content.environmental_conditions;
  version.standards_used = content.standards_used;
  version.measurements = buildMeasurements(store, content.measurements);
  version.updated_at = timestamp;
}

function syncHeader(report: ReportRow, version: ReportVersionRow): void {
  report.overall_result = version.overall_result;
  report.calibration_date = version.calibration_date;
  report.next_due_date = version.next_due_date;
}

/* -------------------------------------------------------------------------- */
/* Request status synchronisation                                              */
/* -------------------------------------------------------------------------- */

function reportsForRequest(store: MockStore, requestId: number): ReportRow[] {
  return store.reports.filter((report) => report.calibration_request_id === requestId);
}

function allReportsCertified(store: MockStore, request: RequestRow): boolean {
  const reports = reportsForRequest(store, request.id);
  return (
    request.items.length > 0 &&
    reports.length >= request.items.length &&
    reports.every((report) => report.status === 'CERTIFICATE_ISSUED')
  );
}

function deriveRequestStatus(store: MockStore, request: RequestRow): RequestRow['status'] {
  const reports = reportsForRequest(store, request.id);
  if (reports.some((report) => report.status === 'RETURNED_FOR_CORRECTION')) return 'RETURNED_FOR_CORRECTION';
  const approvedOrBeyond: ReportStatus[] = ['TECHNICALLY_APPROVED', 'FINAL_APPROVED', 'CERTIFICATE_ISSUED'];
  if (
    request.items.length > 0 &&
    reports.length >= request.items.length &&
    reports.every((report) => approvedOrBeyond.includes(report.status))
  ) {
    return 'TECHNICALLY_APPROVED';
  }
  if (reports.some((report) => report.status === 'UNDER_TECHNICAL_REVIEW')) return 'TECHNICAL_REVIEW';
  return 'REPORT_SUBMITTED';
}

function syncRequestStatus(store: MockStore, requestId: number): void {
  const request = store.findRequest(requestId);
  if (!request) return;
  const target = deriveRequestStatus(store, request);
  if (request.status !== target) {
    request.status = target;
    request.updated_at = bumpIso(request.updated_at);
  }
}

/* -------------------------------------------------------------------------- */
/* Queries                                                                     */
/* -------------------------------------------------------------------------- */

export function listReports(store: MockStore, actor: UserRow, filters: ReportFilters = {}): PaginatedResult<CalibrationReport> {
  let rows = [...store.reports];
  if (actor.role === 'field_engineer') {
    rows = rows.filter((row) => row.engineer_id === actor.id);
  } else if (actor.role === 'customer') {
    rows = rows.filter((row) => {
      const request = store.findRequest(row.calibration_request_id);
      return Boolean(
        request &&
          actor.organization_ids.includes(request.organization_id) &&
          CUSTOMER_VISIBLE.includes(row.status),
      );
    });
  } else if (filters.engineer_id) {
    rows = rows.filter((row) => row.engineer_id === Number(filters.engineer_id));
  }

  if (filters.status) {
    if (!REPORT_STATUSES.includes(filters.status)) validationError({ status: ['The selected status is invalid.'] });
    rows = rows.filter((row) => row.status === filters.status);
  }
  if (filters.overall_result) rows = rows.filter((row) => row.overall_result === filters.overall_result);
  if (filters.equipment_id) rows = rows.filter((row) => row.equipment_id === Number(filters.equipment_id));
  if (filters.calibration_request_id) {
    rows = rows.filter((row) => row.calibration_request_id === Number(filters.calibration_request_id));
  }
  rows.sort((a, b) => b.id - a.id);
  return paginate(rows.map((row) => presentReport(store, row, actor)), filters.page, filters.per_page);
}

export function pendingReview(
  store: MockStore,
  actor: UserRow,
  filters: PendingReviewFilters = {},
): PendingReviewResult {
  if (!['admin', 'technical_reviewer', 'final_approver'].includes(actor.role)) {
    forbidden('This action is unauthorized.');
  }
  let stages: Array<'technical' | 'final'>;
  if (filters.stage === 'technical' || filters.stage === 'final') stages = [filters.stage];
  else if (actor.role === 'technical_reviewer') stages = ['technical'];
  else if (actor.role === 'final_approver') stages = ['final'];
  else stages = ['technical', 'final'];

  const rows = store.reports
    .filter((row) => {
      if (stages.includes('technical')) {
        if (
          (row.status === 'SUBMITTED' || row.status === 'UNDER_TECHNICAL_REVIEW') &&
          row.engineer_id !== actor.id
        ) {
          return true;
        }
      }
      if (stages.includes('final')) {
        if (row.status === 'TECHNICALLY_APPROVED' && row.technically_approved_by_id !== actor.id) {
          return true;
        }
      }
      return false;
    })
    .sort((a, b) => a.id - b.id);

  return paginate<CalibrationReport, { stages: Array<'technical' | 'final'> }>(
    rows.map((row) => presentReport(store, row, actor)),
    filters.page,
    filters.per_page,
    { stages },
  );
}

export function getReport(store: MockStore, actor: UserRow, id: number): CalibrationReport {
  const row = findVisibleReport(store, actor, id);
  return presentReport(store, row, actor);
}

/* -------------------------------------------------------------------------- */
/* Engineer report actions                                                     */
/* -------------------------------------------------------------------------- */

export function createReport(
  store: MockStore,
  actor: UserRow,
  requestId: number,
  payload: CreateReportPayload,
): CalibrationReport {
  const request = store.findRequest(requestId);
  if (!request) notFound('No query results for model [CalibrationRequest].');
  const isActiveAssignee = request.active_assignment?.engineer_id === actor.id;
  if (actor.role !== 'admin' && !(actor.role === 'field_engineer' && isActiveAssignee)) {
    forbidden('Only the assigned engineer can create reports for this request.');
  }
  if (!REPORTABLE_REQUEST_STATUSES.includes(request.status)) {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Reports can only be created after work has started (current request status: ${request.status}).`,
      { entity: 'calibration_request', current_status: request.status, allowed_current_statuses: REPORTABLE_REQUEST_STATUSES },
    );
  }
  const equipmentId = Number(payload.equipment_id);
  if (!equipmentId || !request.items.some((item) => item.equipment_id === equipmentId)) {
    validationError({ equipment_id: ['The selected equipment is not part of this calibration request.'] });
  }
  if (store.reports.some((r) => r.calibration_request_id === requestId && r.equipment_id === equipmentId)) {
    conflict('REPORT_ALREADY_EXISTS', 'A calibration report already exists for this equipment on this request.', {
      calibration_request_id: requestId,
      equipment_id: equipmentId,
    });
  }

  const content = validateContent(payload);
  const timestamp = nowIso();
  const reportId = store.nextId('report');
  const version: ReportVersionRow = {
    id: store.nextId('report_version'),
    calibration_report_id: reportId,
    version_number: 1,
    is_submitted: false,
    submitted_at: null,
    created_by_id: actor.id,
    calibration_date: null,
    next_due_date: null,
    overall_result: null,
    summary: null,
    environmental_conditions: null,
    standards_used: null,
    measurements: [],
    created_at: timestamp,
    updated_at: timestamp,
  };
  applyContentToVersion(store, version, content, timestamp);

  const report: ReportRow = {
    id: reportId,
    calibration_request_id: requestId,
    equipment_id: equipmentId,
    engineer_id: actor.id,
    status: 'DRAFT',
    overall_result: content.overall_result,
    calibration_date: content.calibration_date,
    next_due_date: content.next_due_date,
    current_version_id: version.id,
    versions: [version],
    submission_count: 0,
    submitted_at: null,
    last_submitted_at: null,
    technically_approved_at: null,
    technically_approved_by_id: null,
    final_approved_at: null,
    final_approved_by_id: null,
    reviews: [],
    last_submission_key: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.reports.push(report);
  store.addAudit(actor, 'report.created', `Draft report created for ${request.request_number}.`, 'CalibrationReport', report.id, null, {
    calibration_request_id: requestId,
    equipment_id: equipmentId,
    engineer_id: actor.id,
    status: report.status,
    version_number: 1,
    overall_result: report.overall_result,
    measurements_count: version.measurements.length,
  });
  return presentReport(store, report, actor);
}

export function updateDraft(
  store: MockStore,
  actor: UserRow,
  reportId: number,
  payload: UpdateDraftPayload,
): CalibrationReport {
  const report = store.findReport(reportId);
  if (!report) notFound('No query results for model [CalibrationReport].');
  if (report.engineer_id !== actor.id) {
    forbidden('Only the engineer who authored this report can edit its draft.');
  }
  if (payload.expected_updated_at && payload.expected_updated_at !== report.updated_at) {
    conflict('STALE_WRITE', 'The report was modified by another request. Reload the latest version and try again.', {
      entity: 'calibration_report',
      report_id: report.id,
      current_status: report.status,
      current_updated_at: report.updated_at,
      expected_updated_at: payload.expected_updated_at,
    });
  }
  if (report.status !== 'DRAFT' && report.status !== 'RETURNED_FOR_CORRECTION') {
    conflict('REPORT_LOCKED', `Reports in ${report.status} status can no longer be edited.`, {
      entity: 'calibration_report',
      current_status: report.status,
      allowed_current_statuses: ['DRAFT', 'RETURNED_FOR_CORRECTION'],
    });
  }
  const content = validateContent(payload);
  const latest = [...report.versions].sort((a, b) => b.version_number - a.version_number)[0];
  let version = latest && !latest.is_submitted ? latest : undefined;
  let createdNewVersion = false;
  const timestamp = bumpIso(report.updated_at);
  if (!version) {
    version = {
      id: store.nextId('report_version'),
      calibration_report_id: report.id,
      version_number: latest ? latest.version_number + 1 : 1,
      is_submitted: false,
      submitted_at: null,
      created_by_id: actor.id,
      calibration_date: null,
      next_due_date: null,
      overall_result: null,
      summary: null,
      environmental_conditions: null,
      standards_used: null,
      measurements: [],
      created_at: timestamp,
      updated_at: timestamp,
    };
    report.versions.push(version);
    createdNewVersion = true;
  }
  applyContentToVersion(store, version, content, timestamp);
  report.current_version_id = version.id;
  syncHeader(report, version);
  report.updated_at = timestamp;
  store.addAudit(
    actor,
    'report.draft_updated',
    createdNewVersion
      ? `New draft version ${version.version_number} created for report #${report.id}.`
      : `Draft version ${version.version_number} updated for report #${report.id}.`,
    'CalibrationReport',
    report.id,
  );
  return presentReport(store, report, actor);
}

export function submitReport(
  store: MockStore,
  actor: UserRow,
  reportId: number,
  payload: SubmitReportPayload = {},
): SubmitResult {
  const report = store.findReport(reportId);
  if (!report) notFound('No query results for model [CalibrationReport].');
  if (report.engineer_id !== actor.id) {
    forbidden('Only the engineer who authored this report can submit it.');
  }
  const key = payload.idempotency_key ? String(payload.idempotency_key) : null;
  const currentVersion = report.versions.find((version) => version.id === report.current_version_id) ?? null;
  const hasUnsubmittedDraft = Boolean(currentVersion && !currentVersion.is_submitted);

  if (key && report.last_submission_key === key && report.submission_count > 0 && !hasUnsubmittedDraft) {
    return { report: presentReport(store, report, actor), replayed: true };
  }
  if (key && report.last_submission_key === key) {
    conflict(
      'IDEMPOTENCY_KEY_REUSED',
      'This idempotency_key was already used for a previous submission. Use a new idempotency_key when submitting a new version.',
      { entity: 'calibration_report', report_id: report.id, current_status: report.status, updated_at: report.updated_at },
    );
  }
  if (report.status !== 'DRAFT' && report.status !== 'RETURNED_FOR_CORRECTION') {
    conflict('INVALID_STATE_TRANSITION', `Report cannot be submitted from ${report.status} status.`, {
      entity: 'calibration_report',
      current_status: report.status,
      target_status: 'SUBMITTED',
      updated_at: report.updated_at,
    });
  }
  if (report.status === 'RETURNED_FOR_CORRECTION' && !hasUnsubmittedDraft) {
    conflict(
      'REVISION_REQUIRED',
      'This report was returned for correction. Update the draft before resubmitting.',
      { entity: 'calibration_report', current_status: report.status, updated_at: report.updated_at },
    );
  }
  if (payload.expected_updated_at && payload.expected_updated_at !== report.updated_at) {
    conflict('STALE_WRITE', 'The report was modified by another request. Reload the latest version and try again.', {
      entity: 'calibration_report',
      report_id: report.id,
      current_status: report.status,
      current_updated_at: report.updated_at,
      expected_updated_at: payload.expected_updated_at,
    });
  }
  if (!currentVersion || currentVersion.measurements.length === 0) {
    unprocessable('REPORT_INCOMPLETE', 'The report must contain at least one measurement before it can be submitted.');
  }
  if (
    !currentVersion ||
    !currentVersion.summary ||
    currentVersion.summary.trim() === '' ||
    !currentVersion.calibration_date ||
    !currentVersion.next_due_date ||
    !currentVersion.overall_result
  ) {
    unprocessable('REPORT_INCOMPLETE', 'The report is missing required content (summary, calibration date, next due date or overall result).');
  }

  const timestamp = bumpIso(report.updated_at);
  const fromStatus = report.status;
  report.status = 'SUBMITTED';
  if (currentVersion) {
    currentVersion.is_submitted = true;
    currentVersion.submitted_at = timestamp;
    currentVersion.updated_at = timestamp;
  }
  report.submitted_at = timestamp;
  report.last_submitted_at = timestamp;
  report.submission_count += 1;
  report.last_submission_key = key;
  report.updated_at = timestamp;

  const request = store.findRequest(report.calibration_request_id);
  syncRequestStatus(store, report.calibration_request_id);
  const equipment = store.findEquipment(report.equipment_id);
  store.addAudit(
    actor,
    'report.submitted',
    `Report #${report.id} (version ${currentVersion?.version_number ?? 0}) submitted for ${request?.request_number ?? 'request'}.`,
    'CalibrationReport',
    report.id,
    { status: fromStatus },
    { status: report.status, request_status: request?.status, submission_count: report.submission_count },
  );
  store.notifyRoles(
    ['technical_reviewer', 'admin'],
    'report.submitted',
    'Report submitted for technical review',
    `${request?.request_number ?? 'Request'} - ${equipment?.name ?? 'Equipment'}: report submitted by ${actor.name}.`,
    {
      report_id: report.id,
      request_id: request?.id,
      request_number: request?.request_number,
      equipment_id: report.equipment_id,
    },
    actor.id,
  );
  return { report: presentReport(store, report, actor), replayed: false };
}

/* -------------------------------------------------------------------------- */
/* Review workflow                                                             */
/* -------------------------------------------------------------------------- */

export function startReview(store: MockStore, actor: UserRow, reportId: number): SubmitResult {
  if (!TECHNICAL_REVIEW_ROLES.includes(actor.role)) forbidden('This action is unauthorized.');
  const report = store.findReport(reportId);
  if (!report) notFound('No query results for model [CalibrationReport].');
  if (report.engineer_id === actor.id) {
    forbidden('You cannot review a report you authored.', 'SELF_APPROVAL_FORBIDDEN');
  }
  if (report.status === 'UNDER_TECHNICAL_REVIEW') {
    const pending = [...report.reviews].reverse().find((review) => review.stage === 'TECHNICAL' && review.decision === 'PENDING');
    if (pending && pending.reviewer?.id === actor.id) {
      return { report: presentReport(store, report, actor), replayed: true };
    }
    conflict('REVIEW_ALREADY_IN_PROGRESS', 'This report is already under technical review by another reviewer.', {
      reviewer_id: pending?.reviewer?.id ?? null,
    });
  }
  if (report.status !== 'SUBMITTED') {
    conflict('INVALID_STATE_TRANSITION', `Technical review can only be started for SUBMITTED reports (current status: ${report.status}).`, {
      entity: 'calibration_report',
      current_status: report.status,
      target_status: 'UNDER_TECHNICAL_REVIEW',
    });
  }
  const timestamp = bumpIso(report.updated_at);
  const fromStatus = report.status;
  report.status = 'UNDER_TECHNICAL_REVIEW';
  report.reviews.push({
    id: store.nextId('review'),
    calibration_report_id: report.id,
    calibration_report_version_id: report.current_version_id,
    stage: 'TECHNICAL',
    decision: 'PENDING',
    comments: null,
    reviewer: userSummary(actor),
    started_at: timestamp,
    decided_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  });
  report.updated_at = timestamp;
  const request = store.findRequest(report.calibration_request_id);
  syncRequestStatus(store, report.calibration_request_id);
  store.addAudit(actor, 'report.review_started', `Technical review started for report #${report.id}.`, 'CalibrationReport', report.id, { status: fromStatus }, { status: report.status });
  const engineer = store.findUser(report.engineer_id);
  const equipment = store.findEquipment(report.equipment_id);
  if (engineer) {
    store.addNotification(
      engineer.id,
      'report.review_started',
      'Technical review started',
      `${actor.name} started the technical review of your report for ${equipment?.name ?? 'equipment'} (${request?.request_number ?? ''}).`,
      { report_id: report.id, request_id: request?.id, request_number: request?.request_number },
    );
  }
  return { report: presentReport(store, report, actor), replayed: false };
}

function normalizeReviewPayload(actor: UserRow, payload: ReviewPayload): { approve: boolean; comments: string | null } {
  const decision = payload?.decision;
  const errors: Record<string, string[]> = {};
  if (decision !== 'approve' && decision !== 'return') {
    errors.decision = ['The selected decision is invalid.'];
  }
  const comments = text(payload?.comments);
  if (comments && comments.length > 5000) errors.comments = ['The comments may not be greater than 5000 characters.'];
  if (decision === 'return' && !comments) errors.comments = ['Comments are required when returning a report for correction.'];
  if (Object.keys(errors).length) validationError(errors);
  void actor;
  return { approve: decision === 'approve', comments };
}

export function reviewReport(store: MockStore, actor: UserRow, reportId: number, payload: ReviewPayload): CalibrationReport {
  if (!TECHNICAL_REVIEW_ROLES.includes(actor.role)) forbidden('This action is unauthorized.');
  const report = store.findReport(reportId);
  if (!report) notFound('No query results for model [CalibrationReport].');
  if (report.engineer_id === actor.id) forbidden('You cannot review or approve a report you authored.', 'SELF_APPROVAL_FORBIDDEN');
  if (report.status !== 'UNDER_TECHNICAL_REVIEW') {
    conflict(
      'INVALID_STATE_TRANSITION',
      `A technical review decision can only be recorded while the report is UNDER_TECHNICAL_REVIEW (current status: ${report.status}).`,
      { entity: 'calibration_report', current_status: report.status },
    );
  }
  const { approve, comments } = normalizeReviewPayload(actor, payload);
  const pending = [...report.reviews].reverse().find((review) => review.stage === 'TECHNICAL' && review.decision === 'PENDING');
  if (!pending) {
    conflict('REVIEW_NOT_STARTED', 'Technical review has not been started for this report. Start the review first.');
  }

  const timestamp = bumpIso(report.updated_at);
  const fromStatus = report.status;
  if (approve) {
    report.status = 'TECHNICALLY_APPROVED';
    report.technically_approved_at = timestamp;
    report.technically_approved_by_id = actor.id;
    pending.decision = 'APPROVED';
  } else {
    report.status = 'RETURNED_FOR_CORRECTION';
    pending.decision = 'RETURNED';
  }
  pending.comments = comments;
  pending.decided_at = timestamp;
  pending.updated_at = timestamp;
  report.updated_at = timestamp;

  const request = store.findRequest(report.calibration_request_id);
  syncRequestStatus(store, report.calibration_request_id);
  const equipment = store.findEquipment(report.equipment_id);
  const action = approve ? 'report.technically_approved' : 'report.returned_for_correction';
  store.addAudit(
    actor,
    action,
    approve ? `Report #${report.id} technically approved.` : `Report #${report.id} returned for correction.`,
    'CalibrationReport',
    report.id,
    { status: fromStatus },
    { status: report.status, request_status: request?.status, decision: pending.decision, comments },
  );
  notifyEngineerAndOperations(
    store,
    report,
    actor,
    approve ? 'report.technically_approved' : 'report.returned_for_correction',
    approve ? 'Report technically approved' : 'Report returned for correction',
    approve
      ? `Your report for ${equipment?.name ?? 'equipment'} (${request?.request_number ?? ''}) passed technical review.`
      : `Your report for ${equipment?.name ?? 'equipment'} (${request?.request_number ?? ''}) was returned for correction: ${comments}`,
    { comments },
  );
  return presentReport(store, report, actor);
}

function notifyEngineerAndOperations(
  store: MockStore,
  report: ReportRow,
  actor: UserRow,
  type: string,
  title: string,
  body: string,
  extra: Record<string, unknown> = {},
): void {
  const request = store.findRequest(report.calibration_request_id);
  const payload = {
    report_id: report.id,
    request_id: request?.id,
    request_number: request?.request_number,
    equipment_id: report.equipment_id,
    ...extra,
  };
  const engineerId = report.engineer_id;
  if (store.findUser(engineerId)) store.addNotification(engineerId, type, title, body, payload);
  store.notifyRoles(['customer_service', 'admin'], type, title, body, payload, actor.id);
}

export function finalApproval(store: MockStore, actor: UserRow, reportId: number, payload: ReviewPayload): CalibrationReport {
  if (!FINAL_APPROVAL_ROLES.includes(actor.role)) forbidden('This action is unauthorized.');
  const report = store.findReport(reportId);
  if (!report) notFound('No query results for model [CalibrationReport].');
  if (report.engineer_id === actor.id) forbidden('You cannot approve a report you authored.', 'SELF_APPROVAL_FORBIDDEN');
  if (report.technically_approved_by_id !== null && report.technically_approved_by_id === actor.id) {
    forbidden(
      'Final approval must be performed by a different person than the one who technically approved the report.',
      'SEPARATION_OF_DUTIES_VIOLATION',
    );
  }
  if (report.status !== 'TECHNICALLY_APPROVED' || report.technically_approved_by_id === null) {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Final approval can only be recorded for TECHNICALLY_APPROVED reports (current status: ${report.status}).`,
      { entity: 'calibration_report', current_status: report.status },
    );
  }
  const { approve, comments } = normalizeReviewPayload(actor, payload);
  const timestamp = bumpIso(report.updated_at);
  const fromStatus = report.status;
  const request = store.findRequest(report.calibration_request_id);
  const equipment = store.findEquipment(report.equipment_id);

  const review: ReportReview = {
    id: store.nextId('review'),
    calibration_report_id: report.id,
    calibration_report_version_id: report.current_version_id,
    stage: 'FINAL',
    decision: approve ? 'APPROVED' : 'RETURNED',
    comments,
    reviewer: userSummary(actor),
    started_at: timestamp,
    decided_at: timestamp,
    created_at: timestamp,
    updated_at: timestamp,
  };
  report.reviews.push(review);

  if (!approve) {
    report.status = 'RETURNED_FOR_CORRECTION';
    report.technically_approved_at = null;
    report.technically_approved_by_id = null;
    report.updated_at = timestamp;
    if (request) {
      syncRequestStatus(store, request.id);
    }
    store.addAudit(actor, 'report.final_returned', `Report #${report.id} returned for correction at final approval.`, 'CalibrationReport', report.id, { status: fromStatus }, { status: report.status, request_status: request?.status, comments });
    notifyEngineerAndOperations(
      store,
      report,
      actor,
      'report.final_returned',
      'Report returned for correction at final approval',
      `Your report for ${equipment?.name ?? 'equipment'} (${request?.request_number ?? ''}) was returned at final approval: ${comments}`,
      { comments, review_id: review.id },
    );
    return presentReport(store, report, actor);
  }

  report.status = 'FINAL_APPROVED';
  report.final_approved_at = timestamp;
  report.final_approved_by_id = actor.id;
  report.updated_at = timestamp;

  const certificate = issueCertificate(store, actor, report, timestamp);
  report.status = 'CERTIFICATE_ISSUED';
  report.updated_at = bumpIso(timestamp);

  if (request) {
    if (allReportsCertified(store, request)) {
      request.status = 'CERTIFICATE_ISSUED';
      request.updated_at = bumpIso(request.updated_at);
    } else {
      syncRequestStatus(store, request.id);
    }
  }

  store.addAudit(
    actor,
    'report.final_approved',
    `Report #${report.id} finally approved; certificate ${certificate.certificate_number} issued.`,
    'CalibrationReport',
    report.id,
    { status: fromStatus },
    { status: report.status, request_status: request?.status, comments, certificate_id: certificate.id, certificate_number: certificate.certificate_number },
  );
  store.addAudit(actor, 'certificate.issued', `Certificate ${certificate.certificate_number} issued.`, 'CertificateRecord', certificate.id, null, {
    certificate_number: certificate.certificate_number,
    verification_code: certificate.verification_code,
    equipment_id: report.equipment_id,
    status: certificate.status,
  });
  notifyEngineerAndOperations(
    store,
    report,
    actor,
    'report.final_approved',
    'Report finally approved & certificate issued',
    `Report for ${equipment?.name ?? 'equipment'} (${request?.request_number ?? ''}) received final approval. Certificate ${certificate.certificate_number} has been issued.`,
    { certificate_id: certificate.id, certificate_number: certificate.certificate_number },
  );
  if (request) {
    store.notifyOrganizationCustomers(
      request.organization_id,
      'certificate.issued',
      'Calibration certificate issued',
      `Certificate ${certificate.certificate_number} has been issued for ${equipment?.name ?? 'equipment'} (request ${request.request_number}).`,
      {
        certificate_id: certificate.id,
        certificate_number: certificate.certificate_number,
        request_id: request.id,
        equipment_id: report.equipment_id,
      },
      actor.id,
    );
  }
  return presentReport(store, report, actor);
}

function issueCertificate(store: MockStore, issuer: UserRow, report: ReportRow, timestamp: string): CertificateRow {
  const request = store.findRequest(report.calibration_request_id);
  const equipment = store.findEquipment(report.equipment_id);
  const version = report.versions.find((v) => v.id === report.current_version_id);
  const year = new Date().getFullYear();
  const prefix = `CERT-${year}-`;
  const sequence = store.certificates.filter((cert) => cert.certificate_number.startsWith(prefix)).length + 1;
  const codePart = () => Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const verificationCode = `${codePart()}-${codePart()}-${codePart()}`;

  const row: CertificateRow = {
    id: store.nextId('certificate'),
    certificate_number: `${prefix}${String(sequence).padStart(5, '0')}`,
    verification_code: verificationCode,
    status: 'ISSUED' as const,
    issued_at: timestamp,
    calibration_report_id: report.id,
    calibration_request_id: report.calibration_request_id,
    equipment_id: report.equipment_id,
    organization_id: request?.organization_id ?? 0,
    issued_by_id: issuer.id,
    revoked_at: null,
    revocation_reason: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.certificates.push(row);

  if (equipment && version) {
    equipment.last_calibration_date = version.calibration_date;
    equipment.next_calibration_due_date = version.next_due_date;
    equipment.updated_at = timestamp;
  }
  return row;
}
