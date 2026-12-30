/**
 * In-memory data store for demo mode (VITE_DEMO_MODE=true only).
 * Rows are stored in a normalized-enough shape and "presented" as API resources
 * by presenters.ts. Authorization, validation and workflow rules live in the
 * mock operation modules (catalog.ts, requests.ts, reports.ts, auth.ts).
 */
import { ApiError } from '../services/apiClient';
import type {
  Appointment,
  AuditLog,
  EquipmentCategory,
  EquipmentDocument,
  EquipmentStatus,
  OrganizationType,
  Priority,
  ReportMeasurement,
  ReportResult,
  ReportReview,
  ReportStatus,
  Role,
  User,
} from '../types/api';

export interface OrganizationRow {
  id: number;
  name: string;
  type: OrganizationType;
  code: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  contact_person: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BranchRow {
  id: number;
  organization_id: number;
  name: string;
  code: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  contact_person: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserRow extends User {
  password: string;
}

export interface EquipmentRow {
  id: number;
  organization_id: number;
  branch_id: number;
  category_id: number;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string;
  asset_tag: string | null;
  calibration_interval_months: number;
  last_calibration_date: string | null;
  next_calibration_due_date: string | null;
  equipment_operational_status: EquipmentStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: number;
  equipment_id: number;
  title: string;
  document_type: EquipmentDocument['document_type'];
  original_name: string;
  mime_type: string | null;
  file_size: number;
  uploaded_by_id: number;
  created_at: string;
  updated_at: string;
}

export interface AssignmentRow {
  id: number;
  engineer_id: number;
  assigned_at: string | null;
  notes: string | null;
}

export interface RequestItemRow {
  id: number;
  equipment_id: number;
  notes: string | null;
}

export interface RequestRow {
  id: number;
  request_number: string;
  organization_id: number;
  branch_id: number;
  requested_by_id: number;
  description: string | null;
  priority: Priority;
  status: CalibrationStatusValue;
  scheduled_date: string | null;
  appointment: Appointment | null;
  acknowledged_at: string | null;
  acknowledged_by_id: number | null;
  work_started_at: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  cancelled_by_id: number | null;
  active_assignment: AssignmentRow | null;
  items: RequestItemRow[];
  created_at: string;
  updated_at: string;
}

export type CalibrationStatusValue = import('../types/api').CalibrationStatus;

export interface ReportVersionRow {
  id: number;
  calibration_report_id: number;
  version_number: number;
  is_submitted: boolean;
  submitted_at: string | null;
  created_by_id: number;
  calibration_date: string | null;
  next_due_date: string | null;
  overall_result: ReportResult | null;
  summary: string | null;
  environmental_conditions: { temperature_c?: number | null; humidity_percent?: number | null } | null;
  standards_used: Array<{ name: string; certificate_number?: string | null; valid_until?: string | null }> | null;
  measurements: ReportMeasurement[];
  created_at: string;
  updated_at: string;
}

export interface ReportRow {
  id: number;
  calibration_request_id: number;
  equipment_id: number;
  engineer_id: number;
  status: ReportStatus;
  overall_result: ReportResult | null;
  calibration_date: string | null;
  next_due_date: string | null;
  current_version_id: number | null;
  versions: ReportVersionRow[];
  submission_count: number;
  submitted_at: string | null;
  last_submitted_at: string | null;
  technically_approved_at: string | null;
  technically_approved_by_id: number | null;
  final_approved_at: string | null;
  final_approved_by_id: number | null;
  reviews: ReportReview[];
  last_submission_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface CertificateRow {
  id: number;
  certificate_number: string;
  verification_code: string;
  status: 'ISSUED' | 'REVOKED';
  issued_at: string | null;
  calibration_report_id: number;
  calibration_request_id: number;
  equipment_id: number;
  organization_id: number;
  issued_by_id: number | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: number;
  user_id: number;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditRow extends AuditLog {
  user_id: number | null;
}

export const STAFF_ROLE_LIST: Role[] = [
  'admin',
  'customer_service',
  'field_engineer',
  'technical_reviewer',
  'final_approver',
];

export function nowIso(): string {
  return new Date().toISOString();
}

/** Returns a timestamp strictly later than `previous` (optimistic-concurrency token). */
export function bumpIso(previous?: string | null): string {
  const now = Date.now();
  const prev = previous ? Date.parse(previous) : 0;
  return new Date(Math.max(now, (Number.isNaN(prev) ? 0 : prev) + 1000)).toISOString();
}

export function localTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(days: number, from: Date = new Date()): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, 12, 0, 0);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function forbidden(message = 'This action is unauthorized.', code = 'FORBIDDEN'): never {
  throw new ApiError(message, 403, code);
}

export function notFound(message = 'Resource not found.'): never {
  throw new ApiError(message, 404, 'NOT_FOUND');
}

export function conflict(code: string, message: string, details: Record<string, unknown> = {}): never {
  throw new ApiError(message, 409, code, details);
}

export function validationError(errors: Record<string, string[]>): never {
  throw new ApiError('The given data was invalid.', 422, 'VALIDATION_ERROR', errors);
}

export function unprocessable(code: string, message: string): never {
  throw new ApiError(message, 422, code);
}

export class MockStore {
  organizations: OrganizationRow[] = [];
  branches: BranchRow[] = [];
  categories: EquipmentCategory[] = [];
  users: UserRow[] = [];
  equipment: EquipmentRow[] = [];
  documents: DocumentRow[] = [];
  requests: RequestRow[] = [];
  reports: ReportRow[] = [];
  certificates: CertificateRow[] = [];
  notifications: NotificationRow[] = [];
  auditLogs: AuditRow[] = [];

  private counters: Record<string, number> = {};
  activeTokens = new Set<string>();

  nextId(key: string): number {
    const current = this.counters[key] ?? 0;
    const next = current + 1;
    this.counters[key] = next;
    return next;
  }

  findUser(id: number | null | undefined): UserRow | undefined {
    return this.users.find((user) => user.id === id);
  }

  findOrganization(id: number | null | undefined): OrganizationRow | undefined {
    return this.organizations.find((org) => org.id === id);
  }

  findBranch(id: number | null | undefined): BranchRow | undefined {
    return this.branches.find((branch) => branch.id === id);
  }

  findEquipment(id: number | null | undefined): EquipmentRow | undefined {
    return this.equipment.find((item) => item.id === id);
  }

  findCategory(id: number | null | undefined): EquipmentCategory | undefined {
    return this.categories.find((category) => category.id === id);
  }

  findRequest(id: number): RequestRow | undefined {
    return this.requests.find((request) => request.id === id);
  }

  findReport(id: number): ReportRow | undefined {
    return this.reports.find((report) => report.id === id);
  }

  findCertificate(id: number): CertificateRow | undefined {
    return this.certificates.find((cert) => cert.id === id);
  }

  /** Resolves the signed-in demo user from a demo bearer token. */
  resolveActor(token: string | null): UserRow {
    if (!token || !this.activeTokens.has(token)) {
      throw new ApiError('Unauthenticated.', 401, 'UNAUTHENTICATED');
    }
    const match = /^demo-token-(\d+)-/.exec(token);
    const user = match ? this.findUser(Number(match[1])) : undefined;
    if (!user) throw new ApiError('Unauthenticated.', 401, 'UNAUTHENTICATED');
    return user;
  }

  addAudit(
    actor: UserRow | null,
    action: string,
    description: string,
    auditableType: string | null = null,
    auditableId: number | null = null,
    oldValues: Record<string, unknown> | null = null,
    newValues: Record<string, unknown> | null = null,
  ): void {
    const timestamp = nowIso();
    this.auditLogs.push({
      id: this.nextId('audit'),
      user_id: actor?.id ?? null,
      action,
      description,
      user: actor
        ? { id: actor.id, name: actor.name, email: actor.email, role: actor.role, phone: actor.phone }
        : null,
      auditable_type: auditableType,
      auditable_id: auditableId,
      old_values: oldValues,
      new_values: newValues,
      ip_address: '127.0.0.1',
      user_agent: 'Demo mode (in-browser store)',
      created_at: timestamp,
    });
  }

  addNotification(
    userId: number,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown> | null = null,
  ): void {
    if (!this.findUser(userId)) return;
    const timestamp = nowIso();
    this.notifications.push({
      id: this.nextId('notification'),
      user_id: userId,
      type,
      title,
      body,
      data,
      read_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    });
  }

  notifyRoles(
    roles: Role[],
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown> | null = null,
    exceptUserId: number | null = null,
  ): void {
    for (const user of this.users) {
      if (user.is_active && roles.includes(user.role) && user.id !== exceptUserId) {
        this.addNotification(user.id, type, title, body, data);
      }
    }
  }

  notifyOrganizationCustomers(
    organizationId: number,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown> | null = null,
    exceptUserId: number | null = null,
  ): void {
    for (const user of this.users) {
      if (
        user.is_active &&
        user.role === 'customer' &&
        user.organization_ids.includes(organizationId) &&
        user.id !== exceptUserId
      ) {
        this.addNotification(user.id, type, title, body, data);
      }
    }
  }

  seedOrganization(
    data: Pick<OrganizationRow, 'name' | 'type'> & Partial<OrganizationRow>,
  ): OrganizationRow {
    const timestamp = nowIso();
    const row: OrganizationRow = {
      id: this.nextId('organization'),
      name: data.name,
      type: data.type,
      code: data.code ?? null,
      email: data.email ?? null,
      phone: data.phone ?? null,
      address: data.address ?? null,
      city: data.city ?? null,
      country: data.country ?? null,
      contact_person: data.contact_person ?? null,
      is_active: data.is_active ?? true,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.organizations.push(row);
    return row;
  }

  seedBranch(data: Pick<BranchRow, 'organization_id' | 'name'> & Partial<BranchRow>): BranchRow {
    const timestamp = nowIso();
    const row: BranchRow = {
      id: this.nextId('branch'),
      organization_id: data.organization_id,
      name: data.name,
      code: data.code ?? null,
      address: data.address ?? null,
      city: data.city ?? null,
      phone: data.phone ?? null,
      contact_person: data.contact_person ?? null,
      is_active: data.is_active ?? true,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.branches.push(row);
    return row;
  }

  seedCategory(name: string, description: string | null = null): EquipmentCategory {
    const timestamp = nowIso();
    const row: EquipmentCategory = {
      id: this.nextId('category'),
      name,
      description,
      equipment_count: 0,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.categories.push(row);
    return row;
  }

  seedUser(
    data: Pick<UserRow, 'name' | 'email' | 'role' | 'organization_id' | 'organization_ids' | 'password'> &
      Partial<UserRow>,
  ): UserRow {
    const timestamp = nowIso();
    const row: UserRow = {
      id: this.nextId('user'),
      name: data.name,
      email: data.email,
      role: data.role,
      role_label: data.role_label ?? data.role,
      phone: data.phone ?? null,
      job_title: data.job_title ?? null,
      is_active: data.is_active ?? true,
      organization_id: data.organization_id,
      branch_id: data.branch_id ?? null,
      organization: data.organization ?? null,
      branch: data.branch ?? null,
      organization_ids: data.organization_ids,
      created_at: timestamp,
      updated_at: timestamp,
      password: data.password,
    };
    this.users.push(row);
    return row;
  }

  seedEquipment(
    data: Pick<
      EquipmentRow,
      'organization_id' | 'branch_id' | 'category_id' | 'name' | 'serial_number'
    > &
      Partial<EquipmentRow>,
  ): EquipmentRow {
    const timestamp = nowIso();
    const row: EquipmentRow = {
      id: this.nextId('equipment'),
      organization_id: data.organization_id,
      branch_id: data.branch_id,
      category_id: data.category_id,
      name: data.name,
      manufacturer: data.manufacturer ?? null,
      model: data.model ?? null,
      serial_number: data.serial_number,
      asset_tag: data.asset_tag ?? null,
      calibration_interval_months: data.calibration_interval_months ?? 12,
      last_calibration_date: data.last_calibration_date ?? null,
      next_calibration_due_date: data.next_calibration_due_date ?? null,
      equipment_operational_status: data.equipment_operational_status ?? 'operational',
      notes: data.notes ?? null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.equipment.push(row);
    return row;
  }

  seedDocument(data: Omit<DocumentRow, 'id' | 'created_at' | 'updated_at'>): EquipmentDocument {
    const timestamp = nowIso();
    const row: DocumentRow = {
      ...data,
      id: this.nextId('document'),
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.documents.push(row);
    return {
      id: row.id,
      equipment_id: row.equipment_id,
      title: row.title,
      document_type: row.document_type,
      original_name: row.original_name,
      mime_type: row.mime_type,
      file_size: row.file_size,
      uploaded_by: null,
      download_url: `/api/v1/equipment-documents/${row.id}/download`,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
