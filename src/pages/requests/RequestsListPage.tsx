import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { CalibrationRequestFilters, CalibrationStatus, Priority } from '../../types/api';
import { CALIBRATION_STATUSES, PRIORITIES } from '../../types/api';
import { CALIBRATION_STATUS_META, PRIORITY_META } from '../../utils/status';
import { formatDate, formatTimeRange } from '../../utils/format';
import { canCreateRequest, requestLink } from '../../utils/links';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  PageHeader,
  Pagination,
  SelectInput,
  TextInput,
} from '../../components/ui';
import { PriorityBadge, RequestStatusBadge } from '../../components/domain';

export function RequestsListPage({ portal }: { portal: 'staff' | 'customer' }) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? '';
  const priority = searchParams.get('priority') ?? '';
  const search = searchParams.get('q') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const [searchDraft, setSearchDraft] = useState(search);

  const role = user!.role;
  const isStaff = portal === 'staff';

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<CalibrationRequestFilters>(
    () => ({
      status: (status || undefined) as CalibrationStatus | undefined,
      priority: (priority || undefined) as Priority | undefined,
      search: search || undefined,
      page,
      per_page: 10,
    }),
    [status, priority, search, page],
  );

  const query = useQuery(
    user ? `requests:${portal}:${user.id}:${JSON.stringify(filters)}` : null,
    () => api.requests.list(filters),
  );

  const hasFilters = Boolean(status || priority || search);

  const onSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const base = isStaff ? '/admin' : '/app';

  return (
    <div className="page">
      <PageHeader
        title={isStaff ? 'Calibration requests' : 'My calibration requests'}
        subtitle={
          isStaff
            ? 'Every request across customers, from intake through technical review, final approval and certificate issue.'
            : 'Track your calibration requests from submission to certificate issue.'
        }
        actions={
          canCreateRequest(role) ? (
            <LinkButton to={`${base}/requests/new`} icon={<Plus size={16} aria-hidden="true" />}>
              New calibration request
            </LinkButton>
          ) : undefined
        }
      />

      <Card className="filter-card">
        <form className="filter-bar" onSubmit={onSearchSubmit} role="search">
          <Field label="Search" htmlFor="request-search" className="filter-bar__grow">
            <TextInput
              id="request-search"
              type="search"
              placeholder="Request number or description"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="request-status">
            <SelectInput
              id="request-status"
              value={status}
              onChange={(event) => updateParams({ status: event.target.value || null })}
            >
              <option value="">All statuses</option>
              {CALIBRATION_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {CALIBRATION_STATUS_META[item].label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Priority" htmlFor="request-priority">
            <SelectInput
              id="request-priority"
              value={priority}
              onChange={(event) => updateParams({ priority: event.target.value || null })}
            >
              <option value="">All priorities</option>
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {PRIORITY_META[item].label}
                </option>
              ))}
            </SelectInput>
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
          <LoadingState label="Loading calibration requests…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No requests match these filters' : 'No calibration requests yet'}
            description={
              hasFilters
                ? 'Try a different status, priority or search term.'
                : canCreateRequest(role)
                  ? 'Create a calibration request to schedule a visit for your equipment.'
                  : 'Requests will appear here as soon as customers submit them.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : canCreateRequest(role) ? (
                <LinkButton to={`${base}/requests/new`} icon={<Plus size={16} aria-hidden="true" />}>
                  New calibration request
                </LinkButton>
              ) : undefined
            }
          />
        ) : query.data ? (
          <>
            <div className="table-wrap" aria-busy={query.loading}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Request</th>
                    {isStaff ? <th>Customer &amp; branch</th> : <th>Branch</th>}
                    <th>Equipment</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Scheduled visit</th>
                    {isStaff ? <th>Engineer</th> : null}
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((request) => (
                    <tr key={request.id}>
                      <td>
                        <Link className="link-strong" to={requestLink(role, request.id)}>
                          {request.request_number}
                        </Link>
                        <div className="cell-sub">Created {formatDate(request.created_at)}</div>
                      </td>
                      <td>
                        {isStaff ? (
                          <>
                            <div className="cell-strong">{request.organization?.name ?? '—'}</div>
                            <div className="cell-sub">{request.branch?.name ?? '—'}</div>
                          </>
                        ) : (
                          <>
                            <div className="cell-strong">{request.branch?.name ?? '—'}</div>
                            <div className="cell-sub">{request.branch?.city ?? ''}</div>
                          </>
                        )}
                      </td>
                      <td>
                        <span className="cell-strong">{request.items_count}</span>{' '}
                        <span className="muted">{request.items_count === 1 ? 'device' : 'devices'}</span>
                      </td>
                      <td>
                        <PriorityBadge priority={request.priority} />
                      </td>
                      <td>
                        <RequestStatusBadge status={request.status} />
                      </td>
                      <td>
                        {request.appointment?.scheduled_date ? (
                          <>
                            <div className="cell-strong">{formatDate(request.appointment.scheduled_date)}</div>
                            <div className="cell-sub">{formatTimeRange(request.appointment.start_time, request.appointment.end_time)}</div>
                          </>
                        ) : (
                          <span className="muted">Not scheduled</span>
                        )}
                      </td>
                      {isStaff ? (
                        <td>
                          {request.active_assignment?.engineer ? (
                            <span>{request.active_assignment.engineer.name}</span>
                          ) : (
                            <span className="muted">Unassigned</span>
                          )}
                        </td>
                      ) : null}
                      <td className="cell-actions">
                        <Link to={requestLink(role, request.id)} className="link-action" aria-label={`View request ${request.request_number}`}>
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh requests" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
