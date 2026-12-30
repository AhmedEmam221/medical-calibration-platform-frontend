import type {
  AppNotification,
  Certificate,
  CertificateFilters,
  EquipmentDocument,
  NotificationFilters,
  PaginatedResult,
} from '../types/api';
import {
  forbidden,
  notFound,
  nowIso,
  validationError,
  type CertificateRow,
  type MockStore,
  type NotificationRow,
  type UserRow,
} from './store';
import { paginate, presentCertificate } from './presenters';

function isStaffNonEngineer(actor: UserRow): boolean {
  return actor.role === 'admin' || actor.role === 'customer_service' || actor.role === 'technical_reviewer' || actor.role === 'final_approver';
}

function canViewCertificate(store: MockStore, actor: UserRow, row: CertificateRow): boolean {
  if (isStaffNonEngineer(actor)) return true;
  if (actor.role === 'customer') return actor.organization_ids.includes(row.organization_id);
  if (actor.role === 'field_engineer') {
    const request = store.findRequest(row.calibration_request_id);
    return request?.active_assignment?.engineer_id === actor.id;
  }
  return false;
}

export function listCertificates(store: MockStore, actor: UserRow, filters: CertificateFilters = {}): PaginatedResult<Certificate> {
  let rows = [...store.certificates];
  if (actor.role === 'customer') {
    rows = rows.filter((row) => actor.organization_ids.includes(row.organization_id));
  } else if (actor.role === 'field_engineer') {
    rows = rows.filter((row) => store.findRequest(row.calibration_request_id)?.active_assignment?.engineer_id === actor.id);
  }
  if (filters.status) {
    if (filters.status !== 'ISSUED' && filters.status !== 'REVOKED') {
      validationError({ status: ['The selected status is invalid.'] });
    }
    rows = rows.filter((row) => row.status === filters.status);
  }
  if (filters.organization_id) rows = rows.filter((row) => row.organization_id === Number(filters.organization_id));
  if (filters.equipment_id) rows = rows.filter((row) => row.equipment_id === Number(filters.equipment_id));
  if (filters.calibration_request_id) {
    rows = rows.filter((row) => row.calibration_request_id === Number(filters.calibration_request_id));
  }
  if (filters.issued_from) {
    rows = rows.filter((row) => (row.issued_at ?? '').slice(0, 10) >= (filters.issued_from as string));
  }
  if (filters.issued_to) {
    rows = rows.filter((row) => (row.issued_at ?? '').slice(0, 10) <= (filters.issued_to as string));
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((row) =>
      [row.certificate_number, row.verification_code].some((value) => value.toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => b.id - a.id);
  return paginate(rows.map((row) => presentCertificate(store, row)), filters.page, filters.per_page);
}

export function getCertificate(store: MockStore, actor: UserRow, id: number): Certificate {
  const row = store.findCertificate(id);
  if (!row) notFound('No query results for model [CertificateRecord].');
  if (!canViewCertificate(store, actor, row)) forbidden('This action is unauthorized.');
  return presentCertificate(store, row);
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                               */
/* -------------------------------------------------------------------------- */

function presentNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data,
    read_at: row.read_at,
    is_read: row.read_at !== null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listNotifications(
  store: MockStore,
  actor: UserRow,
  filters: NotificationFilters = {},
): PaginatedResult<AppNotification, { unread_count: number }> {
  const mine = store.notifications.filter((row) => row.user_id === actor.id);
  const unreadCount = mine.filter((row) => row.read_at === null).length;
  const filtered = filters.unread ? mine.filter((row) => row.read_at === null) : mine;
  const sorted = [...filtered].sort((a, b) => b.id - a.id);
  return paginate(
    sorted.map(presentNotification),
    filters.page,
    filters.per_page ?? 20,
    { unread_count: unreadCount },
  );
}

export function markNotificationRead(store: MockStore, actor: UserRow, id: number): AppNotification {
  const row = store.notifications.find((notification) => notification.id === id);
  if (!row) notFound('No query results for model [Notification].');
  if (row.user_id !== actor.id) forbidden('This action is unauthorized.');
  if (row.read_at === null) {
    const timestamp = nowIso();
    row.read_at = timestamp;
    row.updated_at = timestamp;
  }
  return presentNotification(row);
}

export function markAllNotificationsRead(store: MockStore, actor: UserRow): { updated: number } {
  const timestamp = nowIso();
  let updated = 0;
  for (const row of store.notifications) {
    if (row.user_id === actor.id && row.read_at === null) {
      row.read_at = timestamp;
      row.updated_at = timestamp;
      updated += 1;
    }
  }
  return { updated };
}

/* -------------------------------------------------------------------------- */
/* Clearly-labelled demo downloads                                             */
/* -------------------------------------------------------------------------- */

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function htmlShell(title: string, body: string): Blob {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body{font-family:Segoe UI,Arial,sans-serif;color:#132033;margin:0;padding:32px;background:#eef2f7}
  .demo-bar{background:#7c2d12;color:#fff;text-align:center;padding:10px;font-weight:700;letter-spacing:.08em;border-radius:8px;margin-bottom:20px}
  .sheet{max-width:860px;margin:0 auto;background:#fff;border:1px solid #d7dee9;border-radius:12px;padding:36px;position:relative;overflow:hidden}
  .watermark{position:absolute;top:42%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font-size:92px;font-weight:900;color:rgba(124,45,18,.08);white-space:nowrap;pointer-events:none}
  h1{font-size:22px;margin:0 0 4px;color:#0f2a4a} h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#5a6b82;margin:26px 0 8px}
  .muted{color:#5a6b82;font-size:13px} table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
  th,td{border-bottom:1px solid #e3e9f1;padding:8px 6px;text-align:left} th{background:#f4f7fb;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#5a6b82}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;font-size:14px} .grid div span{color:#5a6b82;display:inline-block;min-width:130px}
  .pill{display:inline-block;padding:3px 10px;border-radius:999px;background:#e7f6ef;color:#12634a;font-weight:700;font-size:12px}
  .foot{margin-top:28px;font-size:12px;color:#5a6b82;border-top:1px solid #e3e9f1;padding-top:12px}
</style></head><body>
<div class="demo-bar">DEMO MODE — THIS IS A SAMPLE DOCUMENT GENERATED IN THE BROWSER, NOT A REAL RECORD</div>
${body}
</body></html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

export function demoCertificateDownload(store: MockStore, row: CertificateRow): { blob: Blob; filename: string } {
  const cert = presentCertificate(store, row);
  const report = store.findReport(row.calibration_report_id);
  const version = report?.versions.find((v) => v.id === report.current_version_id);
  const request = store.findRequest(row.calibration_request_id);

  const measurementRows = (version?.measurements ?? [])
    .map(
      (m, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(m.parameter_name)}${m.unit ? ` (${escapeHtml(m.unit)})` : ''}</td>
        <td>${m.reference_value ?? '—'}</td><td>${m.measured_value}</td><td>${m.deviation ?? '—'}</td>
        <td>${m.passed === null ? 'N/A' : m.passed ? 'PASS' : 'FAIL'}</td></tr>`,
    )
    .join('');

  const body = `<div class="sheet"><div class="watermark">DEMO</div>
    <h1>Calibration Certificate — Demo Sample</h1>
    <div class="muted">Certificate ${escapeHtml(cert.certificate_number)} · Verification code ${escapeHtml(cert.verification_code)} · <span class="pill">${escapeHtml(cert.status)}</span></div>
    <h2>Equipment &amp; Customer</h2>
    <div class="grid">
      <div><span>Equipment</span>${escapeHtml(cert.equipment?.name)}</div>
      <div><span>Customer</span>${escapeHtml(cert.organization?.name)}</div>
      <div><span>Manufacturer / Model</span>${escapeHtml(cert.equipment?.manufacturer)} / ${escapeHtml(cert.equipment?.model)}</div>
      <div><span>Branch</span>${escapeHtml(request?.branch_id ? store.findBranch(request.branch_id)?.name : '—')}</div>
      <div><span>Serial number</span>${escapeHtml(cert.equipment?.serial_number)}</div>
      <div><span>Request</span>${escapeHtml(cert.request?.request_number)}</div>
      <div><span>Calibration date</span>${escapeHtml(version?.calibration_date)}</div>
      <div><span>Next due date</span>${escapeHtml(version?.next_due_date)}</div>
      <div><span>Overall result</span>${escapeHtml(version?.overall_result)}</div>
      <div><span>Issued at</span>${escapeHtml(cert.issued_at)}</div>
      <div><span>Technical approval</span>${escapeHtml(report?.technically_approved_by_id ? store.findUser(report.technically_approved_by_id)?.name : '—')}</div>
      <div><span>Final approval</span>${escapeHtml(report?.final_approved_by_id ? store.findUser(report.final_approved_by_id)?.name : '—')}</div>
    </div>
    <h2>Calibration results</h2>
    <table><thead><tr><th>#</th><th>Parameter</th><th>Reference</th><th>Measured</th><th>Deviation</th><th>Result</th></tr></thead>
    <tbody>${measurementRows || '<tr><td colspan="6">No measurements recorded.</td></tr>'}</tbody></table>
    <h2>Summary</h2><p>${escapeHtml(version?.summary)}</p>
    <div class="foot">Demo-mode sample file. It is not an official certificate, has no legal effect and cannot be verified by the live service.
    Verification code shown for demonstration only: ${escapeHtml(cert.verification_code)}.</div>
  </div>`;
  return { blob: htmlShell(`${cert.certificate_number} (DEMO)`, body), filename: `${cert.certificate_number}-DEMO.html` };
}

export function demoDocumentDownload(row: EquipmentDocument): { blob: Blob; filename: string } {
  const body = `<div class="sheet"><div class="watermark">DEMO</div>
    <h1>${escapeHtml(row.title)} — Demo Placeholder</h1>
    <div class="muted">Document type: ${escapeHtml(row.document_type)} · Original file name: ${escapeHtml(row.original_name)} · Size: ${row.file_size} bytes</div>
    <h2>Why am I seeing this?</h2>
    <p>The frontend is running in demo mode with an in-browser data store, so the original uploaded file is not available.
    This clearly-labelled placeholder stands in for the document that the live Laravel API would stream from private storage.</p>
    <div class="foot">Demo-mode placeholder — not the original document.</div></div>`;
  const baseName = row.original_name.replace(/\.[^.]+$/, '');
  return { blob: htmlShell(`${row.title} (DEMO)`, body), filename: `${baseName}-DEMO.html` };
}
