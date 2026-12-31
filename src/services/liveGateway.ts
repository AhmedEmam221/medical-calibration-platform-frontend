import type {
  AdminDashboard,
  AppNotification,
  AuditLog,
  Branch,
  CalibrationReport,
  CalibrationRequest,
  Certificate,
  CustomerDashboard,
  Equipment,
  EquipmentCategory,
  EquipmentDocument,
  EquipmentHistory,
  LoginResponse,
  Organization,
  PaginatedResult,
  PaginationMeta,
  PendingReviewResult,
  User,
} from '../types/api';
import type {
  ApiGateway,
  DownloadResult,
  EngineerDashboard,
  SubmitResult,
} from './gateway';
import { apiDownload, apiRequest, type QueryValue } from './apiClient';

function toQuery(filters?: object): Record<string, QueryValue> {
  const query: Record<string, QueryValue> = {};
  if (!filters) return query;
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      query[key] = value;
    }
  }
  return query;
}

/** Talks to the real Laravel REST API using Sanctum bearer tokens. */
export const liveGateway: ApiGateway = {
  auth: {
    async login(payload) {
      const result = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: payload,
        auth: false,
        skipUnauthorizedHandler: true,
      });
      return result.data;
    },
    async me() {
      const result = await apiRequest<User>('/auth/me');
      return result.data;
    },
    async logout() {
      await apiRequest<null>('/auth/logout', { method: 'POST', skipUnauthorizedHandler: true });
    },
  },

  dashboard: {
    async admin() {
      return (await apiRequest<AdminDashboard>('/dashboard/admin')).data;
    },
    async customer() {
      return (await apiRequest<CustomerDashboard>('/dashboard/customer')).data;
    },
    async engineer() {
      return (await apiRequest<EngineerDashboard>('/dashboard/engineer')).data;
    },
  },

  engineers: {
    async list(filters) {
      const result = await apiRequest<User[]>('/engineers', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<User>;
    },
  },

  organizations: {
    async list(filters) {
      const result = await apiRequest<Organization[]>('/organizations', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<Organization>;
    },
    async get(id) {
      return (await apiRequest<Organization>(`/organizations/${id}`)).data;
    },
    async create(payload) {
      return (await apiRequest<Organization>('/organizations', { method: 'POST', body: payload })).data;
    },
    async update(id, payload) {
      return (await apiRequest<Organization>(`/organizations/${id}`, { method: 'PUT', body: payload })).data;
    },
  },

  branches: {
    async list(filters) {
      const result = await apiRequest<Branch[]>('/branches', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<Branch>;
    },
    async get(id) {
      return (await apiRequest<Branch>(`/branches/${id}`)).data;
    },
    async create(payload) {
      return (await apiRequest<Branch>('/branches', { method: 'POST', body: payload })).data;
    },
    async update(id, payload) {
      return (await apiRequest<Branch>(`/branches/${id}`, { method: 'PUT', body: payload })).data;
    },
  },

  categories: {
    async list(filters) {
      const result = await apiRequest<EquipmentCategory[]>('/equipment-categories', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<EquipmentCategory>;
    },
    async create(payload) {
      return (await apiRequest<EquipmentCategory>('/equipment-categories', { method: 'POST', body: payload })).data;
    },
    async update(id, payload) {
      return (await apiRequest<EquipmentCategory>(`/equipment-categories/${id}`, { method: 'PUT', body: payload })).data;
    },
  },

  equipment: {
    async list(filters) {
      const result = await apiRequest<Equipment[]>('/equipment', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<Equipment>;
    },
    async get(id) {
      return (await apiRequest<Equipment>(`/equipment/${id}`)).data;
    },
    async create(payload) {
      return (await apiRequest<Equipment>('/equipment', { method: 'POST', body: payload })).data;
    },
    async update(id, payload) {
      return (await apiRequest<Equipment>(`/equipment/${id}`, { method: 'PUT', body: payload })).data;
    },
    async history(id) {
      return (await apiRequest<EquipmentHistory>(`/equipment/${id}/calibration-history`)).data;
    },
    async documents(id) {
      return (await apiRequest<EquipmentDocument[]>(`/equipment/${id}/documents`)).data;
    },
    async uploadDocument(equipmentId, payload) {
      const form = new FormData();
      form.append('title', payload.title);
      form.append('document_type', payload.document_type ?? 'other');
      form.append('file', payload.file);
      return (await apiRequest<EquipmentDocument>(`/equipment/${equipmentId}/documents`, {
        method: 'POST',
        body: form,
      })).data;
    },
    async deleteDocument(documentId) {
      await apiRequest<null>(`/equipment-documents/${documentId}`, { method: 'DELETE' });
    },
    async downloadDocument(document): Promise<DownloadResult> {
      return apiDownload(`/equipment-documents/${document.id}/download`, document.original_name);
    },
  },

  requests: {
    async list(filters) {
      const result = await apiRequest<CalibrationRequest[]>('/calibration-requests', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<CalibrationRequest>;
    },
    async get(id) {
      return (await apiRequest<CalibrationRequest>(`/calibration-requests/${id}`)).data;
    },
    async create(payload) {
      return (await apiRequest<CalibrationRequest>('/calibration-requests', { method: 'POST', body: payload })).data;
    },
    async acknowledge(id) {
      return (await apiRequest<CalibrationRequest>(`/calibration-requests/${id}/acknowledge`, { method: 'POST' })).data;
    },
    async schedule(id, payload) {
      return (await apiRequest<CalibrationRequest>(`/calibration-requests/${id}/schedule`, { method: 'POST', body: payload })).data;
    },
    async assignEngineer(id, payload) {
      return (await apiRequest<CalibrationRequest>(`/calibration-requests/${id}/assign-engineer`, { method: 'POST', body: payload })).data;
    },
    async cancel(id, reason) {
      return (await apiRequest<CalibrationRequest>(`/calibration-requests/${id}/cancel`, {
        method: 'POST',
        body: { cancellation_reason: reason },
      })).data;
    },
  },

  engineer: {
    async tasks(filters) {
      const result = await apiRequest<CalibrationRequest[]>('/engineer/tasks', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<CalibrationRequest>;
    },
    async task(id) {
      return (await apiRequest<CalibrationRequest>(`/engineer/tasks/${id}`)).data;
    },
    async startTask(id) {
      return (await apiRequest<CalibrationRequest>(`/engineer/tasks/${id}/start`, { method: 'POST' })).data;
    },
  },

  reports: {
    async list(filters) {
      const result = await apiRequest<CalibrationReport[]>('/reports', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<CalibrationReport>;
    },
    async pendingReview(filters) {
      const result = await apiRequest<CalibrationReport[], { stages: Array<'technical' | 'final'> }>('/reports/pending-review', {
        query: toQuery(filters),
      });
      return {
        data: result.data,
        meta: { ...result.meta, stages: result.meta.stages ?? [] },
      } as PendingReviewResult;
    },
    async get(id) {
      return (await apiRequest<CalibrationReport>(`/reports/${id}`)).data;
    },
    async create(requestId, payload) {
      return (await apiRequest<CalibrationReport>(`/calibration-requests/${requestId}/reports`, {
        method: 'POST',
        body: payload,
      })).data;
    },
    async updateDraft(id, payload) {
      return (await apiRequest<CalibrationReport>(`/reports/${id}/draft`, { method: 'PUT', body: payload })).data;
    },
    async submit(id, payload): Promise<SubmitResult> {
      const result = await apiRequest<CalibrationReport, { idempotent_replay?: boolean }>(`/reports/${id}/submit`, {
        method: 'POST',
        body: payload ?? {},
      });
      return { report: result.data, replayed: Boolean(result.meta.idempotent_replay) };
    },
    async startReview(id): Promise<SubmitResult> {
      const result = await apiRequest<CalibrationReport, { idempotent_replay?: boolean }>(`/reports/${id}/start-review`, {
        method: 'POST',
      });
      return { report: result.data, replayed: Boolean(result.meta.idempotent_replay) };
    },
    async review(id, payload) {
      return (await apiRequest<CalibrationReport>(`/reports/${id}/review`, { method: 'POST', body: payload })).data;
    },
    async finalApproval(id, payload) {
      return (await apiRequest<CalibrationReport>(`/reports/${id}/final-approval`, { method: 'POST', body: payload })).data;
    },
  },

  certificates: {
    async list(filters) {
      const result = await apiRequest<Certificate[]>('/certificates', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<Certificate>;
    },
    async get(id) {
      return (await apiRequest<Certificate>(`/certificates/${id}`)).data;
    },
    async download(certificate): Promise<DownloadResult> {
      return apiDownload(`/certificates/${certificate.id}/download`, `${certificate.certificate_number}.pdf`);
    },
  },

  notifications: {
    async list(filters) {
      const result = await apiRequest<AppNotification[], PaginationMeta & { unread_count?: number }>('/notifications', {
        query: toQuery(filters),
      });
      return {
        data: result.data,
        meta: { ...result.meta, unread_count: result.meta.unread_count ?? 0 },
      };
    },
    async markRead(id) {
      return (await apiRequest<AppNotification>(`/notifications/${id}/read`, { method: 'POST' })).data;
    },
    async markAllRead() {
      return (await apiRequest<{ updated: number }>('/notifications/read-all', { method: 'POST' })).data;
    },
  },

  auditLogs: {
    async list(filters) {
      const result = await apiRequest<AuditLog[]>('/audit-logs', { query: toQuery(filters) });
      return result as unknown as PaginatedResult<AuditLog>;
    },
  },
};
