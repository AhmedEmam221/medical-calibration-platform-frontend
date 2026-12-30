import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Search } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { AuditLogFilters } from '../../services/gateway';
import { formatDateTime, titleCase } from '../../utils/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  TextInput,
} from '../../components/ui';

export function AuditLogsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const action = searchParams.get('action') ?? '';
  const dateFrom = searchParams.get('date_from') ?? '';
  const dateTo = searchParams.get('date_to') ?? '';
  const search = searchParams.get('q') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const [searchDraft, setSearchDraft] = useState(search);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<AuditLogFilters>(
    () => ({
      action: action || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      search: search || undefined,
      page,
      per_page: 20,
    }),
    [action, dateFrom, dateTo, search, page],
  );

  const query = useQuery(
    user?.role === 'admin' ? `audit-logs:${JSON.stringify(filters)}` : null,
    () => api.auditLogs.list(filters),
  );

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const hasFilters = Boolean(action || dateFrom || dateTo || search);
  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  if (user?.role !== 'admin') {
    return (
      <div className="page">
        <PageHeader title="Audit log" />
        <Alert tone="warning" title="Administrator access required">
          Only administrators can view the platform audit log.
        </Alert>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Audit log"
        subtitle="Read-only trail of workflow actions recorded by the API: who changed what and when."
      />

      <Card className="filter-card">
        <form className="filter-bar filter-bar--wrap" onSubmit={submitSearch} role="search">
          <Field label="Search description" htmlFor="audit-search" className="filter-bar__grow">
            <TextInput
              id="audit-search"
              type="search"
              placeholder="e.g. scheduled, certificate, engineer"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          <Field label="Action prefix" htmlFor="audit-action" hint="Use * as a wildcard suffix, e.g. calibration_request.*">
            <TextInput
              id="audit-action"
              placeholder="calibration_request.*"
              value={action}
              onChange={(event) => updateParams({ action: event.target.value.trim() || null })}
            />
          </Field>
          <Field label="From date" htmlFor="audit-from">
            <TextInput
              id="audit-from"
              type="date"
              value={dateFrom}
              onChange={(event) => updateParams({ date_from: event.target.value || null })}
            />
          </Field>
          <Field label="To date" htmlFor="audit-to">
            <TextInput
              id="audit-to"
              type="date"
              value={dateTo}
              onChange={(event) => updateParams({ date_to: event.target.value || null })}
            />
          </Field>
          <div className="filter-bar__actions">
            <Button type="submit" variant="secondary" icon={<Search size={15} aria-hidden="true" />}>
              Apply
            </Button>
            {hasFilters ? (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                Clear
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      <Card className="table-card">
        {query.loading && !query.data ? (
          <LoadingState label="Loading audit log…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load audit log" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<History size={22} aria-hidden="true" />}
            title={hasFilters ? 'No audit entries match these filters' : 'No audit entries yet'}
            description={
              hasFilters
                ? 'Try a different search, action prefix or date range.'
                : 'Workflow actions performed through the API will be recorded here.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : query.data ? (
          <>
            <div className="table-wrap" aria-busy={query.loading}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Description</th>
                    <th>Actor</th>
                    <th>Entity</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap">{formatDateTime(entry.created_at)}</td>
                      <td>
                        <code className="code-chip">{entry.action}</code>
                      </td>
                      <td>{entry.description ?? <span className="muted">—</span>}</td>
                      <td>
                        {entry.user ? (
                          <>
                            <div className="cell-strong">{entry.user.name}</div>
                            <div className="cell-sub">{entry.user.role.replace(/_/g, ' ')}</div>
                          </>
                        ) : (
                          <span className="muted">System</span>
                        )}
                      </td>
                      <td>
                        {entry.auditable_type ? (
                          <>
                            <Badge tone="neutral">{titleCase(entry.auditable_type)}</Badge>
                            {entry.auditable_id !== null ? <div className="cell-sub">#{entry.auditable_id}</div> : null}
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="muted">{entry.ip_address ?? '—'}</td>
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh the audit log" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
