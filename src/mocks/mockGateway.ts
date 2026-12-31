/**
 * Demo implementation of ApiGateway backed by the in-memory MockStore.
 * This is ONLY used when VITE_DEMO_MODE=true. It never calls the network and
 * never pretends a failed mutation succeeded: every operation either returns
 * the same resource shapes as the Laravel API or throws an ApiError.
 */
import type { AuditLog, PaginatedResult } from '../types/api';
import type { ApiGateway } from '../services/gateway';
import { getStoredToken } from '../services/session';
import {
  mockAdminDashboard,
  mockCustomerDashboard,
  mockEngineerDashboard,
  mockLogin,
  mockLogout,
  presentSignedInUser,
} from './auth';
import {
  createBranch,
  createCategory,
  createEquipment,
  createOrganization,
  deleteDocument,
  findDocumentForDownload,
  getBranch,
  getEquipment,
  getEquipmentHistory,
  getOrganization,
  listAuditLogs,
  listBranches,
  listCategories,
  listDocuments,
  listEngineers,
  listEquipment,
  listOrganizations,
  updateBranch,
  updateCategory,
  updateEquipment,
  updateOrganization,
  uploadDocument,
} from './catalog';
import { seedDemoStore } from './fixtures';
import {
  demoCertificateDownload,
  demoDocumentDownload,
  getCertificate,
  listCertificates,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './records';
import {
  createReport,
  finalApproval,
  getReport,
  listReports,
  pendingReview,
  reviewReport,
  startReview,
  submitReport,
  updateDraft,
} from './reports';
import {
  acknowledgeRequest,
  assignEngineer,
  cancelRequest,
  createRequest,
  getEngineerTask,
  getRequest,
  listEngineerTasks,
  listRequests,
  scheduleRequest,
  startTask,
} from './requests';
import type { MockStore, UserRow } from './store';

export function createMockGateway(store: MockStore): ApiGateway {
  // Tokens revoked through logout must never be revived by the reload helper below,
  // even if something still holds the old token string.
  const revokedTokens = new Set<string>();
  const actor = (): UserRow => {
    const token = getStoredToken();
    // The demo store is in-memory, so a browser refresh recreates it. Re-register
    // the token that is still in this tab's sessionStorage so the demo session
    // survives a reload. Tokens revoked by logout stay revoked.
    const reloadMatch = token ? /^demo-token-(\d+)-/.exec(token) : null;
    if (
      token &&
      reloadMatch &&
      store.findUser(Number(reloadMatch[1])) &&
      !revokedTokens.has(token) &&
      !store.activeTokens.has(token)
    ) {
      store.activeTokens.add(token);
    }
    return store.resolveActor(token);
  };

  return {
    auth: {
      async login(payload) {
        return mockLogin(store, payload);
      },
      async me() {
        return presentSignedInUser(store, actor());
      },
      async logout() {
        const token = getStoredToken();
        if (token) revokedTokens.add(token);
        mockLogout(store, token);
      },
    },

    dashboard: {
      async admin() {
        return mockAdminDashboard(store, actor());
      },
      async customer() {
        return mockCustomerDashboard(store, actor());
      },
      async engineer() {
        return mockEngineerDashboard(store, actor());
      },
    },

    engineers: {
      async list(filters) {
        return listEngineers(store, actor(), filters);
      },
    },

    organizations: {
      async list(filters) {
        return listOrganizations(store, actor(), filters);
      },
      async get(id) {
        return getOrganization(store, actor(), id);
      },
      async create(payload) {
        return createOrganization(store, actor(), payload);
      },
      async update(id, payload) {
        return updateOrganization(store, actor(), id, payload);
      },
    },

    branches: {
      async list(filters) {
        return listBranches(store, actor(), filters);
      },
      async get(id) {
        return getBranch(store, actor(), id);
      },
      async create(payload) {
        return createBranch(store, actor(), payload);
      },
      async update(id, payload) {
        return updateBranch(store, actor(), id, payload);
      },
    },

    categories: {
      async list(filters) {
        return listCategories(store, actor(), filters);
      },
      async create(payload) {
        return createCategory(store, actor(), payload);
      },
      async update(id, payload) {
        return updateCategory(store, actor(), id, payload);
      },
    },

    equipment: {
      async list(filters) {
        return listEquipment(store, actor(), filters);
      },
      async get(id) {
        return getEquipment(store, actor(), id);
      },
      async create(payload) {
        return createEquipment(store, actor(), payload);
      },
      async update(id, payload) {
        return updateEquipment(store, actor(), id, payload);
      },
      async history(id) {
        return getEquipmentHistory(store, actor(), id);
      },
      async documents(id) {
        return listDocuments(store, actor(), id);
      },
      async uploadDocument(equipmentId, payload) {
        return uploadDocument(store, actor(), equipmentId, {
          title: payload.title,
          document_type: payload.document_type,
          file: payload.file,
        });
      },
      async deleteDocument(documentId) {
        deleteDocument(store, actor(), documentId);
      },
      async downloadDocument(document) {
        const row = findDocumentForDownload(store, actor(), document.id);
        return demoDocumentDownload(row);
      },
    },

    requests: {
      async list(filters) {
        return listRequests(store, actor(), filters);
      },
      async get(id) {
        return getRequest(store, actor(), id);
      },
      async create(payload) {
        return createRequest(store, actor(), payload);
      },
      async acknowledge(id) {
        return acknowledgeRequest(store, actor(), id);
      },
      async schedule(id, payload) {
        return scheduleRequest(store, actor(), id, payload);
      },
      async assignEngineer(id, payload) {
        return assignEngineer(store, actor(), id, payload);
      },
      async cancel(id, reason) {
        return cancelRequest(store, actor(), id, reason);
      },
    },

    engineer: {
      async tasks(filters) {
        return listEngineerTasks(store, actor(), filters);
      },
      async task(id) {
        return getEngineerTask(store, actor(), id);
      },
      async startTask(id) {
        return startTask(store, actor(), id);
      },
    },

    reports: {
      async list(filters) {
        return listReports(store, actor(), filters);
      },
      async pendingReview(filters) {
        return pendingReview(store, actor(), filters);
      },
      async get(id) {
        return getReport(store, actor(), id);
      },
      async create(requestId, payload) {
        return createReport(store, actor(), requestId, payload);
      },
      async updateDraft(id, payload) {
        return updateDraft(store, actor(), id, payload);
      },
      async submit(id, payload) {
        return submitReport(store, actor(), id, payload ?? {});
      },
      async startReview(id) {
        return startReview(store, actor(), id);
      },
      async review(id, payload) {
        return reviewReport(store, actor(), id, payload);
      },
      async finalApproval(id, payload) {
        return finalApproval(store, actor(), id, payload);
      },
    },

    certificates: {
      async list(filters) {
        return listCertificates(store, actor(), filters);
      },
      async get(id) {
        return getCertificate(store, actor(), id);
      },
      async download(certificate) {
        const presented = getCertificate(store, actor(), certificate.id);
        const row = store.findCertificate(presented.id);
        if (!row) throw new Error('Certificate record is missing from the demo store.');
        return demoCertificateDownload(store, row);
      },
    },

    notifications: {
      async list(filters) {
        return listNotifications(store, actor(), filters);
      },
      async markRead(id) {
        return markNotificationRead(store, actor(), id);
      },
      async markAllRead() {
        return markAllNotificationsRead(store, actor());
      },
    },

    auditLogs: {
      async list(filters) {
        return listAuditLogs(store, actor(), filters) as PaginatedResult<AuditLog>;
      },
    },
  };
}

let cachedGateway: ApiGateway | null = null;

/** Lazy singleton so importing the module has no side effects until demo mode is used. */
export function getMockGateway(): ApiGateway {
  if (!cachedGateway) cachedGateway = createMockGateway(seedDemoStore());
  return cachedGateway;
}
