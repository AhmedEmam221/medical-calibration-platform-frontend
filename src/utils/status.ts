import type {
  CalibrationStatus,
  CertificateStatus,
  EquipmentStatus,
  Priority,
  ReportResult,
  ReportStatus,
  Role,
} from '../types/api';

export type BadgeTone =
  | 'neutral'
  | 'blue'
  | 'indigo'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'amber'
  | 'orange'
  | 'red'
  | 'violet'
  | 'slate';

export const CALIBRATION_STATUS_META: Record<CalibrationStatus, { label: string; tone: BadgeTone }> = {
  NEW: { label: 'New', tone: 'blue' },
  UNDER_REVIEW: { label: 'Under review', tone: 'indigo' },
  SCHEDULED: { label: 'Scheduled', tone: 'cyan' },
  IN_PROGRESS: { label: 'In progress', tone: 'amber' },
  REPORT_SUBMITTED: { label: 'Report submitted', tone: 'violet' },
  TECHNICAL_REVIEW: { label: 'Technical review', tone: 'violet' },
  TECHNICALLY_APPROVED: { label: 'Technically approved', tone: 'teal' },
  FINAL_APPROVED: { label: 'Final approval', tone: 'teal' },
  CERTIFICATE_ISSUED: { label: 'Certificate issued', tone: 'green' },
  RETURNED_FOR_CORRECTION: { label: 'Returned for correction', tone: 'orange' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
};

export const EQUIPMENT_STATUS_META: Record<EquipmentStatus, { label: string; tone: BadgeTone }> = {
  operational: { label: 'Operational', tone: 'green' },
  maintenance: { label: 'Maintenance', tone: 'amber' },
  out_of_service: { label: 'Out of service', tone: 'red' },
  retired: { label: 'Retired', tone: 'slate' },
};

export const REPORT_STATUS_META: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'blue' },
  UNDER_TECHNICAL_REVIEW: { label: 'Under technical review', tone: 'indigo' },
  RETURNED_FOR_CORRECTION: { label: 'Returned for correction', tone: 'orange' },
  TECHNICALLY_APPROVED: { label: 'Technically approved', tone: 'teal' },
  FINAL_APPROVED: { label: 'Final approved', tone: 'teal' },
  CERTIFICATE_ISSUED: { label: 'Certificate issued', tone: 'green' },
};

export const PRIORITY_META: Record<Priority, { label: string; tone: BadgeTone }> = {
  LOW: { label: 'Low', tone: 'slate' },
  NORMAL: { label: 'Normal', tone: 'blue' },
  HIGH: { label: 'High', tone: 'orange' },
  URGENT: { label: 'Urgent', tone: 'red' },
};

export const REPORT_RESULT_META: Record<ReportResult, { label: string; tone: BadgeTone }> = {
  PASS: { label: 'Pass', tone: 'green' },
  FAIL: { label: 'Fail', tone: 'red' },
  INCONCLUSIVE: { label: 'Inconclusive', tone: 'amber' },
};

export const CERTIFICATE_STATUS_META: Record<CertificateStatus, { label: string; tone: BadgeTone }> = {
  ISSUED: { label: 'Issued', tone: 'green' },
  REVOKED: { label: 'Revoked', tone: 'red' },
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  customer_service: 'Customer Service / Operations',
  field_engineer: 'Field Engineer',
  technical_reviewer: 'Technical Reviewer',
  final_approver: 'Final Approver',
  customer: 'Customer',
};

/** Allowed request cancellation windows, mirrored from App\Support\CalibrationStatus. */
export const CANCELLABLE_BY_STAFF: CalibrationStatus[] = ['NEW', 'UNDER_REVIEW', 'SCHEDULED'];
export const CANCELLABLE_BY_CUSTOMER: CalibrationStatus[] = ['NEW', 'UNDER_REVIEW'];
export const SCHEDULABLE_STATUSES: CalibrationStatus[] = ['UNDER_REVIEW', 'SCHEDULED'];

export function canStaffManageOrganizations(role: Role): boolean {
  return role === 'admin' || role === 'customer_service';
}

export function canStaffScheduleRequests(role: Role): boolean {
  return role === 'admin' || role === 'customer_service';
}

export function canReviewReports(role: Role): boolean {
  return role === 'admin' || role === 'technical_reviewer';
}

export function canFinalApproveReports(role: Role): boolean {
  return role === 'admin' || role === 'final_approver';
}

/** Whether this role can use the review queues at all (mirrors viewPendingReview). */
export function canViewReviewQueues(role: Role): boolean {
  return role === 'admin' || role === 'technical_reviewer' || role === 'final_approver';
}
