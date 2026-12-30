import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FileEdit,
  MessageSquare,
  PlayCircle,
  Send,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { CalibrationReport, ReportVersion, ReviewAction, ReviewStage } from '../../types/api';
import { formatDate, formatDateTime } from '../../utils/format';
import {
  baseForRole,
  certificateLink,
  equipmentLink,
  requestLink,
} from '../../utils/links';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  PageHeader,
  TextareaInput,
} from '../../components/ui';
import {
  MeasurementTable,
  ReportStatusBadge,
  ResultBadge,
} from '../../components/domain';

function newIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `submit-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const STAGE_LABEL: Record<ReviewStage, string> = {
  TECHNICAL: 'Technical review',
  FINAL: 'Final approval',
};

function StageContent({ version }: { version: ReportVersion }) {
  return (
    <div className="stack">
      <div className="grid-3">
        <div>
          <div className="mini-label">Calibration date</div>
          <div className="cell-strong">{formatDate(version.calibration_date)}</div>
        </div>
        <div>
          <div className="mini-label">Next due date</div>
          <div className="cell-strong">{formatDate(version.next_due_date)}</div>
        </div>
        <div>
          <div className="mini-label">Overall result</div>
          <ResultBadge result={version.overall_result} />
        </div>
      </div>

      <div>
        <div className="section-label">Summary</div>
        <p className="prose">{version.summary || <span className="muted">No summary recorded.</span>}</p>
      </div>

      {version.environmental_conditions &&
      (version.environmental_conditions.temperature_c != null || version.environmental_conditions.humidity_percent != null) ? (
        <div>
          <div className="section-label">Environmental conditions</div>
          <div className="chip-row">
            {version.environmental_conditions.temperature_c != null ? (
              <span className="pill">Temperature: {version.environmental_conditions.temperature_c} °C</span>
            ) : null}
            {version.environmental_conditions.humidity_percent != null ? (
              <span className="pill">Humidity: {version.environmental_conditions.humidity_percent} %RH</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {version.standards_used && version.standards_used.length > 0 ? (
        <div>
          <div className="section-label">Reference standards used</div>
          <div className="table-wrap">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th>Standard</th>
                  <th>Certificate</th>
                  <th>Valid until</th>
                </tr>
              </thead>
              <tbody>
                {version.standards_used.map((standard, index) => (
                  <tr key={`${standard.name}-${index}`}>
                    <td className="cell-strong">{standard.name}</td>
                    <td>{standard.certificate_number || <span className="muted">—</span>}</td>
                    <td>{standard.valid_until ? formatDate(standard.valid_until) : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div>
        <div className="section-label">Measurements</div>
        <MeasurementTable measurements={version.measurements} />
      </div>
    </div>
  );
}

function DecisionPanel({
  mode,
  reportId,
  onDone,
}: {
  mode: 'technical' | 'final';
  reportId: number;
  onDone: (message: string) => void;
}) {
  const [decision, setDecision] = useState<ReviewAction>('approve');
  const [comments, setComments] = useState('');
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setCommentsError(null);
    if (decision === 'return' && !comments.trim()) {
      setCommentsError('Comments are required when returning a report for correction.');
      return;
    }
    const payload = { decision, comments: comments.trim() || null };
    try {
      if (mode === 'technical') {
        await pending.run('review', () => api.reports.review(reportId, payload));
        onDone(decision === 'approve' ? 'Technical review approved. The report now awaits final approval.' : 'Report returned to the engineer for correction.');
      } else {
        await pending.run('review', () => api.reports.finalApproval(reportId, payload));
        onDone(decision === 'approve' ? 'Final approval recorded. The certificate has been issued.' : 'Report returned for correction at final approval.');
      }
    } catch (error) {
      if (isApiError(error)) {
        const commentField = error.fieldErrors.comments?.join(' ');
        if (commentField) setCommentsError(commentField);
      }
      setFormError(getErrorMessage(error, 'The decision could not be recorded.'));
    }
  };

  const returnMode = decision === 'return';

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <div className="decision-toggle" role="group" aria-label="Review decision">
        <button
          type="button"
          className={`decision-option decision-option--approve ${decision === 'approve' ? 'is-active' : ''}`}
          aria-pressed={decision === 'approve'}
          onClick={() => setDecision('approve')}
        >
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>
            <strong>{mode === 'technical' ? 'Approve technically' : 'Approve & issue certificate'}</strong>
            <small>
              {mode === 'technical'
                ? 'Passes to the final approval queue.'
                : 'Issues the certificate and updates equipment calibration dates.'}
            </small>
          </span>
        </button>
        <button
          type="button"
          className={`decision-option decision-option--return ${decision === 'return' ? 'is-active' : ''}`}
          aria-pressed={decision === 'return'}
          onClick={() => setDecision('return')}
        >
          <AlertTriangle size={17} aria-hidden="true" />
          <span>
            <strong>Return for correction</strong>
            <small>Comments are required so the engineer knows what to fix.</small>
          </span>
        </button>
      </div>

      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <Field
        label="Review comments"
        htmlFor="review-comments"
        required={returnMode}
        error={commentsError}
        hint={returnMode ? 'Explain exactly what must be corrected before resubmission.' : 'Optional when approving.'}
      >
        <TextareaInput
          id="review-comments"
          rows={4}
          value={comments}
          invalid={Boolean(commentsError)}
          onChange={(event) => setComments(event.target.value)}
          placeholder={returnMode ? 'e.g. The 14,000 rpm measurement is below tolerance. Repeat the test and attach the corrected reading.' : 'Optional notes for the audit trail.'}
        />
      </Field>

      <Button
        type="submit"
        variant={returnMode ? 'danger' : mode === 'final' ? 'success' : 'primary'}
        size="lg"
        block
        loading={pending.isPending}
        icon={returnMode ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
      >
        {pending.isPending
          ? 'Recording decision…'
          : returnMode
            ? 'Return for correction'
            : mode === 'technical'
              ? 'Approve technical review'
              : 'Give final approval & issue certificate'}
      </Button>
    </form>
  );
}

function SubmitDraftButton({ report, onDone }: { report: CalibrationReport; onDone: (message: string) => void }) {
  const pending = usePending();
  const toast = useToast();
  const keyRef = useRef<string>(newIdempotencyKey());

  const submit = async () => {
    try {
      const result = await pending.run('submit', () =>
        api.reports.submit(report.id, {
          idempotency_key: keyRef.current,
          expected_updated_at: report.updated_at,
        }),
      );
      onDone(result.replayed ? 'This submission was already recorded (idempotent replay).' : 'Report submitted for technical review.');
    } catch (error) {
      // The API rejected the submission; keep the same idempotency key for a safe retry.
      toast.error(getErrorMessage(error, 'The report could not be submitted.'));
    }
  };

  return (
    <Button
      block
      size="lg"
      icon={<Send size={16} aria-hidden="true" />}
      loading={pending.isPending}
      onClick={() => {
        void submit();
      }}
    >
      Submit draft for technical review
    </Button>
  );
}

export function ReportDetailPage() {
  const { id } = useParams();
  const reportId = Number(id);
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const isCustomer = role === 'customer';
  const base = baseForRole(role);
  const startReview = usePending();

  const query = useQuery(
    Number.isFinite(reportId) ? `report:${role}:${user!.id}:${reportId}` : null,
    () => api.reports.get(reportId),
  );
  const report = query.data;

  const backLink = () => {
    if (isCustomer) {
      return report ? { to: `${base}/requests/${report.calibration_request_id}`, label: 'Back to request' } : { to: `${base}/requests`, label: 'Back to requests' };
    }
    if (role === 'technical_reviewer' || role === 'final_approver') {
      return { to: '/admin/reviews', label: 'Back to review queue' };
    }
    return { to: '/admin/reports', label: 'Back to reports' };
  };

  if (query.loading && !report) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading calibration report…" />
        </Card>
      </div>
    );
  }

  if (query.error && !report) {
    return (
      <div className="page">
        <PageHeader title="Calibration report" back={{ to: base, label: 'Back' }} />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load this report" />
        </Card>
      </div>
    );
  }

  if (!report) return null;

  const currentVersion = report.current_version;
  const returnedReview = [...report.reviews].reverse().find((review) => review.decision === 'RETURNED');
  const editable = report.permissions.can_edit;
  const canSubmitDraft = report.permissions.can_submit && currentVersion !== null && !currentVersion.is_submitted;

  const handleStartReview = async () => {
    try {
      const result = await startReview.run('start', () => api.reports.startReview(report.id));
      toast.success(result.replayed ? 'You already started this review.' : 'Technical review started. The report is now under review.');
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'The review could not be started.'));
    }
  };

  const onActionDone = (message: string) => {
    toast.success(message);
    query.reload();
  };

  const showActionPanel =
    report.permissions.can_start_review ||
    report.permissions.can_review ||
    report.permissions.can_final_approve ||
    editable ||
    canSubmitDraft;

  const olderVersions = [...report.versions].sort((a, b) => b.version_number - a.version_number).filter((v) => v.id !== report.current_version_id);

  return (
    <div className="page">
      <PageHeader
        back={backLink()}
        eyebrow={`Calibration report · R-${report.id}`}
        title={report.equipment?.name ?? `Equipment #${report.equipment_id}`}
        subtitle={
          <span className="inline-badges">
            <ReportStatusBadge status={report.status} />
            <ResultBadge result={report.overall_result} />
            {report.request ? (
              <Link to={requestLink(role, report.request.id)} className="link-action">
                Request {report.request.request_number}
              </Link>
            ) : null}
          </span>
        }
        actions={
          report.equipment ? (
            <LinkButton to={equipmentLink(role, report.equipment.id)} variant="secondary" icon={<Stethoscope size={15} aria-hidden="true" />}>
              Equipment
            </LinkButton>
          ) : undefined
        }
      />

      {report.status === 'RETURNED_FOR_CORRECTION' && returnedReview ? (
        <Alert tone="warning" title={`Returned for correction by ${returnedReview.reviewer?.name ?? 'a reviewer'}`}>
          <p>{returnedReview.comments ?? 'No comments were recorded.'}</p>
          <p className="muted">
            {STAGE_LABEL[returnedReview.stage]} · {formatDateTime(returnedReview.decided_at)}
          </p>
        </Alert>
      ) : null}

      {report.certificate ? (
        <Alert
          tone="success"
          title={`Certificate ${report.certificate.certificate_number} issued`}
          action={
            <Link to={certificateLink(role, report.certificate.id)} className="btn btn--secondary btn--sm">
              <Award size={15} aria-hidden="true" />
              <span>View certificate</span>
            </Link>
          }
        >
          Issued {formatDate(report.certificate.issued_at)} after final approval. Verification code:{' '}
          <code>{report.certificate.verification_code}</code>
        </Alert>
      ) : null}

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh this report" /> : null}

      <div className="detail-layout">
        <div className="detail-layout__main">
          <Card>
            <CardHeader
              title={currentVersion ? `Current content — version ${currentVersion.version_number}` : 'Report content'}
              subtitle={
                currentVersion
                  ? currentVersion.is_submitted
                    ? `Submitted ${formatDateTime(currentVersion.submitted_at)}`
                    : `Draft saved ${formatDateTime(currentVersion.updated_at)}`
                  : 'No content has been recorded yet.'
              }
              action={
                report.current_version_id ? (
                  <Badge tone={currentVersion?.is_submitted ? 'blue' : 'neutral'}>
                    {currentVersion?.is_submitted ? 'Submitted version' : 'Draft version'}
                  </Badge>
                ) : undefined
              }
            />
            {currentVersion ? (
              <StageContent version={currentVersion} />
            ) : (
              <EmptyState
                title="No draft content yet"
                description={
                  report.permissions.can_edit
                    ? 'Open the report editor to record calibration measurements and submit the report.'
                    : 'The assigned engineer has not recorded report content yet.'
                }
                action={
                  report.permissions.can_edit ? (
                    <LinkButton to={`/admin/reports/${report.id}/edit`} icon={<FileEdit size={15} aria-hidden="true" />}>
                      Open report editor
                    </LinkButton>
                  ) : undefined
                }
              />
            )}
          </Card>

          {olderVersions.length > 0 ? (
            <Card>
              <CardHeader
                title="Version history"
                subtitle="Every submission is kept as an immutable version. Earlier versions are read-only."
              />
              <div className="version-list">
                {olderVersions.map((version) => (
                  <details key={version.id} className="version">
                    <summary className="version__summary">
                      <span className="cell-strong">Version {version.version_number}</span>
                      <span className="muted">
                        {version.is_submitted ? `Submitted ${formatDateTime(version.submitted_at)}` : `Draft saved ${formatDateTime(version.updated_at)}`}
                        {version.created_by ? ` · ${version.created_by.name}` : ''}
                      </span>
                    </summary>
                    <div className="version__body">
                      <StageContent version={version} />
                    </div>
                  </details>
                ))}
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Review history" subtitle="Technical review and final approval decisions." />
            {report.reviews.length === 0 ? (
              <EmptyState
                title="No reviews recorded"
                description="Once the engineer submits the report, technical review and final approval decisions will be recorded here."
                icon={<MessageSquare size={22} aria-hidden="true" />}
              />
            ) : (
              <ol className="review-list">
                {[...report.reviews]
                  .sort((a, b) => a.id - b.id)
                  .map((review) => (
                    <li key={review.id} className="review-item">
                      <div className="review-item__head">
                        <div>
                          <span className="cell-strong">{STAGE_LABEL[review.stage]}</span>
                          <span className="muted"> · {review.reviewer?.name ?? 'Reviewer'}</span>
                        </div>
                        <Badge tone={review.decision === 'APPROVED' ? 'green' : review.decision === 'RETURNED' ? 'orange' : 'amber'}>
                          {review.decision === 'PENDING' ? 'In progress' : review.decision === 'APPROVED' ? 'Approved' : 'Returned'}
                        </Badge>
                      </div>
                      <div className="cell-sub">
                        {review.started_at ? `Started ${formatDateTime(review.started_at)}` : ''}
                        {review.decided_at ? ` · Decided ${formatDateTime(review.decided_at)}` : ''}
                      </div>
                      {review.comments ? <p className="review-item__comments">{review.comments}</p> : null}
                    </li>
                  ))}
              </ol>
            )}
          </Card>
        </div>

        <aside className="detail-layout__side">
          {showActionPanel ? (
            <Card className="action-card">
              <CardHeader title={editable ? 'Draft actions' : report.permissions.can_review || report.permissions.can_final_approve ? 'Your decision' : 'Actions'} />

              {editable ? (
                <Alert tone="info">
                  {report.status === 'RETURNED_FOR_CORRECTION'
                    ? 'This report was returned for correction. Open the editor, revise the content, save the draft and submit the new version.'
                    : 'This report is still a draft. Open the editor to update measurements before submitting it for review.'}
                </Alert>
              ) : null}

              {report.permissions.can_start_review ? (
                <div className="stack">
                  <p className="muted">
                    Claim this submitted report and begin the technical review. Other reviewers will see that it is in
                    progress.
                  </p>
                  <Button
                    block
                    icon={<PlayCircle size={16} aria-hidden="true" />}
                    loading={startReview.pending === 'start'}
                    onClick={handleStartReview}
                  >
                    Start technical review
                  </Button>
                </div>
              ) : null}

              {report.permissions.can_review ? (
                <DecisionPanel mode="technical" reportId={report.id} onDone={onActionDone} />
              ) : null}

              {report.permissions.can_final_approve ? (
                <DecisionPanel mode="final" reportId={report.id} onDone={onActionDone} />
              ) : null}

              {editable ? (
                <div className="form-actions form-actions--stack">
                  <LinkButton to={`/admin/reports/${report.id}/edit`} block size="lg" icon={<FileEdit size={16} aria-hidden="true" />}>
                    {report.status === 'RETURNED_FOR_CORRECTION' ? 'Revise returned report' : 'Open report editor'}
                  </LinkButton>
                </div>
              ) : null}

              {canSubmitDraft && !editable ? (
                <div className="stack">
                  <p className="muted">The draft is complete and ready for technical review. You can still edit it after submitting only if it is returned for correction.</p>
                  <SubmitDraftButton report={report} onDone={onActionDone} />
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Report details" />
            <DetailList
              columns={1}
              items={[
                { label: 'Status', value: <ReportStatusBadge status={report.status} /> },
                { label: 'Overall result', value: <ResultBadge result={report.overall_result} /> },
                {
                  label: 'Request',
                  value: report.request ? (
                    <Link to={requestLink(role, report.request.id)} className="link-action">
                      {report.request.request_number}
                    </Link>
                  ) : (
                    '—'
                  ),
                },
                { label: 'Customer', value: report.request?.organization?.name ?? '—' },
                { label: 'Branch', value: report.request?.branch?.name ?? '—' },
                { label: 'Engineer', value: report.engineer?.name ?? `User #${report.engineer_id}` },
                { label: 'Calibration date', value: formatDate(report.calibration_date) },
                { label: 'Next due date', value: formatDate(report.next_due_date) },
                { label: 'Submissions', value: `${report.submission_count} (latest ${formatDateTime(report.last_submitted_at ?? report.submitted_at)})` },
                { label: 'Technical approval', value: report.technically_approved_by ? `${report.technically_approved_by.name} · ${formatDate(report.technically_approved_at)}` : 'Not yet approved' },
                { label: 'Final approval', value: report.final_approved_by ? `${report.final_approved_by.name} · ${formatDate(report.final_approved_at)}` : 'Not yet approved' },
              ]}
            />
          </Card>

          {!isCustomer && report.permissions.can_edit && !report.permissions.can_submit && report.status !== 'RETURNED_FOR_CORRECTION' ? (
            <Alert tone="warning">This report is being reviewed or has been approved and can no longer be edited.</Alert>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
