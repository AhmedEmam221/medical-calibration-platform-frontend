import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, FileSearch } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { PendingReviewFilters } from '../../types/api';
import { formatDate, formatDateTime } from '../../utils/format';
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  Tabs,
} from '../../components/ui';
import { ReportStatusBadge, ResultBadge } from '../../components/domain';

function stageOf(status: string): 'Technical review' | 'Final approval' | '—' {
  if (status === 'SUBMITTED' || status === 'UNDER_TECHNICAL_REVIEW') return 'Technical review';
  if (status === 'TECHNICALLY_APPROVED') return 'Final approval';
  return '—';
}

export function ReviewQueuePage() {
  const { user } = useAuth();
  const role = user!.role;
  const isAdmin = role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const stageParam = searchParams.get('stage');
  const stage = isAdmin && (stageParam === 'technical' || stageParam === 'final') ? stageParam : undefined;

  const filters = useMemo<PendingReviewFilters>(
    () => ({ stage, page, per_page: 10 }),
    [stage, page],
  );

  const query = useQuery(
    `review-queue:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.reports.pendingReview(filters),
  );

  const setStage = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === 'all') next.delete('stage');
    else next.set('stage', value);
    next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const data = query.data;
  const availableStages = data?.meta.stages ?? [];
  const emptyTitle =
    stage === 'final'
      ? 'No reports awaiting final approval'
      : stage === 'technical'
        ? 'No reports awaiting technical review'
        : 'The review queue is clear';
  const emptyDescription =
    role === 'technical_reviewer'
      ? 'Submitted reports appear here for technical review. Reports you authored are excluded.'
      : role === 'final_approver'
        ? 'Technically approved reports appear here for final approval and certificate issue. Reports you technically approved yourself are excluded.'
        : 'Submitted reports appear here for technical review, and technically approved reports for final approval.';

  return (
    <div className="page">
      <PageHeader
        title="Review queue"
        subtitle={
          role === 'technical_reviewer'
            ? 'Submitted calibration reports waiting for technical review.'
            : role === 'final_approver'
              ? 'Technically approved reports waiting for final approval and certificate issue.'
              : 'Reports waiting for technical review or final approval across both stages.'
        }
      />

      <Alert tone="info" title="Separation of duties is enforced by the API">
        You cannot review a report you authored, and final approval must be recorded by someone other than the engineer
        and the technical approver. Items that violate these rules are excluded from your queue.
      </Alert>

      {isAdmin ? (
        <Tabs
          label="Review stage"
          value={stage ?? 'all'}
          onChange={setStage}
          items={[
            { key: 'all', label: 'All stages' },
            { key: 'technical', label: 'Technical review' },
            { key: 'final', label: 'Final approval' },
          ]}
        />
      ) : null}

      <Card className="table-card">
        {availableStages.length > 0 ? (
          <div className="queue-summary">
            <span className="pill pill--teal">
              <FileSearch size={14} aria-hidden="true" />
              Queue: {availableStages.map((item) => (item === 'technical' ? 'Technical review' : 'Final approval')).join(' & ')}
            </span>
          </div>
        ) : null}

        {query.loading && !data ? (
          <LoadingState label="Loading the review queue…" />
        ) : query.error && !data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load the review queue" />
        ) : data && data.data.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={22} aria-hidden="true" />}
            title={emptyTitle}
            description={emptyDescription}
          />
        ) : data ? (
          <>
            <div className="table-wrap" aria-busy={query.loading}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Report</th>
                    <th>Equipment</th>
                    <th>Customer</th>
                    <th>Engineer</th>
                    <th>Waiting for</th>
                    <th>Status</th>
                    <th>Result</th>
                    <th>Last updated</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((report) => (
                    <tr key={report.id}>
                      <td>
                        <Link to={`/admin/reports/${report.id}`} className="link-strong">
                          Report #{report.id}
                        </Link>
                        <div className="cell-sub">
                          {report.request ? report.request.request_number : `Request #${report.calibration_request_id}`}
                        </div>
                      </td>
                      <td>
                        <div className="cell-strong">{report.equipment?.name ?? `Equipment #${report.equipment_id}`}</div>
                        <div className="cell-sub">{report.equipment?.serial_number ?? ''}</div>
                      </td>
                      <td>
                        <div>{report.request?.organization?.name ?? '—'}</div>
                        <div className="cell-sub">{report.request?.branch?.name ?? ''}</div>
                      </td>
                      <td>{report.engineer?.name ?? `User #${report.engineer_id}`}</td>
                      <td>
                        <span className="cell-strong">{stageOf(report.status)}</span>
                      </td>
                      <td>
                        <ReportStatusBadge status={report.status} />
                      </td>
                      <td>
                        <ResultBadge result={report.overall_result} />
                        <div className="cell-sub">{formatDate(report.calibration_date)}</div>
                      </td>
                      <td>{formatDateTime(report.updated_at)}</td>
                      <td className="cell-actions">
                        <Link to={`/admin/reports/${report.id}`} className="btn btn--secondary btn--sm">
                          {report.status === 'TECHNICALLY_APPROVED' ? 'Final review' : report.status === 'SUBMITTED' ? 'Start review' : 'Continue review'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} disabled={query.loading} onPageChange={setPage} />
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh the queue" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
