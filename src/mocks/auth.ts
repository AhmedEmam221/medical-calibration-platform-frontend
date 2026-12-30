import { ApiError } from '../services/apiClient';
import type {
  AdminDashboard,
  CalibrationStatus,
  CustomerDashboard,
  EquipmentStatus,
  LoginResponse,
  ReportStatus,
  User,
} from '../types/api';
import type { EngineerDashboard } from '../services/gateway';
import { CALIBRATION_STATUSES, EQUIPMENT_STATUSES, REPORT_STATUSES } from '../types/api';
import {
  addDaysIso,
  forbidden,
  localTodayIso,
  nowIso,
  validationError,
  type MockStore,
  type UserRow,
} from './store';
import {
  presentCertificate,
  presentEquipment,
  presentReport,
  presentRequest,
  presentUser,
} from './presenters';

const OPEN_REQUEST_STATUSES: CalibrationStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'SCHEDULED',
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'RETURNED_FOR_CORRECTION',
];

const ENGINEER_ACTIVE_STATUSES: CalibrationStatus[] = [
  'SCHEDULED',
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'RETURNED_FOR_CORRECTION',
];

function emptyCounts<K extends string>(keys: K[]): Record<K, number> {
  return keys.reduce((acc, key) => ({ ...acc, [key]: 0 }), {} as Record<K, number>);
}

export function presentSignedInUser(store: MockStore, user: UserRow): User {
  const org = store.findOrganization(user.organization_id);
  const branch = store.findBranch(user.branch_id);
  return {
    ...presentUser(user),
    organization: org ? { id: org.id, name: org.name, type: org.type, code: org.code } : null,
    branch: branch ? { id: branch.id, name: branch.name } : null,
  };
}

export function mockLogin(store: MockStore, body: { email?: string; password?: string; device_name?: string }): LoginResponse {
  const errors: Record<string, string[]> = {};
  const email = (body.email ?? '').trim();
  const password = body.password ?? '';
  if (!email) errors.email = ['The email field is required.'];
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = ['The email field must be a valid email address.'];
  if (!password) errors.password = ['The password field is required.'];
  if (Object.keys(errors).length) validationError(errors);

  const user = store.users.find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
  if (!user || user.password !== password) {
    throw new ApiError('The provided email or password is incorrect.', 401, 'INVALID_CREDENTIALS');
  }
  if (!user.is_active) {
    throw new ApiError(
      'This account has been deactivated. Please contact an administrator.',
      403,
      'ACCOUNT_DISABLED',
    );
  }

  const token = `demo-token-${user.id}-${Math.random().toString(36).slice(2, 10)}`;
  store.activeTokens.add(token);
  store.addAudit(
    user,
    'auth.login',
    `${user.name} signed in.`,
    null,
    null,
    null,
    { device_name: body.device_name ?? 'api-client' },
  );

  return { user: presentSignedInUser(store, user), token, token_type: 'Bearer' };
}

export function mockLogout(store: MockStore, token: string | null): void {
  if (token) store.activeTokens.delete(token);
}

export function mockAdminDashboard(store: MockStore, actor: UserRow): AdminDashboard {
  if (actor.role !== 'admin') forbidden('This action is unauthorized.');
  const today = localTodayIso();
  const in30 = addDaysIso(30);

  const byStatus = emptyCounts<CalibrationStatus>(CALIBRATION_STATUSES);
  for (const request of store.requests) byStatus[request.status] += 1;

  const equipmentByStatus = emptyCounts<EquipmentStatus>(EQUIPMENT_STATUSES);
  for (const item of store.equipment) equipmentByStatus[item.equipment_operational_status] += 1;

  const activeEquipment = store.equipment.filter(
    (item) => item.equipment_operational_status !== 'retired' && item.next_calibration_due_date !== null,
  );
  const overdue = activeEquipment.filter((item) => (item.next_calibration_due_date as string) < today).length;
  const dueSoon = activeEquipment.filter(
    (item) => (item.next_calibration_due_date as string) >= today && (item.next_calibration_due_date as string) <= in30,
  ).length;

  const reportCount = (status: ReportStatus) => store.reports.filter((r) => r.status === status).length;

  const recent = [...store.requests].sort((a, b) => b.id - a.id).slice(0, 5);
  const upcoming = activeEquipment
    .filter((item) => (item.next_calibration_due_date as string) >= today && (item.next_calibration_due_date as string) <= in30)
    .sort((a, b) => (a.next_calibration_due_date as string).localeCompare(b.next_calibration_due_date as string))
    .slice(0, 10);

  return {
    requests: {
      total: store.requests.length,
      open: OPEN_REQUEST_STATUSES.reduce((sum, status) => sum + byStatus[status], 0),
      by_status: byStatus,
      unassigned_scheduled: store.requests.filter((r) => r.status === 'SCHEDULED' && !r.active_assignment).length,
    },
    reports: {
      awaiting_technical_review: reportCount('SUBMITTED'),
      under_technical_review: reportCount('UNDER_TECHNICAL_REVIEW'),
      awaiting_final_approval: reportCount('TECHNICALLY_APPROVED'),
      returned_for_correction: reportCount('RETURNED_FOR_CORRECTION'),
    },
    equipment: {
      total: store.equipment.length,
      by_status: equipmentByStatus,
      overdue_calibration: overdue,
      due_within_30_days: dueSoon,
    },
    certificates: {
      total: store.certificates.length,
      issued: store.certificates.filter((cert) => cert.status === 'ISSUED').length,
    },
    organizations: {
      total: store.organizations.length,
      customers: store.organizations.filter((org) => org.type === 'customer').length,
    },
    engineers: {
      active: store.users.filter((user) => user.role === 'field_engineer' && user.is_active).length,
    },
    recent_requests: recent.map((request) => presentRequest(store, request, actor)),
    upcoming_calibrations: upcoming.map((item) => presentEquipment(store, item)),
  };
}

export function mockCustomerDashboard(store: MockStore, actor: UserRow): CustomerDashboard {
  if (actor.role !== 'customer') forbidden('This action is unauthorized.');
  const orgIds = actor.organization_ids;
  const today = localTodayIso();
  const in30 = addDaysIso(30);

  const requests = store.requests.filter((r) => orgIds.includes(r.organization_id));
  const equipment = store.equipment.filter((item) => orgIds.includes(item.organization_id));
  const certificates = store.certificates.filter((cert) => orgIds.includes(cert.organization_id));

  const byStatus = emptyCounts<CalibrationStatus>(CALIBRATION_STATUSES);
  for (const request of requests) byStatus[request.status] += 1;

  const equipmentByStatus = emptyCounts<EquipmentStatus>(EQUIPMENT_STATUSES);
  for (const item of equipment) equipmentByStatus[item.equipment_operational_status] += 1;

  const activeEquipment = equipment.filter(
    (item) => item.equipment_operational_status !== 'retired' && item.next_calibration_due_date !== null,
  );
  const overdue = activeEquipment.filter((item) => (item.next_calibration_due_date as string) < today).length;
  const dueSoon = activeEquipment.filter(
    (item) => (item.next_calibration_due_date as string) >= today && (item.next_calibration_due_date as string) <= in30,
  ).length;

  const upcomingAppointments = requests
    .filter(
      (r) =>
        r.appointment &&
        r.appointment.status === 'SCHEDULED' &&
        (r.appointment.scheduled_date as string) >= today,
    )
    .sort((a, b) => {
      const aKey = `${a.appointment?.scheduled_date} ${a.appointment?.start_time ?? ''}`;
      const bKey = `${b.appointment?.scheduled_date} ${b.appointment?.start_time ?? ''}`;
      return aKey.localeCompare(bKey);
    })
    .slice(0, 5)
    .map((r) => {
      const branch = store.findBranch(r.branch_id);
      return {
        id: (r.appointment as NonNullable<typeof r.appointment>).id,
        calibration_request_id: r.id,
        request_number: r.request_number,
        scheduled_date: r.appointment?.scheduled_date ?? null,
        start_time: r.appointment?.start_time ?? null,
        end_time: r.appointment?.end_time ?? null,
        location: r.appointment?.location ?? null,
        branch: branch ? { id: branch.id, name: branch.name } : null,
      };
    });

  const upcomingCalibrations = activeEquipment
    .filter((item) => (item.next_calibration_due_date as string) >= today && (item.next_calibration_due_date as string) <= in30)
    .sort((a, b) => (a.next_calibration_due_date as string).localeCompare(b.next_calibration_due_date as string))
    .slice(0, 10);

  return {
    requests: {
      total: requests.length,
      open: OPEN_REQUEST_STATUSES.reduce((sum, status) => sum + byStatus[status], 0),
      by_status: byStatus,
    },
    equipment: {
      total: equipment.length,
      by_status: equipmentByStatus,
      overdue_calibration: overdue,
      due_within_30_days: dueSoon,
    },
    certificates: {
      total: certificates.length,
      issued: certificates.filter((cert) => cert.status === 'ISSUED').length,
    },
    recent_requests: [...requests]
      .sort((a, b) => b.id - a.id)
      .slice(0, 5)
      .map((request) => presentRequest(store, request, actor)),
    recent_certificates: [...certificates]
      .sort((a, b) => (b.issued_at ?? '').localeCompare(a.issued_at ?? ''))
      .slice(0, 5)
      .map((cert) => presentCertificate(store, cert)),
    upcoming_appointments: upcomingAppointments,
    upcoming_calibrations: upcomingCalibrations.map((item) => presentEquipment(store, item)),
  };
}

export function mockEngineerDashboard(store: MockStore, actor: UserRow): EngineerDashboard {
  if (actor.role !== 'field_engineer') forbidden('This action is unauthorized.');
  const assigned = store.requests.filter((r) => r.active_assignment?.engineer_id === actor.id);

  const taskCounts = emptyCounts<CalibrationStatus>(CALIBRATION_STATUSES);
  for (const request of assigned) taskCounts[request.status] += 1;

  const myReports = store.reports.filter((r) => r.engineer_id === actor.id);
  const reportCounts = emptyCounts<ReportStatus>(REPORT_STATUSES);
  for (const report of myReports) reportCounts[report.status] += 1;

  const activeTasks = assigned
    .filter((r) => ENGINEER_ACTIVE_STATUSES.includes(r.status))
    .sort((a, b) => b.id - a.id)
    .slice(0, 10);
  const scheduledVisits = assigned
    .filter((r) => r.status === 'SCHEDULED')
    .sort((a, b) => (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? ''))
    .slice(0, 5);
  const editableReports = myReports
    .filter((r) => r.status === 'DRAFT' || r.status === 'RETURNED_FOR_CORRECTION')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 10);

  return {
    tasks: {
      total: assigned.length,
      active: ENGINEER_ACTIVE_STATUSES.reduce((sum, status) => sum + taskCounts[status], 0),
      completed: taskCounts.CERTIFICATE_ISSUED,
      by_status: taskCounts,
    },
    reports: {
      total: myReports.length,
      drafts: reportCounts.DRAFT + reportCounts.RETURNED_FOR_CORRECTION,
      by_status: reportCounts,
    },
    scheduled_visits: scheduledVisits.map((request) => presentRequest(store, request, actor)),
    active_tasks: activeTasks.map((request) => presentRequest(store, request, actor)),
    editable_reports: editableReports.map((report) => presentReport(store, report, actor)),
  };
}

export function touchRequest(row: { updated_at: string }): void {
  row.updated_at = nowIso();
}
