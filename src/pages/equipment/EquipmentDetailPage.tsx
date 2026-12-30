import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Award,
  CalendarClock,
  Download,
  FileText,
  History,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError, saveBlob } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { EquipmentDocument, EquipmentDocumentType } from '../../types/api';
import { EQUIPMENT_DOCUMENT_TYPES } from '../../types/api';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  titleCase,
} from '../../utils/format';
import {
  baseForRole,
  canCreateRequest,
  canManageCatalog,
  certificateLink,
  reportLink,
  requestLink,
} from '../../utils/links';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Modal,
  PageHeader,
  SelectInput,
  Tabs,
  TextInput,
} from '../../components/ui';
import {
  CertificateStatusBadge,
  EquipmentStatusBadge,
  ReportStatusBadge,
  RequestStatusBadge,
  ResultBadge,
} from '../../components/domain';
import { DEMO_MODE } from '../../config';

function UploadDocumentModal({
  equipmentId,
  onClose,
  onUploaded,
}: {
  equipmentId: number;
  onClose: () => void;
  onUploaded: (document: EquipmentDocument) => void;
}) {
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState<EquipmentDocumentType>('manual');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const clientErrors: Record<string, string[]> = {};
    if (!title.trim()) clientErrors.title = ['Give the document a short descriptive title.'];
    if (!file) clientErrors.file = ['Choose a file to upload.'];
    else {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'].includes(ext)) {
        clientErrors.file = ['Only PDF, JPG, PNG, DOC and DOCX files are accepted.'];
      } else if (file.size > 5 * 1024 * 1024) {
        clientErrors.file = ['The file may not be larger than 5 MB.'];
      }
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }
    try {
      const uploaded = await pending.run('upload', () =>
        api.equipment.uploadDocument(equipmentId, {
          title: title.trim(),
          document_type: documentType,
          file: file as File,
        }),
      );
      onUploaded(uploaded);
    } catch (error) {
      if (isApiError(error)) {
        setErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'The document could not be uploaded.'));
      }
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title="Upload equipment document"
      subtitle="Attach a manual, certificate, calibration report or other supporting file (max 5 MB)."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="document-form" loading={pending.isPending} icon={<Upload size={15} aria-hidden="true" />}>
            Upload document
          </Button>
        </>
      }
    >
      <form id="document-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field label="Document title" htmlFor="doc-title" required error={errors.title}>
          <TextInput
            id="doc-title"
            value={title}
            invalid={Boolean(errors.title)}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Manufacturer service manual"
          />
        </Field>
        <Field label="Document type" htmlFor="doc-type" error={errors.document_type}>
          <SelectInput
            id="doc-type"
            value={documentType}
            invalid={Boolean(errors.document_type)}
            onChange={(event) => setDocumentType(event.target.value as EquipmentDocumentType)}
          >
            {EQUIPMENT_DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {titleCase(type)}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field
          label="File"
          htmlFor="doc-file"
          required
          error={errors.file}
          hint="PDF, JPG, PNG, DOC or DOCX · up to 5 MB."
        >
          <input
            id="doc-file"
            type="file"
            className={`input file-input ${errors.file ? 'input--invalid' : ''}`}
            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </Field>
        {file ? (
          <p className="muted">
            Selected: {file.name} ({formatBytes(file.size)})
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

export function EquipmentDetailPage({ portal }: { portal: 'staff' | 'customer' }) {
  const { id } = useParams();
  const equipmentId = Number(id);
  const { user } = useAuth();
  const role = user!.role;
  const base = baseForRole(role);
  const toast = useToast();
  const canManage = portal === 'staff' && canManageCatalog(role);
  const { hash } = useLocation();
  const [tab, setTab] = useState<'overview' | 'history' | 'documents'>(hash === '#history' ? 'history' : 'overview');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EquipmentDocument | null>(null);
  const deleting = usePending();
  const downloading = usePending();

  const query = useQuery(
    Number.isFinite(equipmentId) ? `equipment-detail:${role}:${user!.id}:${equipmentId}` : null,
    () => api.equipment.history(equipmentId),
  );
  const documentsQuery = useQuery(
    Number.isFinite(equipmentId) ? `equipment-docs:${role}:${user!.id}:${equipmentId}` : null,
    () => api.equipment.documents(equipmentId),
  );

  const history = query.data;
  const equipment = history?.equipment;
  const documents = documentsQuery.data ?? equipment?.documents ?? [];

  if (query.loading && !history) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading equipment…" />
        </Card>
      </div>
    );
  }
  if (query.error && !history) {
    return (
      <div className="page">
        <PageHeader
          title="Equipment"
          back={{ to: `${base}/equipment`, label: 'Back to equipment' }}
        />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load this equipment" />
        </Card>
      </div>
    );
  }
  if (!history || !equipment) return null;

  const handleDownload = async (document: EquipmentDocument) => {
    try {
      const result = await downloading.run(`download-${document.id}`, () => api.equipment.downloadDocument(document));
      saveBlob(result.blob, result.filename);
      toast.success(`Download prepared: ${result.filename}`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'The document could not be downloaded.'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleting.run('delete', () => api.equipment.deleteDocument(deleteTarget.id));
      toast.success(`Document “${deleteTarget.title}” deleted.`);
      setDeleteTarget(null);
      documentsQuery.reload();
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'The document could not be deleted.'));
    }
  };

  const handleUploaded = (document: EquipmentDocument) => {
    setUploadOpen(false);
    toast.success(`Document “${document.title}” uploaded.`);
    documentsQuery.reload();
    query.reload();
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: `${base}/equipment`, label: portal === 'staff' ? 'Back to equipment' : 'Back to my equipment' }}
        eyebrow={equipment.organization?.name ?? 'Medical device'}
        title={equipment.name}
        subtitle={
          <span className="inline-badges">
            <EquipmentStatusBadge status={equipment.equipment_operational_status} />
            {equipment.category ? <Badge tone="blue">{equipment.category.name}</Badge> : null}
            {equipment.is_calibration_overdue ? <Badge tone="red">Calibration overdue</Badge> : null}
            <span className="muted">Serial {equipment.serial_number}</span>
          </span>
        }
        actions={
          <>
            {canCreateRequest(role) ? (
              <LinkButton
                to={`${base}/requests/new?equipment_id=${equipment.id}&branch_id=${equipment.branch_id}${portal === 'staff' ? `&organization_id=${equipment.organization_id}` : ''}`}
                variant="secondary"
                icon={<Plus size={15} aria-hidden="true" />}
              >
                Request calibration
              </LinkButton>
            ) : null}
            {canManage ? (
              <LinkButton to={`/admin/equipment/${equipment.id}/edit`} icon={<Pencil size={15} aria-hidden="true" />}>
                Edit equipment
              </LinkButton>
            ) : null}
          </>
        }
      />

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh equipment" /> : null}

      <Tabs
        label="Equipment sections"
        value={tab}
        onChange={(value) => setTab(value as typeof tab)}
        items={[
          { key: 'overview', label: 'Overview' },
          { key: 'history', label: 'Calibration history', count: history.requests.length },
          { key: 'documents', label: 'Documents', count: documents.length },
        ]}
      />

      {tab === 'overview' ? (
        <div className="detail-layout">
          <div className="detail-layout__main">
            <Card>
              <CardHeader title="Device details" subtitle="Identity and location of this medical device." />
              <DetailList
                columns={2}
                items={[
                  { label: 'Equipment name', value: equipment.name },
                  { label: 'Category', value: equipment.category?.name ?? '—' },
                  { label: 'Manufacturer', value: equipment.manufacturer ?? '—' },
                  { label: 'Model', value: equipment.model ?? '—' },
                  { label: 'Serial number', value: equipment.serial_number },
                  { label: 'Asset tag', value: equipment.asset_tag ?? '—' },
                  {
                    label: 'Customer organization',
                    value: canManage ? (
                      <Link to={`/admin/customers/${equipment.organization_id}`} className="link-action">
                        {equipment.organization?.name ?? `Organization #${equipment.organization_id}`}
                      </Link>
                    ) : (
                      equipment.organization?.name ?? '—'
                    ),
                  },
                  { label: 'Branch', value: equipment.branch?.name ?? '—' },
                  {
                    label: 'Branch address',
                    value: [equipment.branch?.city].filter(Boolean).join(', ') || '—',
                  },
                  { label: 'Operational status', value: <EquipmentStatusBadge status={equipment.equipment_operational_status} /> },
                  { label: 'Notes', value: equipment.notes || <span className="muted">No notes recorded.</span>, full: true },
                ]}
              />
            </Card>

            <Card>
              <CardHeader title="Recent calibration records" subtitle="The latest requests, reports and certificates for this device." />
              {history.requests.length === 0 && history.reports.length === 0 && history.certificates.length === 0 ? (
                <EmptyState
                  title="No calibration activity yet"
                  description="Once a calibration request includes this device, its history will appear here."
                />
              ) : (
                <div className="stack">
                  {history.requests.slice(0, 5).map((request) => (
                    <div key={request.id} className="record-row">
                      <div>
                        <Link to={requestLink(role, request.id)} className="link-strong">
                          {request.request_number}
                        </Link>
                        <div className="cell-sub">Created {formatDate(request.created_at)}</div>
                      </div>
                      <RequestStatusBadge status={request.status} />
                    </div>
                  ))}
                  {history.certificates.slice(0, 3).map((certificate) => (
                    <div key={`cert-${certificate.id}`} className="record-row">
                      <div>
                        <Link to={certificateLink(role, certificate.id)} className="link-strong">
                          {certificate.certificate_number}
                        </Link>
                        <div className="cell-sub">Issued {formatDate(certificate.issued_at)}</div>
                      </div>
                      <CertificateStatusBadge status={certificate.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <aside className="detail-layout__side">
            <Card>
              <CardHeader title="Calibration schedule" />
              <div className="schedule-highlight">
                <div>
                  <div className="mini-label">Last calibrated</div>
                  <div className="schedule-highlight__value">
                    {equipment.last_calibration_date ? formatDate(equipment.last_calibration_date) : 'Never'}
                  </div>
                </div>
                <div className={equipment.is_calibration_overdue ? 'is-overdue' : ''}>
                  <div className="mini-label">Next calibration due</div>
                  <div className="schedule-highlight__value">
                    {equipment.next_calibration_due_date ? formatDate(equipment.next_calibration_due_date) : 'Not set'}
                  </div>
                  {equipment.days_until_due !== null ? (
                    <div className="cell-sub">
                      {equipment.is_calibration_overdue
                        ? `${Math.abs(equipment.days_until_due)} days overdue`
                        : `in ${equipment.days_until_due} days`}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="stack-tight">
                <div className="icon-text">
                  <CalendarClock size={15} aria-hidden="true" />
                  <span>Calibration interval: every {equipment.calibration_interval_months} month{equipment.calibration_interval_months === 1 ? '' : 's'}</span>
                </div>
                <span className="muted">
                  Last calibration and next due dates are updated automatically when a certificate is issued. Operational
                  status is never changed automatically.
                </span>
              </div>
            </Card>

            {history.certificates.length > 0 ? (
              <Card>
                <CardHeader title="Certificates" action={<Link to={`${base}/certificates`} className="link-action">All certificates</Link>} />
                <div className="stack">
                  {history.certificates.map((certificate) => (
                    <Link key={certificate.id} to={certificateLink(role, certificate.id)} className="mini-record">
                      <Award size={17} aria-hidden="true" />
                      <span>
                        <strong>{certificate.certificate_number}</strong>
                        <small>
                          {formatDate(certificate.issued_at)} · {certificate.status}
                        </small>
                      </span>
                    </Link>
                  ))}
                </div>
              </Card>
            ) : null}
          </aside>
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="stack">
          <Card>
            <CardHeader title="Calibration requests" subtitle="Requests that included this device, newest first." />
            {history.requests.length === 0 ? (
              <EmptyState title="No requests" description="No calibration request has included this device yet." icon={<History size={22} aria-hidden="true" />} />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Request</th>
                      <th>Created</th>
                      <th>Scheduled visit</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {history.requests.map((request) => (
                      <tr key={request.id}>
                        <td>
                          <Link to={requestLink(role, request.id)} className="link-strong">
                            {request.request_number}
                          </Link>
                          <div className="cell-sub">{request.items_count} device{request.items_count === 1 ? '' : 's'} on request</div>
                        </td>
                        <td>{formatDate(request.created_at)}</td>
                        <td>{request.appointment?.scheduled_date ? formatDate(request.appointment.scheduled_date) : <span className="muted">Not scheduled</span>}</td>
                        <td>
                          <RequestStatusBadge status={request.status} />
                        </td>
                        <td className="cell-actions">
                          <Link to={requestLink(role, request.id)} className="link-action">
                            View request
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Calibration reports" subtitle="Report versions recorded against this device." />
            {history.reports.length === 0 ? (
              <EmptyState title="No reports" description="No calibration reports have been created for this device yet." />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Report</th>
                      <th>Calibration date</th>
                      <th>Result</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {history.reports.map((report) => (
                      <tr key={report.id}>
                        <td>
                          <Link to={reportLink(role, report.id)} className="link-strong">
                            Report #{report.id}
                          </Link>
                          <div className="cell-sub">
                            {report.request ? report.request.request_number : `Request #${report.calibration_request_id}`}
                          </div>
                        </td>
                        <td>{formatDate(report.calibration_date)}</td>
                        <td>
                          <ResultBadge result={report.overall_result} />
                        </td>
                        <td>
                          <ReportStatusBadge status={report.status} />
                        </td>
                        <td>{formatDateTime(report.updated_at)}</td>
                        <td className="cell-actions">
                          <Link to={reportLink(role, report.id)} className="link-action">
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Certificates" subtitle="Certificates issued for this device." />
            {history.certificates.length === 0 ? (
              <EmptyState title="No certificates" description="A certificate is issued after a report receives final approval." icon={<Award size={22} aria-hidden="true" />} />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Certificate</th>
                      <th>Issued at</th>
                      <th>Issued by</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {history.certificates.map((certificate) => (
                      <tr key={certificate.id}>
                        <td>
                          <Link to={certificateLink(role, certificate.id)} className="link-strong">
                            {certificate.certificate_number}
                          </Link>
                          <div className="cell-sub">Code {certificate.verification_code}</div>
                        </td>
                        <td>{formatDate(certificate.issued_at)}</td>
                        <td>{certificate.issued_by?.name ?? '—'}</td>
                        <td>
                          <CertificateStatusBadge status={certificate.status} />
                        </td>
                        <td className="cell-actions">
                          <Link to={certificateLink(role, certificate.id)} className="link-action">
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'documents' ? (
        <Card>
          <CardHeader
            title="Equipment documents"
            subtitle={
              DEMO_MODE
                ? 'Uploaded files are stored in the demo store. Downloads are clearly marked sample files.'
                : 'Manuals, certificates and supporting documents attached to this equipment.'
            }
            action={
              canManage ? (
                <Button size="sm" icon={<Upload size={15} aria-hidden="true" />} onClick={() => setUploadOpen(true)}>
                  Upload document
                </Button>
              ) : undefined
            }
          />
          {documentsQuery.loading && !documentsQuery.data ? (
            <LoadingState label="Loading documents…" />
          ) : documentsQuery.error && !documentsQuery.data ? (
            <ErrorState error={documentsQuery.error} onRetry={documentsQuery.reload} title="Could not load documents" />
          ) : documents.length === 0 ? (
            <EmptyState
              icon={<Paperclip size={22} aria-hidden="true" />}
              title="No documents attached"
              description={
                canManage
                  ? 'Upload the manufacturer manual, previous certificates or reference documents for this device.'
                  : 'No documents have been shared for this device yet.'
              }
              action={
                canManage ? (
                  <Button size="sm" icon={<Upload size={15} aria-hidden="true" />} onClick={() => setUploadOpen(true)}>
                    Upload document
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="document-list">
              {documents.map((document) => (
                <li key={document.id} className="document-item">
                  <span className="document-item__icon" aria-hidden="true">
                    <FileText size={19} />
                  </span>
                  <div className="document-item__body">
                    <div className="cell-strong">{document.title}</div>
                    <div className="cell-sub">
                      {titleCase(document.document_type)} · {document.original_name} · {formatBytes(document.file_size)}
                    </div>
                    <div className="cell-sub">
                      Uploaded {formatDateTime(document.created_at)}
                      {document.uploaded_by ? ` by ${document.uploaded_by.name}` : ''}
                    </div>
                  </div>
                  <div className="document-item__actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Download size={14} aria-hidden="true" />}
                      loading={downloading.pending === `download-${document.id}`}
                      onClick={() => {
                        void handleDownload(document);
                      }}
                    >
                      Download
                    </Button>
                    {canManage ? (
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        aria-label={`Delete document ${document.title}`}
                        onClick={() => setDeleteTarget(document)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {uploadOpen ? (
        <UploadDocumentModal equipmentId={equipment.id} onClose={() => setUploadOpen(false)} onUploaded={handleUploaded} />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this document?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” (${deleteTarget.original_name}) will be permanently removed from this equipment record.`
            : undefined
        }
        confirmLabel="Delete document"
        tone="danger"
        loading={deleting.pending === 'delete'}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
