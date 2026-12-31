/**
 * Types mirroring the Laravel API resources in backend/app/Http/Resources
 * and the validation rules in backend/app/Http/Requests.
 */

export type Role =
  | 'admin'
  | 'customer_service'
  | 'field_engineer'
  | 'technical_reviewer'
  | 'final_approver'
  | 'customer';

export const STAFF_ROLES: Role[] = [
  'admin',
  'customer_service',
  'field_engineer',
  'technical_reviewer',
  'final_approver',
];

export type OrganizationType = 'calibration_company' | 'customer';

export type EquipmentStatus = 'operational' | 'maintenance' | 'out_of_service' | 'retired';

export type CalibrationStatus =
  | 'NEW'
  | 'UNDER_REVIEW'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'REPORT_SUBMITTED'
  | 'TECHNICAL_REVIEW'
  | 'TECHNICALLY_APPROVED'
  | 'FINAL_APPROVED'
  | 'CERTIFICATE_ISSUED'
  | 'RETURNED_FOR_CORRECTION'
  | 'CANCELLED';

export type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type ReportStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_TECHNICAL_REVIEW'
  | 'RETURNED_FOR_CORRECTION'
  | 'TECHNICALLY_APPROVED'
  | 'FINAL_APPROVED'
  | 'CERTIFICATE_ISSUED';

export type ReportResult = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
export type ReviewDecision = 'PENDING' | 'APPROVED' | 'RETURNED';
export type ReviewAction = 'approve' | 'return';
export type ReviewStage = 'TECHNICAL' | 'FINAL';
export type CertificateStatus = 'ISSUED' | 'REVOKED';
export type AppointmentStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
export type EquipmentDocumentType = 'manual' | 'certificate' | 'calibration_report' | 'other';

export const CALIBRATION_STATUSES: CalibrationStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'SCHEDULED',
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'FINAL_APPROVED',
  'CERTIFICATE_ISSUED',
  'RETURNED_FOR_CORRECTION',
  'CANCELLED',
];

export const EQUIPMENT_STATUSES: EquipmentStatus[] = [
  'operational',
  'maintenance',
  'out_of_service',
  'retired',
];

export const PRIORITIES: Priority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

export const REPORT_STATUSES: ReportStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_TECHNICAL_REVIEW',
  'RETURNED_FOR_CORRECTION',
  'TECHNICALLY_APPROVED',
  'FINAL_APPROVED',
  'CERTIFICATE_ISSUED',
];

export const REPORT_RESULTS: ReportResult[] = ['PASS', 'FAIL', 'INCONCLUSIVE'];

export const EQUIPMENT_DOCUMENT_TYPES: EquipmentDocumentType[] = [
  'manual',
  'certificate',
  'calibration_report',
  'other',
];

/* -------------------------------------------------------------------------- */
/* Envelopes                                                                  */
/* -------------------------------------------------------------------------- */

export interface PaginationMeta {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
  from: number | null;
  to: number | null;
}

export interface PaginatedResult<T, M extends Record<string, unknown> = Record<string, never>> {
  data: T[];
  meta: PaginationMeta & M;
}

export interface ListParams {
  page?: number;
  per_page?: number;
}

export interface EngineerFilters extends ListParams {
  is_active?: boolean;
  search?: string;
}

/* -------------------------------------------------------------------------- */
/* Auth & users                                                               */
/* -------------------------------------------------------------------------- */

export interface UserSummary {
  id: number;
  name: string;
  email: string;
  role: Role;
  phone: string | null;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  role_label: string;
  phone: string | null;
  job_title: string | null;
  is_active: boolean;
  organization_id: number | null;
  branch_id: number | null;
  organization: Pick<Organization, 'id' | 'name' | 'type' | 'code'> | null;
  branch: Pick<Branch, 'id' | 'name'> | null;
  organization_ids: number[];
  created_at: string | null;
  updated_at: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
  device_name?: string;
}

export interface LoginResponse {
  user: User;
  token: string;
  token_type: string;
}

/* -------------------------------------------------------------------------- */
/* Organizations, branches, categories                                        */
/* -------------------------------------------------------------------------- */

export interface OrganizationSummary {
  id: number;
  name: string;
  type: OrganizationType;
  code: string | null;
}

export interface Organization {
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
  branches_count: number;
  equipment_count: number;
  branches?: Branch[];
  created_at: string | null;
  updated_at: string | null;
}

export interface OrganizationPayload {
  name: string;
  type?: OrganizationType;
  code?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  contact_person?: string | null;
  is_active?: boolean;
}

export interface OrganizationFilters extends ListParams {
  type?: OrganizationType | '';
  is_active?: boolean | '';
  search?: string;
}

export interface Branch {
  id: number;
  organization_id: number;
  organization: OrganizationSummary | null;
  name: string;
  code: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  contact_person: string | null;
  is_active: boolean;
  equipment_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface BranchPayload {
  organization_id?: number;
  name: string;
  code?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  contact_person?: string | null;
  is_active?: boolean;
}

export interface BranchFilters extends ListParams {
  organization_id?: number | '';
  is_active?: boolean | '';
  search?: string;
}

export interface EquipmentCategory {
  id: number;
  name: string;
  description: string | null;
  equipment_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface EquipmentCategoryPayload {
  name: string;
  description?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Equipment                                                                  */
/* -------------------------------------------------------------------------- */

export interface BranchSummary {
  id: number;
  name: string;
  code: string | null;
  city: string | null;
}

export interface EquipmentSummary {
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
}

export interface Equipment {
  id: number;
  organization_id: number;
  branch_id: number;
  category_id: number;
  organization: OrganizationSummary | null;
  branch: BranchSummary | null;
  category: { id: number; name: string } | null;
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
  is_calibration_overdue: boolean;
  days_until_due: number | null;
  documents_count: number;
  documents?: EquipmentDocument[];
  created_at: string | null;
  updated_at: string | null;
}

export interface EquipmentPayload {
  organization_id?: number;
  branch_id: number;
  category_id: number;
  name: string;
  manufacturer?: string | null;
  model?: string | null;
  serial_number: string;
  asset_tag?: string | null;
  calibration_interval_months?: number;
  last_calibration_date?: string | null;
  next_calibration_due_date?: string | null;
  equipment_operational_status?: EquipmentStatus;
  notes?: string | null;
}

export interface EquipmentFilters extends ListParams {
  organization_id?: number | '';
  branch_id?: number | '';
  category_id?: number | '';
  equipment_operational_status?: EquipmentStatus | '';
  overdue?: boolean | '';
  due_before?: string;
  search?: string;
}

export interface EquipmentDocument {
  id: number;
  equipment_id: number;
  title: string;
  document_type: EquipmentDocumentType;
  original_name: string;
  mime_type: string | null;
  file_size: number;
  uploaded_by: UserSummary | null;
  download_url: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface EquipmentHistory {
  equipment: Equipment;
  requests: CalibrationRequest[];
  reports: CalibrationReport[];
  certificates: Certificate[];
}

/* -------------------------------------------------------------------------- */
/* Calibration requests                                                       */
/* -------------------------------------------------------------------------- */

export interface Appointment {
  id: number;
  scheduled_date: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  status: AppointmentStatus;
  notes: string | null;
}

export interface ActiveAssignment {
  id: number;
  engineer: UserSummary | null;
  assigned_at: string | null;
  notes: string | null;
}

export interface RequestItem {
  id: number;
  equipment_id: number;
  notes: string | null;
  equipment: (EquipmentSummary & { notes: string | null }) | null;
}

export interface RequestReportSummary {
  id: number;
  equipment_id: number;
  engineer_id: number;
  status: ReportStatus;
  overall_result: ReportResult | null;
  calibration_date: string | null;
  next_due_date: string | null;
  current_version_number: number | null;
  certificate: CertificateSummary | null;
  updated_at: string | null;
}

export interface CertificateSummary {
  id: number;
  certificate_number: string;
  status: CertificateStatus;
  issued_at: string | null;
  equipment_id: number;
}

export interface CalibrationRequest {
  id: number;
  request_number: string;
  organization_id: number;
  organization: OrganizationSummary | null;
  branch_id: number;
  branch: (BranchSummary & { address: string | null; phone: string | null }) | null;
  requested_by: UserSummary | null;
  description: string | null;
  priority: Priority;
  status: CalibrationStatus;
  scheduled_date: string | null;
  appointment: Appointment | null;
  active_assignment: ActiveAssignment | null;
  acknowledged_at: string | null;
  acknowledged_by: UserSummary | null;
  work_started_at: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  cancelled_by: UserSummary | null;
  items_count: number;
  items: RequestItem[];
  reports: RequestReportSummary[];
  certificates: CertificateSummary[];
  created_at: string | null;
  updated_at: string | null;
}

export interface CalibrationRequestPayload {
  organization_id?: number;
  branch_id: number;
  description?: string | null;
  priority?: Priority;
  equipment_ids: number[];
}

export interface CalibrationRequestFilters extends ListParams {
  status?: CalibrationStatus | '';
  priority?: Priority | '';
  organization_id?: number | '';
  branch_id?: number | '';
  scheduled_from?: string;
  scheduled_to?: string;
  search?: string;
}

export interface SchedulePayload {
  scheduled_date: string;
  start_time?: string | null;
  end_time?: string | null;
  location?: string | null;
  notes?: string | null;
}

export interface AssignEngineerPayload {
  engineer_id: number;
  notes?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

export interface MeasurementInput {
  parameter_name: string;
  unit?: string | null;
  reference_value?: number | null;
  measured_value: number;
  tolerance_min?: number | null;
  tolerance_max?: number | null;
  remarks?: string | null;
}

export interface ReportMeasurement extends Required<Omit<MeasurementInput, 'remarks'>> {
  id: number;
  deviation: number | null;
  passed: boolean | null;
  remarks: string | null;
  sequence: number;
}

export interface StandardUsed {
  name: string;
  certificate_number?: string | null;
  valid_until?: string | null;
}

export interface EnvironmentalConditions {
  temperature_c?: number | null;
  humidity_percent?: number | null;
}

export interface ReportContentPayload {
  calibration_date: string;
  next_due_date: string;
  overall_result: ReportResult;
  summary: string;
  environmental_conditions?: EnvironmentalConditions | null;
  standards_used?: StandardUsed[] | null;
  measurements: MeasurementInput[];
}

export interface ReportContent {
  calibration_date: string | null;
  next_due_date: string | null;
  overall_result: ReportResult | null;
  summary: string | null;
  environmental_conditions: EnvironmentalConditions | null;
  standards_used: StandardUsed[] | null;
  measurements: ReportMeasurement[];
}

export interface ReportVersion extends ReportContent {
  id: number;
  calibration_report_id: number;
  version_number: number;
  is_submitted: boolean;
  submitted_at: string | null;
  created_by: UserSummary | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ReportReview {
  id: number;
  calibration_report_id: number;
  calibration_report_version_id: number | null;
  stage: ReviewStage;
  decision: ReviewDecision;
  comments: string | null;
  reviewer: UserSummary | null;
  started_at: string | null;
  decided_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ReportPermissions {
  can_edit: boolean;
  can_submit: boolean;
  can_start_review: boolean;
  can_review: boolean;
  can_final_approve: boolean;
}

export interface CalibrationReport {
  id: number;
  calibration_request_id: number;
  request: {
    id: number;
    request_number: string;
    status: CalibrationStatus;
    organization_id: number;
    branch_id: number;
    organization: OrganizationSummary | null;
    branch: BranchSummary | null;
  } | null;
  equipment_id: number;
  equipment: EquipmentSummary | null;
  engineer_id: number;
  engineer: UserSummary | null;
  status: ReportStatus;
  overall_result: ReportResult | null;
  calibration_date: string | null;
  next_due_date: string | null;
  current_version_id: number | null;
  current_version: ReportVersion | null;
  versions: ReportVersion[];
  submission_count: number;
  submitted_at: string | null;
  last_submitted_at: string | null;
  technically_approved_at: string | null;
  technically_approved_by: UserSummary | null;
  final_approved_at: string | null;
  final_approved_by: UserSummary | null;
  certificate: Certificate | null;
  reviews: ReportReview[];
  permissions: ReportPermissions;
  created_at: string | null;
  updated_at: string | null;
}

export interface ReportFilters extends ListParams {
  status?: ReportStatus | '';
  overall_result?: ReportResult | '';
  equipment_id?: number | '';
  calibration_request_id?: number | '';
  engineer_id?: number | '';
}

export interface PendingReviewFilters extends ListParams {
  stage?: 'technical' | 'final';
}

export type PendingReviewResult = PaginatedResult<CalibrationReport, { stages: Array<'technical' | 'final'> }>;

export interface ReviewPayload {
  decision: ReviewAction;
  comments?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Certificates                                                               */
/* -------------------------------------------------------------------------- */

export interface Certificate {
  id: number;
  certificate_number: string;
  verification_code: string;
  status: CertificateStatus;
  issued_at: string | null;
  calibration_report_id: number;
  calibration_request_id: number;
  request: { id: number; request_number: string; status: CalibrationStatus } | null;
  equipment: EquipmentSummary | null;
  organization: { id: number; name: string } | null;
  issued_by: UserSummary | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  download_url: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface CertificateFilters extends ListParams {
  status?: CertificateStatus | '';
  organization_id?: number | '';
  equipment_id?: number | '';
  calibration_request_id?: number | '';
  issued_from?: string;
  issued_to?: string;
  search?: string;
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  is_read: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface NotificationFilters extends ListParams {
  unread?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Dashboards                                                                 */
/* -------------------------------------------------------------------------- */

export interface AdminDashboard {
  requests: {
    total: number;
    open: number;
    by_status: Record<CalibrationStatus, number>;
    unassigned_scheduled: number;
  };
  reports: {
    awaiting_technical_review: number;
    under_technical_review: number;
    awaiting_final_approval: number;
    returned_for_correction: number;
  };
  equipment: {
    total: number;
    by_status: Record<EquipmentStatus, number>;
    overdue_calibration: number;
    due_within_30_days: number;
  };
  certificates: { total: number; issued: number };
  organizations: { total: number; customers: number };
  engineers: { active: number };
  recent_requests: CalibrationRequest[];
  upcoming_calibrations: Equipment[];
}

export interface CustomerDashboard {
  requests: {
    total: number;
    open: number;
    by_status: Record<CalibrationStatus, number>;
  };
  equipment: {
    total: number;
    by_status: Record<EquipmentStatus, number>;
    overdue_calibration: number;
    due_within_30_days: number;
  };
  certificates: { total: number; issued: number };
  recent_requests: CalibrationRequest[];
  recent_certificates: Certificate[];
  upcoming_appointments: Array<{
    id: number;
    calibration_request_id: number;
    request_number: string | null;
    scheduled_date: string | null;
    start_time: string | null;
    end_time: string | null;
    location: string | null;
    branch: { id: number; name: string } | null;
  }>;
  upcoming_calibrations: Equipment[];
}

/* -------------------------------------------------------------------------- */
/* Audit logs (inventory / future use)                                        */
/* -------------------------------------------------------------------------- */

export interface AuditLog {
  id: number;
  action: string;
  description: string | null;
  user: UserSummary | null;
  auditable_type: string | null;
  auditable_id: number | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string | null;
}
