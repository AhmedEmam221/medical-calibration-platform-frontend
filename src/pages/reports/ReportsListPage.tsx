import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSearch } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { ReportFilters, ReportResult, ReportStatus } from '../../types/api';
import { REPORT_RESULTS, REPORT_STATUSES } from '../../types/api';
import { REPORT_RESULT_META, REPORT_STATUS_META, canViewReviewQueues } from '../../utils/status';
import { formatDate, formatDateTime } from '../../utils/format';
import {
  Card,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  PageHeader,
  Pagination,
  SelectInput,
} from '../../components/ui';
import { ReportStatusBadge, ResultBadge } from '../../components/domain';

export function ReportsListPage() {
  const { user } = useAuth();
  const role = user!.role;
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? '';
  const result = searchParams.get('overall_result') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<ReportFilters>(
    () => ({
      status: (status || undefined) as ReportStatus | undefined,
      overall_result: (result || undefined) as ReportResult | undefined,
      page,
      per_page: 10,
    }),
    [status, result, page],
  );

  const query = useQuery(
    `reports:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.reports.list(filters),
  );

  const hasFilters = Boolean(status || result);
  const clearFilters = () => setSearchParams(new URLSearchParams(), { replace: true });

  return (
    <div className="page">
      <PageHeader
        title="Calibration reports"
        subtitle={
          role === 'field_engineer'
            ? 'Reports you have authored, including drafts and returned reports.'
            : 'All calibration reports recorded against customer equipment.'
        }
        actions={
          canViewReviewQueues(role) ? (
            <LinkButton to="/admin/reviews" variant="secondary" icon={<FileSearch size={16} aria-hidden="true" />}>
              Open review queue
            </LinkButton>
          ) : undefined
        }
      />

      <Card className="filter-card">
        <div className="filter-bar">
          <Field label="Status" htmlFor="report-status">
            <SelectInput
              id="report-status"
              value={status}
              onChange={(event) => updateParams({ status: event.target.value || null })}
            >
              <option value="">All statuses</option>
              {REPORT_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {REPORT_STATUS_META[item].label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Overall result" htmlFor="report-result">
            <SelectInput
              id="report-result"
              value={result}
              onChange={(event) => updateParams({ overall_result: event.target.value || null })}
            >
              <option value="">All results</option>
              {REPORT_RESULTS.map((item) => (
                <option key={item} value={item}>
                  {REPORT_RESULT_META[item].label}
                </option>
              ))}
            </SelectInput>
          </Field>
          {hasFilters ? (
            <div className="filter-bar__actions">
              <button type="button" className="btn btn--ghost btn--md" onClick={clearFilters}>
                <span>Clear filters</span>
              </button>
            </div>
          ) : null}
        </div>
      </Card>

      <Card className="table-card">
        {query.loading && !query.data ? (
          <LoadingState label="Loading calibration reports…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load reports" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No reports match these filters' : 'No calibration reports yet'}
            description={
              hasFilters
                ? 'Try a different status or result.'
                : 'Reports appear here once a field engineer starts drafting a calibration report.'
            }
            action={
              hasFilters ? (
                <button type="button" className="btn btn--secondary btn--md" onClick={clearFilters}>
                  <span>Clear filters</span>
                </button>
              ) : undefined
            }
          />
        ) : query.data ? (
          <>
            <div className="table-wrap" aria-busy={query.loading}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Report</th>
                    <th>Equipment</th>
                    <th>Customer</th>
                    <th>Engineer</th>
                    <th>Status</th>
                    <th>Result</th>
                    <th>Calibration date</th>
                    <th>Last updated</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((report) => (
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
                        <ReportStatusBadge status={report.status} />
                      </td>
                      <td>
                        <ResultBadge result={report.overall_result} />
                      </td>
                      <td>{formatDate(report.calibration_date)}</td>
                      <td>{formatDateTime(report.updated_at)}</td>
                      <td className="cell-actions">
                        <Link to={`/admin/reports/${report.id}`} className="link-action">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              meta={query.data.meta}
              disabled={query.loading}
              onPageChange={(nextPage) => updateParams({ page: nextPage > 1 ? String(nextPage) : null })}
            />
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh reports" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
