import type {
  Branch,
  BranchSummary,
  CalibrationReport,
  CalibrationRequest,
  Certificate,
  CertificateSummary,
  Equipment,
  EquipmentCategory,
  EquipmentDocument,
  EquipmentSummary,
  Organization,
  OrganizationSummary,
  PaginatedResult,
  ReportReview,
  ReportVersion,
  User,
  UserSummary,
} from '../types/api';
import type {
  BranchRow,
  CertificateRow,
  DocumentRow,
  EquipmentRow,
  MockStore,
  OrganizationRow,
  ReportRow,
  ReportVersionRow,
  RequestRow,
  UserRow,
} from './store';
import { localTodayIso } from './store';

const CUSTOMER_VISIBLE_REPORT_STATUSES = [
  'SUBMITTED',
  'UNDER_TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'FINAL_APPROVED',
  'CERTIFICATE_ISSUED',
];

export function paginate<T, M extends Record<string, unknown> = Record<string, never>>(
  items: T[],
  page = 1,
  perPage = 15,
  extra?: M,
): PaginatedResult<T, M> {
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safePerPage = Math.min(100, Math.max(1, Math.floor(perPage) || 15));
  const total = items.length;
  const lastPage = Math.max(1, Math.ceil(total / safePerPage));
  const start = (safePage - 1) * safePerPage;
  const slice = items.slice(start, start + safePerPage);
  return {
    data: slice,
    meta: {
      current_page: safePage,
      per_page: safePerPage,
      total,
      last_page: lastPage,
      from: slice.length ? start + 1 : null,
      to: slice.length ? start + slice.length : null,
      ...(extra ?? ({} as M)),
    },
  };
}

export function userSummary(user: UserRow | undefined | null): UserSummary | null {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone };
}

export function presentUser(user: UserRow): User {
  const { password: _password, ...rest } = user;
  void _password;
  return rest;
}

export function orgSummary(org: OrganizationRow | undefined | null): OrganizationSummary | null {
  if (!org) return null;
  return { id: org.id, name: org.name, type: org.type, code: org.code };
}

export function branchSummary(branch: BranchRow | undefined | null): BranchSummary | null {
  if (!branch) return null;
  return { id: branch.id, name: branch.name, code: branch.code, city: branch.city };
}

export function presentOrganization(store: MockStore, row: OrganizationRow, withBranches = false): Organization {
  const branches = store.branches
    .filter((branch) => branch.organization_id === row.id)
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    ...row,
    branches_count: branches.length,
    equipment_count: store.equipment.filter((item) => item.organization_id === row.id).length,
    ...(withBranches ? { branches: branches.map((branch) => presentBranch(store, branch)) } : {}),
  };
}

export function presentBranch(store: MockStore, row: BranchRow): Branch {
  const org = store.findOrganization(row.organization_id);
  return {
    ...row,
    organization: org ? { id: org.id, name: org.name, type: org.type, code: org.code } : null,
    equipment_count: store.equipment.filter((item) => item.branch_id === row.id).length,
  };
}

export function presentCategory(store: MockStore, row: EquipmentCategory): EquipmentCategory {
  return {
    ...row,
    equipment_count: store.equipment.filter((item) => item.category_id === row.id).length,
  };
}

function daysUntil(dateString: string | null): number | null {
  if (!dateString) return null;
  const [y, m, d] = dateString.split('-').map(Number);
  const today = localTodayIso().split('-').map(Number);
  const target = Date.UTC(y, m - 1, d);
  const current = Date.UTC(today[0], today[1] - 1, today[2]);
  return Math.round((target - current) / 86_400_000);
}

export function equipmentSummary(row: EquipmentRow): EquipmentSummary {
  return {
    id: row.id,
    organization_id: row.organization_id,
    branch_id: row.branch_id,
    category_id: row.category_id,
    name: row.name,
    manufacturer: row.manufacturer,
    model: row.model,
    serial_number: row.serial_number,
    asset_tag: row.asset_tag,
    calibration_interval_months: row.calibration_interval_months,
    last_calibration_date: row.last_calibration_date,
    next_calibration_due_date: row.next_calibration_due_date,
    equipment_operational_status: row.equipment_operational_status,
  };
}

export function presentDocument(store: MockStore, row: DocumentRow): EquipmentDocument {
  return {
    id: row.id,
    equipment_id: row.equipment_id,
    title: row.title,
    document_type: row.document_type,
    original_name: row.original_name,
    mime_type: row.mime_type,
    file_size: row.file_size,
    uploaded_by: userSummary(store.findUser(row.uploaded_by_id)),
    download_url: `/api/v1/equipment-documents/${row.id}/download`,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function presentEquipment(store: MockStore, row: EquipmentRow, withDocuments = false): Equipment {
  const days = daysUntil(row.next_calibration_due_date);
  const overdue = days !== null && days < 0 && row.equipment_operational_status !== 'retired';
  const documents = store.documents.filter((doc) => doc.equipment_id === row.id);
  const org = store.findOrganization(row.organization_id);
  const branch = store.findBranch(row.branch_id);
  const category = store.findCategory(row.category_id);
  return {
    ...row,
    organization: org ? { id: org.id, name: org.name, type: org.type, code: org.code } : null,
    branch: branch ? { id: branch.id, name: branch.name, code: branch.code, city: branch.city } : null,
    category: category ? { id: category.id, name: category.name } : null,
    is_calibration_overdue: overdue,
    days_until_due: days,
    documents_count: documents.length,
    ...(withDocuments ? { documents: documents.map((doc) => presentDocument(store, doc)) } : {}),
  };
}

export function presentEquipmentWithNotes(
  store: MockStore,
  equipmentId: number,
): (EquipmentSummary & { notes: string | null }) | null {
  const row = store.findEquipment(equipmentId);
  if (!row) return null;
  return { ...equipmentSummary(row), notes: row.notes };
}

export function certificateSummary(row: CertificateRow): CertificateSummary {
  return {
    id: row.id,
    certificate_number: row.certificate_number,
    status: row.status,
    issued_at: row.issued_at,
    equipment_id: row.equipment_id,
  };
}

export function presentRequest(store: MockStore, row: RequestRow, viewer: User): CalibrationRequest {
  const org = store.findOrganization(row.organization_id);
  const branch = store.findBranch(row.branch_id);
  const reportRows = store.reports
    .filter((report) => report.calibration_request_id === row.id)
    .filter(
      (report) =>
        viewer.role !== 'customer' || CUSTOMER_VISIBLE_REPORT_STATUSES.includes(report.status),
    )
    .sort((a, b) => a.id - b.id);
  const certRows = store.certificates
    .filter((cert) => cert.calibration_request_id === row.id)
    .sort((a, b) => a.id - b.id);
  const assignment = row.active_assignment;

  return {
    id: row.id,
    request_number: row.request_number,
    organization_id: row.organization_id,
    organization: orgSummary(org),
    branch_id: row.branch_id,
    branch: branch
      ? {
          id: branch.id,
          name: branch.name,
          code: branch.code,
          city: branch.city,
          address: branch.address,
          phone: branch.phone,
        }
      : null,
    requested_by: userSummary(store.findUser(row.requested_by_id)),
    description: row.description,
    priority: row.priority,
    status: row.status,
    scheduled_date: row.scheduled_date,
    appointment: row.appointment ? { ...row.appointment } : null,
    active_assignment: assignment
      ? {
          id: assignment.id,
          engineer: userSummary(store.findUser(assignment.engineer_id)),
          assigned_at: assignment.assigned_at,
          notes: assignment.notes,
        }
      : null,
    acknowledged_at: row.acknowledged_at,
    acknowledged_by: userSummary(store.findUser(row.acknowledged_by_id)),
    work_started_at: row.work_started_at,
    cancellation_reason: row.cancellation_reason,
    cancelled_at: row.cancelled_at,
    cancelled_by: userSummary(store.findUser(row.cancelled_by_id)),
    items_count: row.items.length,
    items: row.items.map((item) => ({
      id: item.id,
      equipment_id: item.equipment_id,
      notes: item.notes,
      equipment: presentEquipmentWithNotes(store, item.equipment_id),
    })),
    reports: reportRows.map((report) => {
      const cert = store.certificates.find((c) => c.calibration_report_id === report.id);
      const currentVersion = report.versions.find((v) => v.id === report.current_version_id);
      return {
        id: report.id,
        equipment_id: report.equipment_id,
        engineer_id: report.engineer_id,
        status: report.status,
        overall_result: report.overall_result,
        calibration_date: report.calibration_date,
        next_due_date: report.next_due_date,
        current_version_number: currentVersion ? currentVersion.version_number : null,
        certificate: cert ? certificateSummary(cert) : null,
        updated_at: report.updated_at,
      };
    }),
    certificates: certRows.map(certificateSummary),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function presentVersion(store: MockStore, version: ReportVersionRow): ReportVersion {
  return {
    id: version.id,
    calibration_report_id: version.calibration_report_id,
    version_number: version.version_number,
    is_submitted: version.is_submitted,
    submitted_at: version.submitted_at,
    created_by: userSummary(store.findUser(version.created_by_id)),
    calibration_date: version.calibration_date,
    next_due_date: version.next_due_date,
    overall_result: version.overall_result,
    summary: version.summary,
    environmental_conditions: version.environmental_conditions
      ? { ...version.environmental_conditions }
      : null,
    standards_used: version.standards_used ? version.standards_used.map((s) => ({ ...s })) : null,
    measurements: version.measurements.map((m) => ({ ...m })),
    created_at: version.created_at,
    updated_at: version.updated_at,
  };
}

export function presentCertificate(store: MockStore, row: CertificateRow): Certificate {
  const request = store.findRequest(row.calibration_request_id);
  const equipment = store.findEquipment(row.equipment_id);
  const org = store.findOrganization(row.organization_id);
  return {
    id: row.id,
    certificate_number: row.certificate_number,
    verification_code: row.verification_code,
    status: row.status,
    issued_at: row.issued_at,
    calibration_report_id: row.calibration_report_id,
    calibration_request_id: row.calibration_request_id,
    request: request
      ? { id: request.id, request_number: request.request_number, status: request.status }
      : null,
    equipment: equipment ? equipmentSummary(equipment) : null,
    organization: org ? { id: org.id, name: org.name } : null,
    issued_by: userSummary(store.findUser(row.issued_by_id)),
    revoked_at: row.revoked_at,
    revocation_reason: row.revocation_reason,
    download_url: `/api/v1/certificates/${row.id}/download`,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function presentReview(store: MockStore, review: ReportReview): ReportReview {
  return {
    ...review,
    reviewer: review.reviewer
      ? userSummary(store.findUser(review.reviewer.id)) ?? review.reviewer
      : null,
  };
}

export function presentReport(store: MockStore, row: ReportRow, viewer: User): CalibrationReport {
  const request = store.findRequest(row.calibration_request_id);
  const equipment = store.findEquipment(row.equipment_id);
  const engineer = store.findUser(row.engineer_id);
  const currentRow = row.versions.find((version) => version.id === row.current_version_id) ?? null;
  const cert = store.certificates.find((c) => c.calibration_report_id === row.id);
  const org = request ? store.findOrganization(request.organization_id) : undefined;
  const branch = request ? store.findBranch(request.branch_id) : undefined;

  const isAuthor = viewer.id === row.engineer_id;
  const editable = row.status === 'DRAFT' || row.status === 'RETURNED_FOR_CORRECTION';
  const isTechnicalReviewer = viewer.role === 'technical_reviewer' || viewer.role === 'admin';
  const isFinalApprover = viewer.role === 'final_approver' || viewer.role === 'admin';

  return {
    id: row.id,
    calibration_request_id: row.calibration_request_id,
    request: request
      ? {
          id: request.id,
          request_number: request.request_number,
          status: request.status,
          organization_id: request.organization_id,
          branch_id: request.branch_id,
          organization: orgSummary(org),
          branch: branchSummary(branch),
        }
      : null,
    equipment_id: row.equipment_id,
    equipment: equipment ? equipmentSummary(equipment) : null,
    engineer_id: row.engineer_id,
    engineer: userSummary(engineer),
    status: row.status,
    overall_result: row.overall_result,
    calibration_date: row.calibration_date,
    next_due_date: row.next_due_date,
    current_version_id: row.current_version_id,
    current_version: currentRow ? presentVersion(store, currentRow) : null,
    versions: [...row.versions]
      .sort((a, b) => a.version_number - b.version_number)
      .map((version) => presentVersion(store, version)),
    submission_count: row.submission_count,
    submitted_at: row.submitted_at,
    last_submitted_at: row.last_submitted_at,
    technically_approved_at: row.technically_approved_at,
    technically_approved_by: userSummary(store.findUser(row.technically_approved_by_id)),
    final_approved_at: row.final_approved_at,
    final_approved_by: userSummary(store.findUser(row.final_approved_by_id)),
    certificate: cert ? presentCertificate(store, cert) : null,
    reviews: [...row.reviews].sort((a, b) => a.id - b.id).map((review) => presentReview(store, review)),
    permissions: {
      can_edit: isAuthor && editable,
      can_submit: isAuthor && editable && currentRow !== null && !currentRow.is_submitted,
      can_start_review: !isAuthor && isTechnicalReviewer && row.status === 'SUBMITTED',
      can_review: !isAuthor && isTechnicalReviewer && row.status === 'UNDER_TECHNICAL_REVIEW',
      can_final_approve:
        !isAuthor &&
        isFinalApprover &&
        row.status === 'TECHNICALLY_APPROVED' &&
        row.technically_approved_by_id !== viewer.id,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
