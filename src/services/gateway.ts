import type {
  AdminDashboard,
  AppNotification,
  AssignEngineerPayload,
  AuditLog,
  Branch,
  BranchFilters,
  BranchPayload,
  CalibrationReport,
  CalibrationRequest,
  CalibrationRequestFilters,
  CalibrationRequestPayload,
  Certificate,
  CertificateFilters,
  CustomerDashboard,
  Equipment,
  EquipmentCategory,
  EquipmentCategoryPayload,
  EquipmentDocument,
  EquipmentDocumentType,
  EquipmentFilters,
  EquipmentHistory,
  EquipmentPayload,
  EngineerFilters,
  ListParams,
  LoginPayload,
  LoginResponse,
  NotificationFilters,
  Organization,
  OrganizationFilters,
  OrganizationPayload,
  PaginatedResult,
  PendingReviewFilters,
  PendingReviewResult,
  ReportContentPayload,
  ReportFilters,
  ReviewPayload,
  SchedulePayload,
  User,
} from '../types/api';

export interface EngineerDashboard {
  tasks: {
    total: number;
    active: number;
    completed: number;
    by_status: Record<string, number>;
  };
  reports: {
    total: number;
    drafts: number;
    by_status: Record<string, number>;
  };
  scheduled_visits: CalibrationRequest[];
  active_tasks: CalibrationRequest[];
  editable_reports: CalibrationReport[];
}

export interface CategoryFilters extends ListParams {
  search?: string;
}

export interface EngineerTaskFilters extends ListParams {
  status?: string;
  engineer_id?: number | '';
  scheduled_from?: string;
  scheduled_to?: string;
  search?: string;
}

export interface AuditLogFilters extends ListParams {
  action?: string;
  user_id?: number | '';
  auditable_type?: string;
  auditable_id?: number | '';
  date_from?: string;
  date_to?: string;
  search?: string;
}

export interface EquipmentDocumentPayload {
  title: string;
  document_type?: EquipmentDocumentType;
  file: File;
}

export interface CreateReportPayload extends ReportContentPayload {
  equipment_id: number;
}

export interface UpdateDraftPayload extends ReportContentPayload {
  expected_updated_at?: string | null;
}

export interface SubmitReportPayload {
  idempotency_key?: string | null;
  expected_updated_at?: string | null;
}

export interface SubmitResult {
  report: CalibrationReport;
  replayed: boolean;
}

export interface DownloadResult {
  blob: Blob;
  filename: string;
}

/**
 * Single contract implemented twice:
 *  - liveGateway  -> Laravel API at /api/v1 (default)
 *  - mockGateway  -> in-browser demo data (only when VITE_DEMO_MODE=true)
 */
export interface ApiGateway {
  auth: {
    login(payload: LoginPayload): Promise<LoginResponse>;
    me(): Promise<User>;
    logout(): Promise<void>;
  };
  dashboard: {
    admin(): Promise<AdminDashboard>;
    customer(): Promise<CustomerDashboard>;
    engineer(): Promise<EngineerDashboard>;
  };
  engineers: {
    list(filters?: EngineerFilters): Promise<PaginatedResult<User>>;
  };
  organizations: {
    list(filters?: OrganizationFilters): Promise<PaginatedResult<Organization>>;
    get(id: number): Promise<Organization>;
    create(payload: OrganizationPayload): Promise<Organization>;
    update(id: number, payload: OrganizationPayload): Promise<Organization>;
  };
  branches: {
    list(filters?: BranchFilters): Promise<PaginatedResult<Branch>>;
    get(id: number): Promise<Branch>;
    create(payload: BranchPayload): Promise<Branch>;
    update(id: number, payload: BranchPayload): Promise<Branch>;
  };
  categories: {
    list(filters?: CategoryFilters): Promise<PaginatedResult<EquipmentCategory>>;
    create(payload: EquipmentCategoryPayload): Promise<EquipmentCategory>;
    update(id: number, payload: EquipmentCategoryPayload): Promise<EquipmentCategory>;
  };
  equipment: {
    list(filters?: EquipmentFilters): Promise<PaginatedResult<Equipment>>;
    get(id: number): Promise<Equipment>;
    create(payload: EquipmentPayload): Promise<Equipment>;
    update(id: number, payload: EquipmentPayload): Promise<Equipment>;
    history(id: number): Promise<EquipmentHistory>;
    documents(id: number): Promise<EquipmentDocument[]>;
    uploadDocument(equipmentId: number, payload: EquipmentDocumentPayload): Promise<EquipmentDocument>;
    deleteDocument(documentId: number): Promise<void>;
    downloadDocument(document: EquipmentDocument): Promise<DownloadResult>;
  };
  requests: {
    list(filters?: CalibrationRequestFilters): Promise<PaginatedResult<CalibrationRequest>>;
    get(id: number): Promise<CalibrationRequest>;
    create(payload: CalibrationRequestPayload): Promise<CalibrationRequest>;
    acknowledge(id: number): Promise<CalibrationRequest>;
    schedule(id: number, payload: SchedulePayload): Promise<CalibrationRequest>;
    assignEngineer(id: number, payload: AssignEngineerPayload): Promise<CalibrationRequest>;
    cancel(id: number, reason: string): Promise<CalibrationRequest>;
  };
  engineer: {
    tasks(filters?: EngineerTaskFilters): Promise<PaginatedResult<CalibrationRequest>>;
    task(id: number): Promise<CalibrationRequest>;
    startTask(id: number): Promise<CalibrationRequest>;
  };
  reports: {
    list(filters?: ReportFilters): Promise<PaginatedResult<CalibrationReport>>;
    pendingReview(filters?: PendingReviewFilters): Promise<PendingReviewResult>;
    get(id: number): Promise<CalibrationReport>;
    create(requestId: number, payload: CreateReportPayload): Promise<CalibrationReport>;
    updateDraft(id: number, payload: UpdateDraftPayload): Promise<CalibrationReport>;
    submit(id: number, payload?: SubmitReportPayload): Promise<SubmitResult>;
    startReview(id: number): Promise<SubmitResult>;
    review(id: number, payload: ReviewPayload): Promise<CalibrationReport>;
    finalApproval(id: number, payload: ReviewPayload): Promise<CalibrationReport>;
  };
  certificates: {
    list(filters?: CertificateFilters): Promise<PaginatedResult<Certificate>>;
    get(id: number): Promise<Certificate>;
    download(certificate: Certificate): Promise<DownloadResult>;
  };
  notifications: {
    list(filters?: NotificationFilters): Promise<PaginatedResult<AppNotification, { unread_count: number }>>;
    markRead(id: number): Promise<AppNotification>;
    markAllRead(): Promise<{ updated: number }>;
  };
  auditLogs: {
    list(filters?: AuditLogFilters): Promise<PaginatedResult<AuditLog>>;
  };
}
