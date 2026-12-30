import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Wrench } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { EngineerTaskFilters } from '../../services/gateway';
import { CALIBRATION_STATUSES } from '../../types/api';
import { CALIBRATION_STATUS_META } from '../../utils/status';
import { formatDate, formatTimeRange } from '../../utils/format';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  SelectInput,
  TextInput,
} from '../../components/ui';
import { RequestStatusBadge } from '../../components/domain';

export function TasksListPage() {
  const { user } = useAuth();
  const role = user!.role;
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? '';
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

  const filters = useMemo<EngineerTaskFilters>(
    () => ({ status: status || undefined, search: search || undefined, page, per_page: 10 }),
    [status, search, page],
  );

  const query = useQuery(
    `tasks:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.engineer.tasks(filters),
  );

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const hasFilters = Boolean(status || search);
  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className="page">
      <PageHeader
        title={role === 'admin' ? 'Field tasks' : 'My field tasks'}
        subtitle={
          role === 'admin'
            ? 'Requests with an active field engineer assignment. Admins can review tasks and reports here.'
            : 'Your assigned calibration visits. Start the visit, then create and submit one report per device.'
        }
      />

      {role === 'admin' ? (
        <Alert tone="info">
          Field engineers normally use the Flutter mobile app to complete visits. This web workspace mirrors the same
          API workflow so tasks and reports can be reviewed here.
        </Alert>
      ) : null}

      <Card className="filter-card">
        <form className="filter-bar" onSubmit={submitSearch} role="search">
          <Field label="Search" htmlFor="task-search" className="filter-bar__grow">
            <TextInput
              id="task-search"
              type="search"
              placeholder="Request number or description"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="task-status">
            <SelectInput
              id="task-status"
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
          <div className="filter-bar__actions">
            <Button type="submit" variant="secondary" icon={<Search size={15} aria-hidden="true" />}>
              Search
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
          <LoadingState label="Loading field tasks…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load field tasks" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<Wrench size={22} aria-hidden="true" />}
            title={hasFilters ? 'No tasks match these filters' : 'No field tasks assigned yet'}
            description={
              hasFilters
                ? 'Try another status or search term.'
                : role === 'admin'
                  ? 'Tasks appear when operations assigns a field engineer to a scheduled request.'
                  : 'When operations assigns you to a scheduled visit, it will appear here.'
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
                    <th>Task</th>
                    <th>Customer &amp; branch</th>
                    <th>Devices</th>
                    <th>Scheduled visit</th>
                    <th>Engineer</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((task) => (
                    <tr key={task.id}>
                      <td>
                        <Link to={`/admin/tasks/${task.id}`} className="link-strong">
                          {task.request_number}
                        </Link>
                        <div className="cell-sub">Assigned {formatDate(task.active_assignment?.assigned_at)}</div>
                      </td>
                      <td>
                        <div className="cell-strong">{task.organization?.name ?? '—'}</div>
                        <div className="cell-sub">{task.branch?.name ?? '—'}</div>
                      </td>
                      <td>
                        {task.items.map((item) => item.equipment?.name).filter(Boolean).slice(0, 2).join(', ') ||
                          `${task.items_count} device${task.items_count === 1 ? '' : 's'}`}
                        {task.items_count > 2 ? <div className="cell-sub">+{task.items_count - 2} more</div> : null}
                      </td>
                      <td>
                        {task.appointment?.scheduled_date ? (
                          <>
                            <div className="cell-strong">{formatDate(task.appointment.scheduled_date)}</div>
                            <div className="cell-sub">
                              {formatTimeRange(task.appointment.start_time, task.appointment.end_time)}
                            </div>
                          </>
                        ) : (
                          <span className="muted">Not scheduled</span>
                        )}
                      </td>
                      <td>{task.active_assignment?.engineer?.name ?? '—'}</td>
                      <td>
                        <RequestStatusBadge status={task.status} />
                      </td>
                      <td className="cell-actions">
                        <Link to={`/admin/tasks/${task.id}`} className="link-action">
                          {role === 'admin' ? 'View task' : 'Open task'}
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh tasks" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
