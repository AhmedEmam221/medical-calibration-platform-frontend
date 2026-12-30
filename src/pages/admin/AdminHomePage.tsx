import { Planner } from '../../components/Planner';
import { Link, Navigate } from 'react-router-dom';
import {
  Award,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock,
  FileSearch,
  FileWarning,
  Plus,
  Stethoscope,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { AdminDashboard } from '../../types/api';
import { CALIBRATION_STATUSES, EQUIPMENT_STATUSES } from '../../types/api';
import { CALIBRATION_STATUS_META, EQUIPMENT_STATUS_META } from '../../utils/status';
import { formatDate, formatDateTime, formatTimeRange } from '../../utils/format';
import {
  Alert,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
  StatCard,
} from '../../components/ui';
import {
  PriorityBadge,
  ReportStatusBadge,
  RequestStatusBadge,
} from '../../components/domain';
import { DEMO_MODE } from '../../config';

function AdminDashboardView() {
  const query = useQuery('dashboard:admin', () => api.dashboard.admin());
  const data: AdminDashboard | null = query.data;

  if (query.loading && !data) {
    return (
      <Card>
        <LoadingState label="Loading operations dashboard…" />
      </Card>
    );
  }
  if (query.error && !data) {
    return (
      <Card>
        <ErrorState error={query.error} onRetry={query.reload} title="Could not load the dashboard" />
      </Card>
    );
  }
  if (!data) return null;

  const attention =
    data.requests.unassigned_scheduled +
    data.reports.awaiting_technical_review +
    data.reports.awaiting_final_approval +
    data.reports.returned_for_correction;

  return (
    <>
      <PageHeader
        title="Operations dashboard"
        subtitle="Live overview of requests, field work, reviews and calibration compliance across all customers."
        actions={
          <>
            <LinkButton to="/admin/requests/new" icon={<Plus size={16} aria-hidden="true" />}>
              New request
            </LinkButton>
            <LinkButton to="/admin/reviews" variant="secondary" icon={<FileSearch size={16} aria-hidden="true" />}>
              Review queue
            </LinkButton>
          </>
        }
      />

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh the dashboard" /> : null}

      {attention > 0 ? (
        <Alert tone="info" title={`${attention} item${attention === 1 ? '' : 's'} need attention`}>
          {data.requests.unassigned_scheduled} scheduled visit{data.requests.unassigned_scheduled === 1 ? '' : 's'} awaiting
          an engineer · {data.reports.awaiting_technical_review} awaiting technical review ·{' '}
          {data.reports.awaiting_final_approval} awaiting final approval · {data.reports.returned_for_correction} returned
          for correction.
        </Alert>
      ) : null}

      <div className="stats-grid">
        <StatCard
          label="Open requests"
          value={data.requests.open}
          hint={`${data.requests.total} total requests`}
          icon={<ClipboardList size={20} aria-hidden="true" />}
          tone="blue"
          to="/admin/requests"
        />
        <StatCard
          label="Unassigned scheduled"
          value={data.requests.unassigned_scheduled}
          hint="Scheduled visits without an engineer"
          icon={<UserCheck size={20} aria-hidden="true" />}
          tone="amber"
          to="/admin/requests?status=SCHEDULED"
        />
        <StatCard
          label="Awaiting technical review"
          value={data.reports.awaiting_technical_review}
          hint={`${data.reports.under_technical_review} currently in review`}
          icon={<FileSearch size={20} aria-hidden="true" />}
          tone="violet"
          to="/admin/reviews"
        />
        <StatCard
          label="Awaiting final approval"
          value={data.reports.awaiting_final_approval}
          hint="Ready for certificate release"
          icon={<Award size={20} aria-hidden="true" />}
          tone="teal"
          to="/admin/reviews?stage=final"
        />
        <StatCard
          label="Returned for correction"
          value={data.reports.returned_for_correction}
          hint="Back with field engineers"
          icon={<FileWarning size={20} aria-hidden="true" />}
          tone="orange"
          to="/admin/reports?status=RETURNED_FOR_CORRECTION"
        />
        <StatCard
          label="Overdue calibrations"
          value={data.equipment.overdue_calibration}
          hint={`${data.equipment.total} devices tracked`}
          icon={<Clock size={20} aria-hidden="true" />}
          tone="red"
          to="/admin/equipment?overdue=true"
        />
        <StatCard
          label="Due within 30 days"
          value={data.equipment.due_within_30_days}
          hint="Upcoming calibration workload"
          icon={<CalendarClock size={20} aria-hidden="true" />}
          tone="cyan"
          to="/admin/equipment"
        />
        <StatCard
          label="Certificates issued"
          value={data.certificates.issued}
          hint={`${data.certificates.total} certificates on record`}
          icon={<Award size={20} aria-hidden="true" />}
          tone="green"
          to="/admin/certificates"
        />
        <StatCard
          label="Active field engineers"
          value={data.engineers.active}
          hint={`${data.organizations.customers} customer organizations`}
          icon={<Wrench size={20} aria-hidden="true" />}
          tone="indigo"
        />
      </div>

      <Card>
        <CardHeader title="Request pipeline" subtitle="Requests by current workflow status." />
        <div className="pipeline">
          {CALIBRATION_STATUSES.map((status) => {
            const meta = CALIBRATION_STATUS_META[status];
            const count = data.requests.by_status[status] ?? 0;
            return (
              <Link
                key={status}
                to={`/admin/requests?status=${status}`}
                className={`pipeline__item pipeline__item--${meta.tone} ${count === 0 ? 'is-zero' : ''}`}
              >
                <span className="pipeline__count">{count}</span>
                <span className="pipeline__label">{meta.label}</span>
              </Link>
            );
          })}
        </div>
      </Card>

      <div className="split-grid">
        <Card>
          <CardHeader
            title="Recent requests"
            subtitle="The latest calibration requests submitted across all customers."
            action={
              <Link to="/admin/requests" className="link-action">
                View all
              </Link>
            }
          />
          {data.recent_requests.length === 0 ? (
            <EmptyState title="No requests yet" description="New customer requests will appear here." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Customer</th>
                    <th>Priority</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_requests.map((request) => (
                    <tr key={request.id}>
                      <td>
                        <Link to={`/admin/requests/${request.id}`} className="link-strong">
                          {request.request_number}
                        </Link>
                        <div className="cell-sub">Created {formatDate(request.created_at)}</div>
                      </td>
                      <td>
                        <div className="cell-strong">{request.organization?.name ?? '—'}</div>
                        <div className="cell-sub">{request.items_count} {request.items_count === 1 ? 'device' : 'devices'}</div>
                      </td>
                      <td>
                        <PriorityBadge priority={request.priority} />
                      </td>
                      <td>
                        <RequestStatusBadge status={request.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Upcoming calibrations"
            subtitle="Active equipment due within the next 30 days."
            action={
              <Link to="/admin/equipment" className="link-action">
                View equipment
              </Link>
            }
          />
          {data.upcoming_calibrations.length === 0 ? (
            <EmptyState
              title="Nothing due in the next 30 days"
              description="Equipment due dates are updated automatically when certificates are issued."
              icon={<Stethoscope size={22} aria-hidden="true" />}
            />
          ) : (
            <ul className="record-list">
              {data.upcoming_calibrations.map((item) => (
                <li key={item.id} className="record-list__item">
                  <div>
                    <Link to={`/admin/equipment/${item.id}`} className="link-strong">
                      {item.name}
                    </Link>
                    <div className="cell-sub">
                      {item.organization?.name ?? '—'} · {item.branch?.name ?? '—'}
                    </div>
                  </div>
                  <div className="record-list__meta">
                    <div className="cell-strong">{formatDate(item.next_calibration_due_date)}</div>
                    <div className="cell-sub">
                      {item.days_until_due !== null ? `in ${item.days_until_due} days` : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Equipment health" subtitle="Operational status across all customer devices." />
        <div className="pipeline">
          {EQUIPMENT_STATUSES.map((status) => {
            const meta = EQUIPMENT_STATUS_META[status];
            const count = data.equipment.by_status[status] ?? 0;
            return (
              <Link
                key={status}
                to={`/admin/equipment?equipment_operational_status=${status}`}
                className={`pipeline__item pipeline__item--${meta.tone}`}
              >
                <span className="pipeline__count">{count}</span>
                <span className="pipeline__label">{meta.label}</span>
              </Link>
            );
          })}
        </div>
        <p className="muted card-note">
          Operational status is maintained by the customer and is never changed automatically when a certificate is
          issued.
        </p>
      </Card>
    </>
  );
}

function EngineerOverview() {
  const query = useQuery('dashboard:engineer', () => api.dashboard.engineer());
  const data = query.data;

  return (
    <>
      <PageHeader
        title="Field engineer overview"
        subtitle="Your assigned visits, active tasks and editable calibration reports."
        actions={
          <LinkButton to="/admin/tasks" variant="secondary" icon={<Wrench size={16} aria-hidden="true" />}>
            All my tasks
          </LinkButton>
        }
      />

      {DEMO_MODE ? (
        <Alert tone="info" title="Demo simulation of the field engineer workspace">
          In production, field engineers submit calibration reports from the separate Flutter mobile app. This web
          workspace exercises the same API workflow (start task → draft report → submit) so the full lifecycle can be
          demonstrated without the mobile build.
        </Alert>
      ) : null}

      {query.loading && !data ? (
        <Card>
          <LoadingState label="Loading your field overview…" />
        </Card>
      ) : query.error && !data ? (
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load your overview" />
        </Card>
      ) : data ? (
        <>
          <div className="stats-grid stats-grid--four">
            <StatCard label="Active tasks" value={data.tasks.active} hint={`${data.tasks.total} assigned in total`} icon={<Wrench size={20} aria-hidden="true" />} tone="blue" to="/admin/tasks" />
            <StatCard label="Scheduled visits" value={data.scheduled_visits.length} hint="Ready to start" icon={<CalendarDays size={20} aria-hidden="true" />} tone="cyan" to="/admin/tasks?status=SCHEDULED" />
            <StatCard label="Completed" value={data.tasks.completed} hint="Certificate issued" icon={<Award size={20} aria-hidden="true" />} tone="green" />
            <StatCard label="Drafts & returned" value={data.reports.drafts} hint={`${data.reports.total} reports authored`} icon={<FileWarning size={20} aria-hidden="true" />} tone="amber" />
          </div>

          <div className="split-grid">
            <Card>
              <CardHeader title="My active tasks" subtitle="Assigned calibration requests currently in progress." />
              {data.active_tasks.length === 0 ? (
                <EmptyState title="No active tasks" description="New assignments from operations will appear here." />
              ) : (
                <ul className="record-list">
                  {data.active_tasks.map((task) => (
                    <li key={task.id} className="record-list__item">
                      <div>
                        <Link to={`/admin/tasks/${task.id}`} className="link-strong">
                          {task.request_number}
                        </Link>
                        <div className="cell-sub">
                          {task.organization?.name ?? '—'} · {task.branch?.name ?? '—'}
                        </div>
                        <div className="cell-sub">
                          {task.items.map((item) => item.equipment?.name).filter(Boolean).join(', ') || `${task.items_count} devices`}
                        </div>
                      </div>
                      <div className="record-list__meta">
                        <RequestStatusBadge status={task.status} />
                        <Link to={`/admin/tasks/${task.id}`} className="link-action">
                          Open task
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title="Upcoming visits" subtitle="Your scheduled visits, ordered by date." />
              {data.scheduled_visits.length === 0 ? (
                <EmptyState title="No visits scheduled" description="Operations will assign you when a visit is planned." icon={<CalendarDays size={22} aria-hidden="true" />} />
              ) : (
                <ul className="record-list">
                  {data.scheduled_visits.map((visit) => (
                    <li key={visit.id} className="record-list__item">
                      <div>
                        <Link to={`/admin/tasks/${visit.id}`} className="link-strong">
                          {visit.request_number}
                        </Link>
                        <div className="cell-sub">
                          {visit.organization?.name ?? '—'} · {visit.branch?.name ?? '—'}
                        </div>
                        <div className="cell-sub">
                          {visit.appointment?.location ?? visit.branch?.address ?? 'Location to be confirmed'}
                        </div>
                      </div>
                      <div className="record-list__meta">
                        <div className="cell-strong">{formatDate(visit.appointment?.scheduled_date ?? visit.scheduled_date)}</div>
                        <div className="cell-sub">
                          {formatTimeRange(visit.appointment?.start_time, visit.appointment?.end_time)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Editable reports" subtitle="Drafts and reports returned for correction." />
            {data.editable_reports.length === 0 ? (
              <EmptyState title="Nothing to edit" description="Draft reports and returned reports will appear here." />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Equipment</th>
                      <th>Request</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.editable_reports.map((report) => (
                      <tr key={report.id}>
                        <td>
                          <div className="cell-strong">{report.equipment?.name ?? `Equipment #${report.equipment_id}`}</div>
                          <div className="cell-sub">{report.equipment?.serial_number ?? ''}</div>
                        </td>
                        <td>
                          {report.request ? (
                            <Link to={`/admin/requests/${report.request.id}`} className="link-strong">
                              {report.request.request_number}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <ReportStatusBadge status={report.status} />
                        </td>
                        <td>{formatDateTime(report.updated_at)}</td>
                        <td className="cell-actions">
                          <Link to={`/admin/reports/${report.id}/edit`} className="link-action">
                            Edit report
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}

export function AdminHomePage() {
  const { user } = useAuth();
  const role = user!.role;

  if (role === 'admin') {
    return (
      <div className="page">
        <Planner />
        <details className="secondary"><summary>Operations metrics and recent activity</summary>
          <AdminDashboardView />
        </details>
      </div>
    );
  }

  if (role === 'field_engineer') {
    return (
      <div className="page">
        <EngineerOverview />
      </div>
    );
  }

  if (role === 'customer_service') {
    return <Navigate to="/admin/requests" replace />;
  }

  if (role === 'technical_reviewer' || role === 'final_approver') {
    return <Navigate to="/admin/reviews" replace />;
  }

  return <Navigate to="/" replace />;
}
