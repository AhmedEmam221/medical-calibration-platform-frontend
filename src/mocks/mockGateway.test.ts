import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiGateway } from '../services/gateway';
import { ApiError } from '../services/apiClient';
import { clearStoredSession, setStoredSession } from '../services/session';
import { readBlobText } from '../test/helpers';
import type {
  CalibrationReport,
  Certificate,
  ReportContentPayload,
  ReviewAction,
  User,
} from '../types/api';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoStoreSummary, seedDemoStore } from './fixtures';
import { createMockGateway } from './mockGateway';
import type { MockStore, UserRow } from './store';

const EMAIL = {
  admin: 'admin@demo.medcalibrate.test',
  ops: 'ops@demo.medcalibrate.test',
  engineer1: 'engineer@demo.medcalibrate.test',
  engineer2: 'engineer2@demo.medcalibrate.test',
  reviewer: 'reviewer@demo.medcalibrate.test',
  approver: 'approver@demo.medcalibrate.test',
  customer1: 'customer@demo.medcalibrate.test',
  customer2: 'customer2@demo.medcalibrate.test',
} as const;

async function expectApiError(promise: Promise<unknown>, status: number, code?: string): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(status);
    if (code !== undefined) expect(apiError.code).toBe(code);
    return apiError;
  }
  throw new Error(`Expected the promise to reject with ApiError(status ${status}${code ? `, ${code}` : ''}).`);
}

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(days: number): string {
  const now = new Date();
  return isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12));
}

/** A complete, valid set of report content used for report creation / updates. */
function validContent(overrides: Partial<ReportContentPayload> = {}): ReportContentPayload {
  const now = new Date();
  const calibrationDate = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
  const nextDue = isoDate(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 1, 12));
  return {
    calibration_date: calibrationDate,
    next_due_date: nextDue,
    overall_result: 'PASS',
    summary: 'Verified against the manufacturer specification; all tested parameters are within tolerance.',
    environmental_conditions: { temperature_c: 22.5, humidity_percent: 45 },
    standards_used: [
      {
        name: 'Fluke Biomedical ESA620 Electrical Safety Analyzer',
        certificate_number: 'STD-ESA620-2026-014',
        valid_until: addDays(180),
      },
    ],
    measurements: [
      {
        parameter_name: 'Flow rate accuracy',
        unit: 'mL/h',
        reference_value: 25,
        measured_value: 24.8,
        tolerance_min: 24,
        tolerance_max: 26,
      },
    ],
    ...overrides,
  };
}

/** Returns the most recently recorded review for a report. */
function lastReview(report: CalibrationReport) {
  return report.reviews[report.reviews.length - 1];
}

/** Rebuilds a valid content payload from the current version of an existing report. */
function contentFromReport(report: CalibrationReport, summary?: string): ReportContentPayload {
  const version = report.current_version;
  if (!version) throw new Error(`Report ${report.id} has no current version.`);
  return {
    calibration_date: version.calibration_date as string,
    next_due_date: version.next_due_date as string,
    overall_result: version.overall_result ?? 'PASS',
    summary: summary ?? version.summary ?? 'Summary text for the report.',
    environmental_conditions: version.environmental_conditions,
    standards_used: version.standards_used,
    measurements: version.measurements.map((measurement) => ({
      parameter_name: measurement.parameter_name,
      unit: measurement.unit,
      reference_value: measurement.reference_value,
      measured_value: measurement.measured_value,
      tolerance_min: measurement.tolerance_min,
      tolerance_max: measurement.tolerance_max,
      remarks: measurement.remarks,
    })),
  };
}

let store: MockStore;
let gateway: ApiGateway;

beforeEach(() => {
  clearStoredSession();
  store = seedDemoStore();
  gateway = createMockGateway(store);
});

interface SignedIn {
  id: number;
  token: string;
  user: User;
}

/** Signs in through the gateway and stores the token exactly like AuthProvider does. */
async function signIn(email: string): Promise<SignedIn> {
  const result = await gateway.auth.login({ email, password: DEMO_PASSWORD, device_name: 'vitest' });
  setStoredSession(result.token, result.user);
  return { id: result.user.id, token: result.token, user: result.user };
}

describe('demo seed', () => {
  it('seeds a complete, internally consistent store', () => {
    expect(demoStoreSummary(store)).toEqual({
      organizations: 3,
      branches: 3,
      users: 8,
      equipment: 13,
      requests: 11,
      reports: 7,
      certificates: 2,
      adminOpenRequests: 9,
    });
  });

  it('publishes seven demo portal accounts and keeps the second engineer sign-in capable', async () => {
    expect(DEMO_ACCOUNTS).toHaveLength(7);
    expect(new Set(DEMO_ACCOUNTS.map((account) => account.email)).size).toBe(7);
    expect(DEMO_ACCOUNTS.some((account) => account.role === 'field_engineer')).toBe(true);
    expect(DEMO_ACCOUNTS.some((account) => account.email === EMAIL.engineer2)).toBe(false);

    for (const account of DEMO_ACCOUNTS) {
      const result = await gateway.auth.login({ email: account.email, password: DEMO_PASSWORD });
      expect(result.token).toMatch(/^demo-token-\d+-/);
      expect(result.token_type).toBe('Bearer');
      expect(result.user.role).toBe(account.role);
      expect(result.user.name).toBe(account.name);
    }

    const hidden = await gateway.auth.login({ email: EMAIL.engineer2, password: DEMO_PASSWORD });
    expect(hidden.user.name).toBe('Youssef Adel');
    expect(hidden.user.role).toBe('field_engineer');
  });
});

describe('authentication and session handling', () => {
  it('signs in with demo credentials and exposes the signed-in profile through me()', async () => {
    const admin = await signIn(EMAIL.admin);

    expect(admin.user.name).toBe('Omar Khaled');
    expect(admin.user.role).toBe('admin');
    expect(admin.user.organization?.name).toBe('Northstar Calibration Labs');
    expect(admin.user.organization_ids).toHaveLength(1);

    const me = await gateway.auth.me();
    expect(me.id).toBe(admin.id);
    expect(me.email).toBe(EMAIL.admin);
    expect(me.role).toBe('admin');
  });

  it('rejects bad credentials with 401 INVALID_CREDENTIALS and validates empty payloads', async () => {
    const wrongPassword = await expectApiError(
      gateway.auth.login({ email: EMAIL.admin, password: 'not-the-password' }),
      401,
      'INVALID_CREDENTIALS',
    );
    expect(wrongPassword.message).toBe('The provided email or password is incorrect.');
    expect(wrongPassword.isUnauthorized).toBe(true);

    await expectApiError(
      gateway.auth.login({ email: 'nobody@demo.medcalibrate.test', password: DEMO_PASSWORD }),
      401,
      'INVALID_CREDENTIALS',
    );

    const empty = await expectApiError(gateway.auth.login({ email: '', password: '' }), 422, 'VALIDATION_ERROR');
    expect(empty.fieldErrors.email).toEqual(['The email field is required.']);
    expect(empty.fieldErrors.password).toEqual(['The password field is required.']);
  });

  it('requires a valid token for protected calls', async () => {
    const missing = await expectApiError(gateway.auth.me(), 401, 'UNAUTHENTICATED');
    expect(missing.message).toBe('Unauthenticated.');

    // A demo-format token that names a user who does not exist is rejected.
    setStoredSession('demo-token-999-forged', { id: 999 });
    await expectApiError(gateway.auth.me(), 401, 'UNAUTHENTICATED');

    setStoredSession('not-a-demo-token', { id: 1 });
    await expectApiError(gateway.dashboard.admin(), 401, 'UNAUTHENTICATED');
  });

  it('revokes the token on logout permanently, even if the old token string is replayed', async () => {
    const admin = await signIn(EMAIL.admin);
    await gateway.auth.logout();

    expect(store.activeTokens.has(admin.token)).toBe(false);
    expect(sessionStorage.getItem('medcalibrate.auth.token')).toBe(admin.token);

    // A stale tab that still holds the revoked token must not be able to use it.
    await expectApiError(gateway.auth.me(), 401, 'UNAUTHENTICATED');
    expect(store.activeTokens.has(admin.token)).toBe(false);

    clearStoredSession();
    await expectApiError(gateway.auth.me(), 401, 'UNAUTHENTICATED');
  });

  it('revives an active demo token after a simulated browser reload (fresh in-memory store)', async () => {
    const engineer = await signIn(EMAIL.engineer1);

    // Reloading the demo tab recreates the in-memory store but sessionStorage survives.
    const reloadedStore = seedDemoStore();
    const reloadedGateway = createMockGateway(reloadedStore);
    const me = await reloadedGateway.auth.me();

    expect(me.id).toBe(engineer.id);
    expect(me.name).toBe('Karim Nabil');
    expect(reloadedStore.activeTokens.has(engineer.token)).toBe(true);
  });
});

describe('customer isolation', () => {
  const orgId = (code: string) => store.organizations.find((org) => org.code === code)!.id;

  it('scopes every catalog, request, report and certificate list to the customer organization', async () => {
    const nadia = await signIn(EMAIL.customer1);
    const me = await gateway.auth.me();
    const nchOrgId = orgId('NCH');

    expect(me.organization_id).toBe(nchOrgId);
    expect(me.role).toBe('customer');
    expect(me.organization_ids).toEqual([nchOrgId]);

    const organizations = await gateway.organizations.list({ per_page: 100 });
    expect(organizations.meta.total).toBe(1);
    expect(organizations.data.map((org) => org.id)).toEqual([nchOrgId]);

    const branches = await gateway.branches.list({ per_page: 100 });
    expect(branches.meta.total).toBe(2);
    expect(branches.data.every((branch) => branch.organization_id === nchOrgId)).toBe(true);

    const equipment = await gateway.equipment.list({ per_page: 100 });
    expect(equipment.meta.total).toBe(8);
    expect(equipment.data.every((item) => item.organization_id === nchOrgId)).toBe(true);

    const requests = await gateway.requests.list({ per_page: 100 });
    expect(requests.meta.total).toBe(6);
    expect(requests.data.every((request) => request.organization_id === nchOrgId)).toBe(true);
    expect(requests.data.map((request) => request.id).sort((a, b) => a - b)).toEqual([1, 2, 5, 7, 8, 10]);

    const reports = await gateway.reports.list({ per_page: 100 });
    expect(reports.meta.total).toBe(4);
    expect(reports.data.map((report) => report.id).sort((a, b) => a - b)).toEqual([2, 3, 5, 6]);
    for (const report of reports.data) {
      expect(['SUBMITTED', 'UNDER_TECHNICAL_REVIEW', 'TECHNICALLY_APPROVED', 'FINAL_APPROVED', 'CERTIFICATE_ISSUED']).toContain(
        report.status,
      );
      expect(report.request?.organization_id).toBe(nchOrgId);
    }

    const certificates = await gateway.certificates.list({ per_page: 100 });
    expect(certificates.meta.total).toBe(2);
    expect(certificates.data.every((certificate) => certificate.organization?.id === nchOrgId)).toBe(true);

    const dashboard = await gateway.dashboard.customer();
    expect(dashboard.equipment.total).toBe(8);
    expect(dashboard.requests.total).toBe(6);
    expect(dashboard.certificates.total).toBe(2);
    expect(dashboard.recent_certificates.every((item) => item.organization?.id === nchOrgId)).toBe(true);
    expect(nadia.id).toBe(me.id);
  });

  it('returns 403 when a customer requests another organization’s records by ID', async () => {
    await signIn(EMAIL.customer1);
    const ddcOrgId = orgId('DDC');
    const ddcBranch = store.branches.find((branch) => branch.organization_id === ddcOrgId)!;
    const ddcEquipment = store.equipment.find((item) => item.organization_id === ddcOrgId)!;

    const equipmentError = await expectApiError(gateway.equipment.get(ddcEquipment.id), 403, 'FORBIDDEN');
    expect(equipmentError.isForbidden).toBe(true);
    await expectApiError(gateway.requests.get(3), 403, 'FORBIDDEN');
    await expectApiError(gateway.branches.get(ddcBranch.id), 403, 'FORBIDDEN');
    await expectApiError(gateway.organizations.get(ddcOrgId), 403, 'FORBIDDEN');
    await expectApiError(gateway.equipment.history(ddcEquipment.id), 403, 'FORBIDDEN');

    // DDC draft report 1, technically approved report 4 and returned report 7 are all inaccessible.
    await expectApiError(gateway.reports.get(1), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.get(4), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.get(7), 403, 'FORBIDDEN');

    // Own, customer-visible reports remain accessible.
    const submitted = await gateway.reports.get(2);
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.permissions).toEqual({
      can_edit: false,
      can_submit: false,
      can_start_review: false,
      can_review: false,
      can_final_approve: false,
    });
    const underReview = await gateway.reports.get(3);
    expect(underReview.status).toBe('UNDER_TECHNICAL_REVIEW');
  });

  it('isolates the second customer in the opposite direction', async () => {
    await signIn(EMAIL.customer2);
    const ddcOrgId = orgId('DDC');

    const organizations = await gateway.organizations.list({ per_page: 100 });
    expect(organizations.data.map((org) => org.id)).toEqual([ddcOrgId]);

    const branches = await gateway.branches.list({ per_page: 100 });
    expect(branches.meta.total).toBe(1);
    expect(branches.data[0].organization_id).toBe(ddcOrgId);

    const equipment = await gateway.equipment.list({ per_page: 100 });
    expect(equipment.meta.total).toBe(5);
    expect(equipment.data.every((item) => item.organization_id === ddcOrgId)).toBe(true);

    const requests = await gateway.requests.list({ per_page: 100 });
    expect(requests.meta.total).toBe(5);
    expect(requests.data.every((request) => request.organization_id === ddcOrgId)).toBe(true);
    expect(requests.data.map((request) => request.id).sort((a, b) => a - b)).toEqual([3, 4, 6, 9, 11]);

    // DDC has no certificates; NCH certificates must not leak.
    const certificates = await gateway.certificates.list({ per_page: 100 });
    expect(certificates.meta.total).toBe(0);
    expect(certificates.data).toEqual([]);
    await expectApiError(gateway.certificates.get(1), 403, 'FORBIDDEN');

    // Only the technically approved DDC report is customer-visible.
    const reports = await gateway.reports.list({ per_page: 100 });
    expect(reports.meta.total).toBe(1);
    expect(reports.data[0].id).toBe(4);
    expect((await gateway.reports.get(4)).status).toBe('TECHNICALLY_APPROVED');
    await expectApiError(gateway.reports.get(1), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.get(7), 403, 'FORBIDDEN');

    const nchOrgId = orgId('NCH');
    const nchEquipment = store.equipment.find((item) => item.organization_id === nchOrgId)!;
    await expectApiError(gateway.equipment.get(nchEquipment.id), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.get(1), 403, 'FORBIDDEN');
  });

  it('stops customers from using staff endpoints or creating requests for another organization', async () => {
    await signIn(EMAIL.customer1);
    const nchOrgId = orgId('NCH');
    const ddcOrgId = orgId('DDC');
    const nchBranch = store.branches.find((branch) => branch.organization_id === nchOrgId)!;
    const ddcBranch = store.branches.find((branch) => branch.organization_id === ddcOrgId)!;
    const nchEquipment = store.equipment.find((item) => item.organization_id === nchOrgId)!;
    const ddcEquipment = store.equipment.find((item) => item.organization_id === ddcOrgId)!;

    await expectApiError(gateway.dashboard.admin(), 403, 'FORBIDDEN');
    await expectApiError(gateway.dashboard.engineer(), 403, 'FORBIDDEN');
    await expectApiError(gateway.engineer.tasks(), 403, 'FORBIDDEN');
    await expectApiError(gateway.auditLogs.list(), 403, 'FORBIDDEN');
    await expectApiError(gateway.organizations.create({ name: 'Rogue Clinic', type: 'customer' }), 403, 'FORBIDDEN');
    await expectApiError(gateway.organizations.update(nchOrgId, { name: 'Renamed' }), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.acknowledge(1), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.schedule(1, { scheduled_date: addDays(2) }), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.assignEngineer(1, { engineer_id: 3 }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.startReview(2), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.review(3, { decision: 'approve' }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.finalApproval(4, { decision: 'approve' }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.pendingReview(), 403, 'FORBIDDEN');

    // Creating for another organization is forbidden outright.
    await expectApiError(
      gateway.requests.create({
        organization_id: ddcOrgId,
        branch_id: ddcBranch.id,
        equipment_ids: [ddcEquipment.id],
      }),
      403,
      'FORBIDDEN',
    );

    // Claiming your own organization with another organization's equipment fails validation.
    const mismatched = await expectApiError(
      gateway.requests.create({
        organization_id: nchOrgId,
        branch_id: nchBranch.id,
        equipment_ids: [ddcEquipment.id],
      }),
      422,
      'VALIDATION_ERROR',
    );
    expect(mismatched.fieldErrors.equipment_ids).toEqual([
      'All selected equipment must belong to the request organization.',
    ]);

    // A valid customer request is always bound to the customer's own organization.
    const created = await gateway.requests.create({
      branch_id: nchBranch.id,
      equipment_ids: [nchEquipment.id],
      priority: 'NORMAL',
      description: 'Routine calibration requested through the customer isolation test.',
    });
    expect(created.organization_id).toBe(nchOrgId);
    expect(created.status).toBe('NEW');
    expect(created.request_number).toMatch(/^CR-\d{4}-\d{5}$/);
  });
});

describe('field engineer scoping', () => {
  it('shows each engineer only their own tasks, reports and certificates', async () => {
    const karim = await signIn(EMAIL.engineer1);
    expect(karim.id).toBe(3);

    const tasks = await gateway.engineer.tasks({ per_page: 100 });
    expect(tasks.meta.total).toBe(4);
    expect(tasks.data.map((task) => task.id).sort((a, b) => a - b)).toEqual([5, 6, 10, 11]);
    expect(tasks.data.every((task) => task.active_assignment?.engineer?.id === karim.id)).toBe(true);

    expect((await gateway.engineer.task(5)).id).toBe(5);
    const foreignTask = await expectApiError(gateway.engineer.task(7), 403, 'FORBIDDEN');
    expect(foreignTask.message).toBe('This calibration task is not assigned to you.');
    await expectApiError(gateway.engineer.startTask(7), 403, 'FORBIDDEN');

    // The generic requests list is scoped to the engineer's active assignments too.
    const requests = await gateway.requests.list({ per_page: 100 });
    expect(requests.data.map((request) => request.id).sort((a, b) => a - b)).toEqual([5, 6, 10, 11]);

    const reports = await gateway.reports.list({ per_page: 100 });
    expect(reports.data.map((report) => report.id).sort((a, b) => a - b)).toEqual([1, 5, 6, 7]);
    expect(reports.data.every((report) => report.engineer_id === karim.id)).toBe(true);
    await expectApiError(gateway.reports.get(2), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.updateDraft(2, validContent()), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.submit(2, {}), 403, 'FORBIDDEN');

    const certificates = await gateway.certificates.list({ per_page: 100 });
    expect(certificates.meta.total).toBe(2);

    const dashboard = await gateway.dashboard.engineer();
    expect(dashboard.tasks.total).toBe(4);
    expect(dashboard.reports.total).toBe(4);
    expect(dashboard.editable_reports.map((report) => report.id).sort((a, b) => a - b)).toEqual([1, 7]);
    expect(dashboard.scheduled_visits.map((request) => request.id)).toEqual([5]);

    // The second engineer sees a completely different workload.
    const youssef = await signIn(EMAIL.engineer2);
    expect(youssef.id).toBe(4);
    const otherTasks = await gateway.engineer.tasks({ per_page: 100 });
    expect(otherTasks.meta.total).toBe(3);
    expect(otherTasks.data.map((task) => task.id).sort((a, b) => a - b)).toEqual([7, 8, 9]);
    expect((await gateway.engineer.task(7)).id).toBe(7);
    await expectApiError(gateway.engineer.task(11), 403, 'FORBIDDEN');
    const otherReports = await gateway.reports.list({ per_page: 100 });
    expect(otherReports.data.map((report) => report.id).sort((a, b) => a - b)).toEqual([2, 3, 4]);
    const otherCertificates = await gateway.certificates.list({ per_page: 100 });
    expect(otherCertificates.meta.total).toBe(0);
    await expectApiError(gateway.certificates.get(1), 403, 'FORBIDDEN');
  });

  it('denies staff-only endpoints to field engineers', async () => {
    await signIn(EMAIL.engineer1);

    await expectApiError(gateway.dashboard.admin(), 403, 'FORBIDDEN');
    await expectApiError(gateway.organizations.list(), 403, 'FORBIDDEN');
    await expectApiError(gateway.organizations.get(2), 403, 'FORBIDDEN');
    await expectApiError(gateway.auditLogs.list(), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.acknowledge(1), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.schedule(1, { scheduled_date: addDays(2) }), 403, 'FORBIDDEN');
    await expectApiError(gateway.requests.assignEngineer(1, { engineer_id: 3 }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.startReview(2), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.review(3, { decision: 'approve' }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.finalApproval(4, { decision: 'approve' }), 403, 'FORBIDDEN');

    // Starting a task requires being the active assignee.
    await expectApiError(gateway.engineer.startTask(7), 403, 'FORBIDDEN');
    // Creating a report requires being the request's active assignee.
    const requestItem = store.findRequest(7)!.items[0];
    const error = await expectApiError(
      gateway.reports.create(7, { equipment_id: requestItem.equipment_id, ...validContent() }),
      403,
      'FORBIDDEN',
    );
    expect(error.message).toBe('Only the assigned engineer can create reports for this request.');
  });
});

describe('engineer directory', () => {
  it('lists active field engineers for admin and customer service with filters and pagination', async () => {
    for (const email of [EMAIL.admin, EMAIL.ops]) {
      await signIn(email);
      const active = await gateway.engineers.list({ is_active: true, per_page: 100 });
      expect(active.meta.total).toBe(2);
      expect(active.data.map((engineer) => engineer.name)).toEqual(['Karim Nabil', 'Youssef Adel']);
      expect(active.data.every((engineer) => engineer.role === 'field_engineer' && engineer.is_active)).toBe(true);
      expect(active.data.every((engineer) => !('password' in engineer))).toBe(true);

      const searched = await gateway.engineers.list({ search: 'engineer2@demo' });
      expect(searched.data.map((engineer) => engineer.id)).toEqual([4]);

      const inactive = await gateway.engineers.list({ is_active: false });
      expect(inactive.meta.total).toBe(0);

      const firstPage = await gateway.engineers.list({ per_page: 1, page: 2 });
      expect(firstPage.data.map((engineer) => engineer.name)).toEqual(['Youssef Adel']);
      expect(firstPage.meta).toMatchObject({ current_page: 2, per_page: 1, total: 2, last_page: 2, from: 2, to: 2 });
    }
  });

  it('denies the engineer directory to non-staff roles and field engineers', async () => {
    for (const email of [EMAIL.reviewer, EMAIL.approver, EMAIL.customer1, EMAIL.engineer1]) {
      await signIn(email);
      await expectApiError(gateway.engineers.list(), 403, 'FORBIDDEN');
    }
  });
});

describe('workflow rules', () => {
  it('requires the technical review to be claimed before a decision, and prevents duplicate claims', async () => {
    await signIn(EMAIL.reviewer);

    const notStarted = await expectApiError(
      gateway.reports.review(2, { decision: 'approve', comments: 'Looks good.' }),
      409,
      'INVALID_STATE_TRANSITION',
    );
    expect(notStarted.message).toContain('UNDER_TECHNICAL_REVIEW');

    const started = await gateway.reports.startReview(2);
    expect(started.replayed).toBe(false);
    expect(started.report.status).toBe('UNDER_TECHNICAL_REVIEW');
    expect(lastReview(started.report)).toMatchObject({ stage: 'TECHNICAL', decision: 'PENDING' });
    expect((await gateway.requests.get(7)).status).toBe('TECHNICAL_REVIEW');

    // Re-claiming by the same reviewer is an idempotent replay.
    const reclaimed = await gateway.reports.startReview(2);
    expect(reclaimed.replayed).toBe(true);
    expect(reclaimed.report.status).toBe('UNDER_TECHNICAL_REVIEW');
    expect(reclaimed.report.reviews).toHaveLength(1);

    // A second reviewer cannot hijack the in-progress review.
    await signIn(EMAIL.admin);
    const conflict = await expectApiError(gateway.reports.startReview(2), 409, 'REVIEW_ALREADY_IN_PROGRESS');
    expect(conflict.details.reviewer_id).toBe(5);
    await expectApiError(gateway.reports.startReview(3), 409, 'REVIEW_ALREADY_IN_PROGRESS');

    // Operations staff can never review.
    await signIn(EMAIL.ops);
    await expectApiError(gateway.reports.startReview(2), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.review(2, { decision: 'approve' }), 403, 'FORBIDDEN');

    // The claiming reviewer completes the technical approval.
    await signIn(EMAIL.reviewer);
    const approved = await gateway.reports.review(2, { decision: 'approve', comments: 'Calibration evidence is complete.' });
    expect(approved.status).toBe('TECHNICALLY_APPROVED');
    expect(approved.technically_approved_by?.name).toBe('Dr. Salma Farid');
    expect(lastReview(approved)).toMatchObject({
      stage: 'TECHNICAL',
      decision: 'APPROVED',
      comments: 'Calibration evidence is complete.',
    });
    expect((await gateway.requests.get(7)).status).toBe('TECHNICALLY_APPROVED');
  });

  it('enforces separation of duties and issues the certificate on final approval', async () => {
    const admin = await signIn(EMAIL.admin);
    expect(admin.id).toBe(1);

    const adminQueue = await gateway.reports.pendingReview({ per_page: 100 });
    expect(adminQueue.meta.stages).toEqual(['technical', 'final']);
    expect(adminQueue.data.map((report) => report.id).sort((a, b) => a - b)).toEqual([2, 3, 4]);

    // The admin may act as technical reviewer...
    await gateway.reports.startReview(2);
    const technicallyApproved = await gateway.reports.review(2, {
      decision: 'approve',
      comments: 'Technically sound; flows and pressures are within tolerance.',
    });
    expect(technicallyApproved.status).toBe('TECHNICALLY_APPROVED');
    expect(technicallyApproved.technically_approved_by?.id).toBe(admin.id);
    const approvedVersion = technicallyApproved.current_version!;
    const requestBeforeFinal = await gateway.requests.get(7);
    expect(requestBeforeFinal.status).toBe('TECHNICALLY_APPROVED');

    // ...but must not give final approval to a report they technically approved themselves.
    const sod = await expectApiError(
      gateway.reports.finalApproval(2, { decision: 'approve', comments: 'Self approval attempt.' }),
      403,
      'SEPARATION_OF_DUTIES_VIOLATION',
    );
    expect(sod.message).toBe(
      'Final approval must be performed by a different person than the one who technically approved the report.',
    );
    expect((await gateway.reports.get(2)).status).toBe('TECHNICALLY_APPROVED');
    expect(store.certificates).toHaveLength(2);

    // The technical reviewer role cannot give final approval at all.
    await signIn(EMAIL.reviewer);
    const forbiddenFinal = await expectApiError(
      gateway.reports.finalApproval(2, { decision: 'approve', comments: 'Not my stage.' }),
      403,
      'FORBIDDEN',
    );
    expect(forbiddenFinal.message).toBe('This action is unauthorized.');

    // Final approver sees only the final-approval queue, including reports 2 and 4.
    const approver = await signIn(EMAIL.approver);
    expect(approver.id).toBe(6);
    const finalQueue = await gateway.reports.pendingReview({ per_page: 100 });
    expect(finalQueue.meta.stages).toEqual(['final']);
    expect(finalQueue.data.map((report) => report.id).sort((a, b) => a - b)).toEqual([2, 4]);

    const reportForApprover = await gateway.reports.get(2);
    expect(reportForApprover.permissions.can_final_approve).toBe(true);
    expect(reportForApprover.permissions.can_review).toBe(false);

    const approvedReport = await gateway.reports.finalApproval(2, {
      decision: 'approve',
      comments: 'Approved for certificate release.',
    });

    expect(approvedReport.status).toBe('CERTIFICATE_ISSUED');
    expect(approvedReport.final_approved_by?.name).toBe('Hossam El-Din');
    expect(approvedReport.final_approved_at).toBeTruthy();
    expect(approvedReport.certificate).not.toBeNull();

    const certificate = approvedReport.certificate as Certificate;
    expect(certificate.status).toBe('ISSUED');
    expect(certificate.issued_at).toBeTruthy();
    expect(certificate.verification_code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(certificate.certificate_number).toMatch(/^CERT-\d{4}-\d{5}$/);
    expect(certificate.equipment?.name).toBe('Infusion Pump IP-204');
    expect(certificate.organization?.name).toBe('Nile Care Hospital');
    expect(certificate.issued_by?.name).toBe('Hossam El-Din');
    expect(certificate.calibration_report_id).toBe(2);
    expect(certificate.calibration_request_id).toBe(7);

    const listed = await gateway.certificates.list({ per_page: 100 });
    expect(listed.meta.total).toBe(3);
    expect(listed.data.map((item) => item.id)).toContain(certificate.id);

    // The request becomes CERTIFICATE_ISSUED once every report on it is certified.
    const certifiedRequest = await gateway.requests.get(7);
    expect(certifiedRequest.status).toBe('CERTIFICATE_ISSUED');
    expect(certifiedRequest.certificates.map((item) => item.id)).toEqual([certificate.id]);

    // Equipment calibration dates are updated from the issued report version.
    const equipment = await gateway.equipment.get(certificate.equipment!.id);
    expect(equipment.last_calibration_date).toBe(approvedVersion.calibration_date);
    expect(equipment.next_calibration_due_date).toBe(approvedVersion.next_due_date);
    expect(equipment.equipment_operational_status).toBe('operational');

    // The queue is now empty for this approver; the report left the pending queues.
    expect((await gateway.reports.pendingReview({ per_page: 100 })).data.map((report) => report.id)).toEqual([4]);
  });

  it('requires comments to return a report and records the return at technical review', async () => {
    await signIn(EMAIL.reviewer);

    const before = await gateway.reports.get(3);
    expect(before.status).toBe('UNDER_TECHNICAL_REVIEW');
    expect(before.permissions.can_review).toBe(true);

    const missing = await expectApiError(
      gateway.reports.review(3, { decision: 'return', comments: '   ' }),
      422,
      'VALIDATION_ERROR',
    );
    expect(missing.fieldErrors.comments).toEqual(['Comments are required when returning a report for correction.']);

    const invalidDecision = await expectApiError(
      gateway.reports.review(3, { decision: 'reject' as unknown as ReviewAction, comments: 'No such decision.' }),
      422,
      'VALIDATION_ERROR',
    );
    expect(invalidDecision.fieldErrors.decision).toEqual(['The selected decision is invalid.']);

    // Rejected validation leaves the report under review.
    expect((await gateway.reports.get(3)).status).toBe('UNDER_TECHNICAL_REVIEW');

    const comment = 'Repeat the SpO2 accuracy check with a calibrated simulator and attach the corrected trace.';
    const returned = await gateway.reports.review(3, { decision: 'return', comments: comment });

    expect(returned.status).toBe('RETURNED_FOR_CORRECTION');
    expect(returned.permissions.can_review).toBe(false);
    expect(returned.technically_approved_by).toBeNull();
    expect(lastReview(returned)).toMatchObject({
      stage: 'TECHNICAL',
      decision: 'RETURNED',
      comments: comment,
      reviewer: expect.objectContaining({ name: 'Dr. Salma Farid' }),
    });
    expect((await gateway.requests.get(8)).status).toBe('RETURNED_FOR_CORRECTION');

    // The engineer is notified so they can revise the report.
    await signIn(EMAIL.engineer2);
    const notifications = await gateway.notifications.list({ per_page: 100 });
    const returnedNotice = notifications.data.find((item) => item.type === 'report.returned_for_correction');
    expect(returnedNotice).toBeDefined();
    expect(returnedNotice?.body).toContain(comment);
    expect(returnedNotice?.data).toMatchObject({ report_id: 3, request_id: 8 });
  });

  it('requires comments when the final approver returns a report for correction', async () => {
    await signIn(EMAIL.approver);

    const before = await gateway.reports.get(4);
    expect(before.status).toBe('TECHNICALLY_APPROVED');
    expect(before.permissions.can_final_approve).toBe(true);

    const missing = await expectApiError(
      gateway.reports.finalApproval(4, { decision: 'return', comments: '' }),
      422,
      'VALIDATION_ERROR',
    );
    expect(missing.fieldErrors.comments).toEqual(['Comments are required when returning a report for correction.']);

    const comment = 'The chamber pressure trace is missing the hold phase; correct and resubmit.';
    const returned = await gateway.reports.finalApproval(4, { decision: 'return', comments: comment });

    expect(returned.status).toBe('RETURNED_FOR_CORRECTION');
    expect(returned.technically_approved_by).toBeNull();
    expect(returned.final_approved_by).toBeNull();
    expect(returned.certificate).toBeNull();
    expect(lastReview(returned)).toMatchObject({ stage: 'FINAL', decision: 'RETURNED', comments: comment });
    expect(store.certificates).toHaveLength(2);
    expect((await gateway.requests.get(9)).status).toBe('RETURNED_FOR_CORRECTION');
  });

  it('handles the returned-report revision flow through to certificate issuance', async () => {
    const karim = await signIn(EMAIL.engineer1);
    const original = await gateway.reports.get(7);
    expect(original.status).toBe('RETURNED_FOR_CORRECTION');
    expect(original.submission_count).toBe(1);
    expect(original.current_version?.version_number).toBe(1);
    expect(lastReview(original)).toMatchObject({ stage: 'TECHNICAL', decision: 'RETURNED' });
    expect(original.permissions.can_edit).toBe(true);

    // Resubmitting without revising the content is rejected.
    const unavailable = await expectApiError(gateway.reports.submit(7, {}), 409, 'REVISION_REQUIRED');
    expect(unavailable.message).toBe('This report was returned for correction. Update the draft before resubmitting.');
    await expectApiError(gateway.reports.submit(7, { idempotency_key: 'fresh-key' }), 409, 'REVISION_REQUIRED');

    const now = new Date();
    const calibrationDate = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14, 12));
    const dueDate = isoDate(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 14, 12));
    const base = contentFromReport(original);
    const revisedMeasurements = base.measurements.map((measurement, index) =>
      index === 1
        ? {
            ...measurement,
            measured_value: 14100,
            tolerance_min: 13500,
            tolerance_max: 14500,
            remarks: 'Rotor and tachometer inspected; measurement repeated after service.',
          }
        : measurement,
    );

    // Optimistic concurrency: a stale expected_updated_at is rejected.
    const stale = await expectApiError(
      gateway.reports.updateDraft(7, {
        ...base,
        measurements: revisedMeasurements,
        expected_updated_at: '2000-01-01T00:00:00.000Z',
      }),
      409,
      'STALE_WRITE',
    );
    expect(stale.details).toMatchObject({ entity: 'calibration_report', report_id: 7 });

    const updated = await gateway.reports.updateDraft(7, {
      ...base,
      calibration_date: calibrationDate,
      next_due_date: dueDate,
      summary: 'High-speed check repeated after rotor inspection: 14,100 rpm, within the 13,500–14,500 rpm tolerance.',
      measurements: revisedMeasurements,
      expected_updated_at: original.updated_at,
    });

    expect(updated.status).toBe('RETURNED_FOR_CORRECTION');
    expect(updated.current_version?.version_number).toBe(2);
    expect(updated.current_version?.is_submitted).toBe(false);
    expect(updated.versions).toHaveLength(2);
    expect(updated.versions[0].is_submitted).toBe(true);
    expect(updated.calibration_date).toBe(calibrationDate);
    expect(updated.next_due_date).toBe(dueDate);
    expect(updated.current_version?.measurements[1].measured_value).toBe(14100);
    expect(updated.permissions.can_submit).toBe(true);
    expect(updated.updated_at).not.toBe(original.updated_at);

    // The idempotency key used for the previous submission cannot be reused for the revision.
    const reused = await expectApiError(
      gateway.reports.submit(7, { idempotency_key: 'seed-centrifuge-v1' }),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );
    expect(reused.message).toContain('idempotency_key');

    const submitted = await gateway.reports.submit(7, {
      idempotency_key: 'centrifuge-revision-v2',
      expected_updated_at: updated.updated_at,
    });
    expect(submitted.replayed).toBe(false);
    expect(submitted.report.status).toBe('SUBMITTED');
    expect(submitted.report.submission_count).toBe(2);
    expect(submitted.report.current_version?.is_submitted).toBe(true);
    expect(submitted.report.last_submitted_at).toBeTruthy();
    expect((await gateway.requests.get(11)).status).toBe('REPORT_SUBMITTED');

    // Replaying the same key returns the stored result without incrementing counters.
    const replay = await gateway.reports.submit(7, { idempotency_key: 'centrifuge-revision-v2' });
    expect(replay.replayed).toBe(true);
    expect(replay.report.updated_at).toBe(submitted.report.updated_at);
    expect(replay.report.submission_count).toBe(2);

    await signIn(EMAIL.reviewer);
    await gateway.reports.startReview(7);
    const approved = await gateway.reports.review(7, {
      decision: 'approve',
      comments: 'Corrected high-speed reading is within tolerance; rotor inspection documented.',
    });
    expect(approved.status).toBe('TECHNICALLY_APPROVED');
    expect((await gateway.requests.get(11)).status).toBe('TECHNICALLY_APPROVED');

    await signIn(EMAIL.approver);
    const finalReport = await gateway.reports.finalApproval(7, {
      decision: 'approve',
      comments: 'Approved for certificate release.',
    });
    expect(finalReport.status).toBe('CERTIFICATE_ISSUED');
    expect(finalReport.certificate?.status).toBe('ISSUED');

    const certificate = await gateway.certificates.get(finalReport.certificate!.id);
    expect(certificate.certificate_number).toBe(finalReport.certificate?.certificate_number);
    expect(certificate.equipment?.name).toBe('Benchtop Centrifuge C-12');
    expect(certificate.organization?.name).toBe('Delta Diagnostics Center');

    const equipment = await gateway.equipment.get(certificate.equipment!.id);
    expect(equipment.last_calibration_date).toBe(calibrationDate);
    expect(equipment.next_calibration_due_date).toBe(dueDate);
    expect((await gateway.requests.get(11)).status).toBe('CERTIFICATE_ISSUED');
    expect(karim.id).toBe(original.engineer_id);
  });

  it('guards draft submission with idempotency keys, optimistic locking and report locks', async () => {
    await signIn(EMAIL.engineer1);
    const draft = await gateway.reports.get(1);
    expect(draft.status).toBe('DRAFT');
    expect(draft.submission_count).toBe(0);
    expect(draft.current_version?.version_number).toBe(1);
    expect(draft.permissions.can_edit).toBe(true);

    const staleUpdate = await expectApiError(
      gateway.reports.updateDraft(1, {
        ...contentFromReport(draft),
        expected_updated_at: '2000-01-01T00:00:00.000Z',
      }),
      409,
      'STALE_WRITE',
    );
    expect(staleUpdate.fieldErrors).toEqual({});

    const updated = await gateway.reports.updateDraft(1, {
      ...contentFromReport(draft),
      summary: 'Draft summary finalised for technical review.',
      expected_updated_at: draft.updated_at,
    });
    expect(updated.status).toBe('DRAFT');
    expect(updated.updated_at).not.toBe(draft.updated_at);
    expect(updated.current_version?.version_number).toBe(1);

    const staleSubmit = await expectApiError(
      gateway.reports.submit(1, {
        idempotency_key: 'draft-1-submit',
        expected_updated_at: '2000-01-01T00:00:00.000Z',
      }),
      409,
      'STALE_WRITE',
    );
    expect(staleSubmit.details).toMatchObject({ report_id: 1, current_status: 'DRAFT' });

    const submitted = await gateway.reports.submit(1, {
      idempotency_key: 'draft-1-submit',
      expected_updated_at: updated.updated_at,
    });
    expect(submitted.replayed).toBe(false);
    expect(submitted.report.status).toBe('SUBMITTED');
    expect(submitted.report.submission_count).toBe(1);
    expect((await gateway.requests.get(6)).status).toBe('REPORT_SUBMITTED');

    // Replaying the same submission key is safe and side-effect free.
    const replay = await gateway.reports.submit(1, { idempotency_key: 'draft-1-submit' });
    expect(replay.replayed).toBe(true);
    expect(replay.report.status).toBe('SUBMITTED');
    expect(replay.report.updated_at).toBe(submitted.report.updated_at);
    expect(replay.report.submission_count).toBe(1);

    // After submission the report is locked until reviewed or returned.
    const locked = await expectApiError(
      gateway.reports.updateDraft(1, contentFromReport(submitted.report)),
      409,
      'REPORT_LOCKED',
    );
    expect(locked.details).toMatchObject({ entity: 'calibration_report', current_status: 'SUBMITTED' });

    // A new key cannot submit an already-submitted report again.
    await expectApiError(gateway.reports.submit(1, { idempotency_key: 'draft-1-another-key' }), 409, 'INVALID_STATE_TRANSITION');
    expect((await gateway.reports.get(1)).submission_count).toBe(1);
  });

  it('validates report creation against task state, assignment, equipment and content', async () => {
    const karim = await signIn(EMAIL.engineer1);
    const task = await gateway.requests.get(5);
    expect(task.status).toBe('SCHEDULED');
    const equipmentId = task.items[0].equipment_id;

    // Work must be started before a report exists.
    const beforeStart = await expectApiError(
      gateway.reports.create(5, { equipment_id: equipmentId, ...validContent() }),
      409,
      'INVALID_STATE_TRANSITION',
    );
    expect(beforeStart.details).toMatchObject({ entity: 'calibration_request', current_status: 'SCHEDULED' });

    const started = await gateway.engineer.startTask(5);
    expect(started.status).toBe('IN_PROGRESS');
    expect(started.work_started_at).toBeTruthy();
    await expectApiError(gateway.engineer.startTask(5), 409, 'INVALID_STATE_TRANSITION');

    // Content validation mirrors the Laravel FormRequest rules.
    const emptyContent = await expectApiError(
      gateway.reports.create(5, {
        equipment_id: equipmentId,
        ...validContent({ summary: '', measurements: [] }),
      }),
      422,
      'VALIDATION_ERROR',
    );
    expect(emptyContent.fieldErrors.summary).toEqual(['The summary field is required.']);
    expect(emptyContent.fieldErrors.measurements).toEqual(['At least one measurement is required.']);

    const badFields = await expectApiError(
      gateway.reports.create(5, {
        equipment_id: equipmentId,
        ...validContent({
          calibration_date: addDays(1),
          next_due_date: addDays(30),
          measurements: [{ parameter_name: '   ', measured_value: 5 }],
        }),
      }),
      422,
      'VALIDATION_ERROR',
    );
    expect(badFields.fieldErrors.calibration_date).toEqual(['The calibration date must be a date before or equal to today.']);
    expect(badFields.fieldErrors['measurements.0.parameter_name']).toEqual(['The parameter name is required.']);

    // Equipment must belong to the request.
    const wrongEquipment = await expectApiError(
      gateway.reports.create(5, { equipment_id: 1, ...validContent() }),
      422,
      'VALIDATION_ERROR',
    );
    expect(wrongEquipment.fieldErrors.equipment_id).toEqual([
      'The selected equipment is not part of this calibration request.',
    ]);

    // Another engineer cannot create a report for this request.
    await signIn(EMAIL.engineer2);
    await expectApiError(
      gateway.reports.create(5, { equipment_id: equipmentId, ...validContent() }),
      403,
      'FORBIDDEN',
    );

    // The assigned engineer creates the report; the request stays IN_PROGRESS until submission.
    await signIn(EMAIL.engineer1);
    const created = await gateway.reports.create(5, { equipment_id: equipmentId, ...validContent() });
    expect(created.status).toBe('DRAFT');
    expect(created.calibration_request_id).toBe(5);
    expect(created.equipment_id).toBe(equipmentId);
    expect(created.engineer_id).toBe(karim.id);
    expect(created.engineer?.name).toBe('Karim Nabil');
    expect(created.submission_count).toBe(0);
    expect(created.current_version?.version_number).toBe(1);
    expect(created.current_version?.is_submitted).toBe(false);
    expect(created.current_version?.measurements).toHaveLength(1);
    expect(created.current_version?.measurements[0]).toMatchObject({
      parameter_name: 'Flow rate accuracy',
      measured_value: 24.8,
      reference_value: 25,
      deviation: -0.2,
      passed: true,
    });
    expect((await gateway.requests.get(5)).status).toBe('IN_PROGRESS');

    // One report per equipment per request.
    const duplicate = await expectApiError(
      gateway.reports.create(5, { equipment_id: equipmentId, ...validContent() }),
      409,
      'REPORT_ALREADY_EXISTS',
    );
    expect(duplicate.details).toMatchObject({ calibration_request_id: 5, equipment_id: equipmentId });

    // Operations cannot create field reports; unknown requests are 404.
    await signIn(EMAIL.ops);
    await expectApiError(gateway.reports.create(5, { equipment_id: equipmentId, ...validContent() }), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.create(9999, { equipment_id: equipmentId, ...validContent() }), 404, 'NOT_FOUND');
  });
});

describe('end-to-end request-to-certificate workflow', () => {
  it('runs from a customer request through field work, technical review and final approval to an issued certificate', async () => {
    /* 1. Customer creates a request for their own equipment. */
    const nadia = await signIn(EMAIL.customer1);
    const me = await gateway.auth.me();
    const branchId = me.branch_id as number;
    expect(branchId).toBeTruthy();
    const equipmentList = await gateway.equipment.list({ search: 'ICU Bedside Monitor 01', per_page: 100 });
    expect(equipmentList.data).toHaveLength(1);
    const equipmentBefore = equipmentList.data[0];
    const equipmentId = equipmentBefore.id;

    const createdRequest = await gateway.requests.create({
      branch_id: branchId,
      equipment_ids: [equipmentId],
      priority: 'HIGH',
      description: 'Annual preventive calibration for the ICU bedside monitor (end-to-end test).',
    });
    const requestId = createdRequest.id;
    expect(createdRequest.status).toBe('NEW');
    expect(createdRequest.organization_id).toBe(nadia.user.organization_id);
    expect(createdRequest.organization?.name).toBe('Nile Care Hospital');
    expect(createdRequest.items).toHaveLength(1);
    expect(createdRequest.items[0].equipment_id).toBe(equipmentId);
    expect(createdRequest.request_number).toMatch(/^CR-\d{4}-\d{5}$/);

    /* 2. Operations acknowledges, schedules and assigns an engineer. */
    const ops = await signIn(EMAIL.ops);
    expect(ops.user.role).toBe('customer_service');

    const acknowledged = await gateway.requests.acknowledge(requestId);
    expect(acknowledged.status).toBe('UNDER_REVIEW');
    expect(acknowledged.acknowledged_by?.name).toBe('Layla Mansour');
    expect(acknowledged.acknowledged_at).toBeTruthy();
    await expectApiError(gateway.requests.acknowledge(requestId), 409, 'INVALID_STATE_TRANSITION');

    // Cannot assign before scheduling.
    const engineerId = store.users.find((user: UserRow) => user.email === EMAIL.engineer1)!.id;
    await expectApiError(gateway.requests.assignEngineer(requestId, { engineer_id: engineerId }), 409, 'INVALID_STATE_TRANSITION');

    // Scheduling validates dates and times.
    const yesterday = addDays(-1);
    const badDate = await expectApiError(
      gateway.requests.schedule(requestId, { scheduled_date: yesterday }),
      422,
      'VALIDATION_ERROR',
    );
    expect(badDate.fieldErrors.scheduled_date).toEqual(['The scheduled date must be a date after or equal to today.']);

    const visitDate = addDays(2);
    const badTime = await expectApiError(
      gateway.requests.schedule(requestId, { scheduled_date: visitDate, start_time: '11:00', end_time: '10:00' }),
      422,
      'VALIDATION_ERROR',
    );
    expect(badTime.fieldErrors.end_time).toEqual(['The end time must be after the start time.']);

    const scheduled = await gateway.requests.schedule(requestId, {
      scheduled_date: visitDate,
      start_time: '09:00',
      end_time: '11:00',
      location: 'ICU Equipment Room',
      notes: 'Check in at the main reception desk.',
    });
    expect(scheduled.status).toBe('SCHEDULED');
    expect(scheduled.scheduled_date).toBe(visitDate);
    expect(scheduled.appointment).toMatchObject({
      scheduled_date: visitDate,
      start_time: '09:00',
      end_time: '11:00',
      location: 'ICU Equipment Room',
      status: 'SCHEDULED',
      notes: 'Check in at the main reception desk.',
    });

    // Assignment requires an active field engineer.
    const badEngineer = await expectApiError(
      gateway.requests.assignEngineer(requestId, { engineer_id: ops.id }),
      422,
      'VALIDATION_ERROR',
    );
    expect(badEngineer.fieldErrors.engineer_id).toEqual(['The selected user is not an active field engineer.']);

    const assigned = await gateway.requests.assignEngineer(requestId, {
      engineer_id: engineerId,
      notes: 'Primary engineer for ICU monitors.',
    });
    expect(assigned.status).toBe('SCHEDULED');
    expect(assigned.active_assignment?.engineer?.id).toBe(engineerId);
    expect(assigned.active_assignment?.engineer?.name).toBe('Karim Nabil');
    expect(assigned.active_assignment?.notes).toBe('Primary engineer for ICU monitors.');

    /* 3. The field engineer starts the task and writes the report. */
    const karim = await signIn(EMAIL.engineer1);
    expect(karim.id).toBe(engineerId);

    const myTasks = await gateway.engineer.tasks({ per_page: 100 });
    expect(myTasks.data.map((task) => task.id)).toContain(requestId);
    expect((await gateway.engineer.task(requestId)).status).toBe('SCHEDULED');

    const startedTask = await gateway.engineer.startTask(requestId);
    expect(startedTask.status).toBe('IN_PROGRESS');
    expect(startedTask.work_started_at).toBeTruthy();

    const invalidDraft = await expectApiError(
      gateway.reports.create(requestId, { equipment_id: equipmentId, ...validContent({ measurements: [], summary: '' }) }),
      422,
      'VALIDATION_ERROR',
    );
    expect(invalidDraft.fieldErrors.measurements).toEqual(['At least one measurement is required.']);
    expect(invalidDraft.fieldErrors.summary).toEqual(['The summary field is required.']);

    const baseContent = validContent({
      overall_result: 'PASS',
      summary: 'ECG amplitude, SpO2 and NIBP verified with a patient simulator across the clinical range.',
    });
    const draft = await gateway.reports.create(requestId, { equipment_id: equipmentId, ...baseContent });
    expect(draft.status).toBe('DRAFT');
    expect(draft.calibration_request_id).toBe(requestId);
    expect(draft.engineer_id).toBe(karim.id);
    expect((await gateway.requests.get(requestId)).status).toBe('IN_PROGRESS');

    const saved = await gateway.reports.updateDraft(draft.id, {
      ...baseContent,
      summary: 'ECG amplitude, SpO2 and NIBP verified with a patient simulator; all results within tolerance.',
      environmental_conditions: { temperature_c: 23.1, humidity_percent: 41 },
      measurements: [
        ...baseContent.measurements,
        {
          parameter_name: 'SpO2 accuracy (98%)',
          unit: '%',
          reference_value: 98,
          measured_value: 97.6,
          tolerance_min: 96,
          tolerance_max: 100,
        },
      ],
      expected_updated_at: draft.updated_at,
    });
    expect(saved.status).toBe('DRAFT');
    expect(saved.current_version?.measurements).toHaveLength(2);

    const submitted = await gateway.reports.submit(draft.id, {
      idempotency_key: 'e2e-submit-key-1',
      expected_updated_at: saved.updated_at,
    });
    expect(submitted.replayed).toBe(false);
    expect(submitted.report.status).toBe('SUBMITTED');
    expect(submitted.report.submission_count).toBe(1);
    expect((await gateway.requests.get(requestId)).status).toBe('REPORT_SUBMITTED');

    /* 4. The customer sees progress but cannot alter the report. */
    await signIn(EMAIL.customer1);
    const customerView = await gateway.reports.get(draft.id);
    expect(customerView.status).toBe('SUBMITTED');
    expect(customerView.permissions).toEqual({
      can_edit: false,
      can_submit: false,
      can_start_review: false,
      can_review: false,
      can_final_approve: false,
    });
    await expectApiError(
      gateway.reports.updateDraft(draft.id, { ...baseContent, expected_updated_at: saved.updated_at }),
      403,
      'FORBIDDEN',
    );
    await expectApiError(gateway.reports.submit(draft.id, {}), 403, 'FORBIDDEN');
    await expectApiError(gateway.reports.review(draft.id, { decision: 'approve' }), 403, 'FORBIDDEN');

    /* 5. Technical reviewer claims and approves the report. */
    const reviewer = await signIn(EMAIL.reviewer);
    expect(reviewer.user.role).toBe('technical_reviewer');
    const technicalQueue = await gateway.reports.pendingReview({ per_page: 100 });
    expect(technicalQueue.meta.stages).toEqual(['technical']);
    expect(technicalQueue.data.map((report) => report.id)).toContain(draft.id);

    const reviewStarted = await gateway.reports.startReview(draft.id);
    expect(reviewStarted.report.status).toBe('UNDER_TECHNICAL_REVIEW');
    expect((await gateway.requests.get(requestId)).status).toBe('TECHNICAL_REVIEW');

    const technicallyApproved = await gateway.reports.review(draft.id, {
      decision: 'approve',
      comments: 'All measurements are within tolerance and the summary is complete.',
    });
    expect(technicallyApproved.status).toBe('TECHNICALLY_APPROVED');
    expect(technicallyApproved.technically_approved_by?.name).toBe('Dr. Salma Farid');
    expect(technicallyApproved.certificate).toBeNull();
    expect((await gateway.requests.get(requestId)).status).toBe('TECHNICALLY_APPROVED');
    await expectApiError(gateway.reports.finalApproval(draft.id, { decision: 'approve' }), 403, 'FORBIDDEN');

    /* 6. Final approver releases the certificate. */
    const approver = await signIn(EMAIL.approver);
    expect(approver.user.role).toBe('final_approver');
    const finalQueue = await gateway.reports.pendingReview({ per_page: 100 });
    expect(finalQueue.meta.stages).toEqual(['final']);
    expect(finalQueue.data.map((report) => report.id)).toContain(draft.id);

    const approved = await gateway.reports.finalApproval(draft.id, {
      decision: 'approve',
      comments: 'Approved for certificate release.',
    });
    expect(approved.status).toBe('CERTIFICATE_ISSUED');
    expect(approved.final_approved_by?.name).toBe('Hossam El-Din');
    expect(approved.certificate).not.toBeNull();

    const certificate = approved.certificate as Certificate;
    expect(certificate.status).toBe('ISSUED');
    expect(certificate.verification_code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(certificate.certificate_number).toMatch(/^CERT-\d{4}-00003$/);
    expect(certificate.equipment?.name).toBe('ICU Bedside Monitor 01');
    expect(certificate.organization?.name).toBe('Nile Care Hospital');
    expect(certificate.issued_by?.name).toBe('Hossam El-Din');
    expect(certificate.calibration_request_id).toBe(requestId);
    expect(certificate.calibration_report_id).toBe(draft.id);
    expect(certificate.download_url).toBe(`/api/v1/certificates/${certificate.id}/download`);

    const certificateDetail = await gateway.certificates.get(certificate.id);
    expect(certificateDetail.certificate_number).toBe(certificate.certificate_number);
    expect(certificateDetail.request).toMatchObject({ id: requestId, status: 'CERTIFICATE_ISSUED' });

    const allCertificates = await gateway.certificates.list({ per_page: 100 });
    expect(allCertificates.meta.total).toBe(3);
    expect(allCertificates.data.map((item) => item.id)).toContain(certificate.id);

    const certifiedRequest = await gateway.requests.get(requestId);
    expect(certifiedRequest.status).toBe('CERTIFICATE_ISSUED');
    expect(certifiedRequest.certificates).toHaveLength(1);
    expect(certifiedRequest.certificates[0].id).toBe(certificate.id);
    expect(certifiedRequest.reports[0].status).toBe('CERTIFICATE_ISSUED');

    // Equipment calibration dates now reflect the issued report version; operational status is untouched.
    const equipmentAfter = await gateway.equipment.get(equipmentId);
    expect(equipmentAfter.last_calibration_date).toBe(baseContent.calibration_date);
    expect(equipmentAfter.next_calibration_due_date).toBe(baseContent.next_due_date);
    expect(equipmentAfter.equipment_operational_status).toBe(equipmentBefore.equipment_operational_status);

    // The demo certificate download is a clearly labelled sample file.
    const download = await gateway.certificates.download(certificateDetail);
    expect(download.filename).toBe(`${certificate.certificate_number}-DEMO.html`);
    expect(download.blob.type).toContain('text/html');
    const html = await readBlobText(download.blob);
    expect(html).toContain('DEMO MODE');
    expect(html).toContain('NOT A REAL RECORD');
    expect(html).toContain(certificate.certificate_number);
    expect(html).toContain('ICU Bedside Monitor 01');
    expect(html).toContain('SpO2 accuracy (98%)');

    /* 7. The customer sees the final status, certificate and notification. */
    await signIn(EMAIL.customer1);
    const finalRequestView = await gateway.requests.get(requestId);
    expect(finalRequestView.status).toBe('CERTIFICATE_ISSUED');
    expect(finalRequestView.certificates.map((item) => item.id)).toEqual([certificate.id]);

    const finalReportView = await gateway.reports.get(draft.id);
    expect(finalReportView.status).toBe('CERTIFICATE_ISSUED');
    expect(finalReportView.certificate?.certificate_number).toBe(certificate.certificate_number);

    const customerCertificate = await gateway.certificates.get(certificate.id);
    expect(customerCertificate.organization?.id).toBe(nadia.user.organization_id);

    const notifications = await gateway.notifications.list({ per_page: 100 });
    const issuedNotice = notifications.data.find((item) => item.type === 'certificate.issued');
    expect(issuedNotice).toBeDefined();
    expect(issuedNotice?.title).toBe('Calibration certificate issued');
    expect(issuedNotice?.body).toContain(certificate.certificate_number);
    expect(issuedNotice?.data).toMatchObject({
      certificate_id: certificate.id,
      certificate_number: certificate.certificate_number,
      request_id: requestId,
      equipment_id: equipmentId,
    });

    const customerDashboard = await gateway.dashboard.customer();
    expect(customerDashboard.certificates.total).toBe(3);
  });
});
