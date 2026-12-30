import { Planner } from '../../components/Planner';
import { Link } from 'react-router-dom';
import {
  Award,
  CalendarClock,
  CalendarDays,
  Clock,
  ClipboardList,
  Plus,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { CustomerDashboard } from '../../types/api';
import { CALIBRATION_STATUSES } from '../../types/api';
import { CALIBRATION_STATUS_META } from '../../utils/status';
import { formatDate, formatTimeRange } from '../../utils/format';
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
import { PriorityBadge, RequestStatusBadge } from '../../components/domain';

export function CustomerHomePage() {
  return <div className="page">
    <Planner />
    <details className="secondary"><summary>Visits, requests and certificates</summary>
      <CustomerSummary />
    </details>
  </div>;
}

function CustomerSummary() {
  const { user } = useAuth();
  const query = useQuery(`dashboard:customer:${user!.id}`, () => api.dashboard.customer());
  const data: CustomerDashboard | null = query.data;

  if (query.loading && !data) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading your calibration overview…" />
        </Card>
      </div>
    );
  }
  if (query.error && !data) {
    return (
      <div className="page">
        <PageHeader title="Overview" />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load your overview" />
        </Card>
      </div>
    );
  }
  if (!data) return null;

  const overdue = data.equipment.overdue_calibration;

  return (
    <div className="page">
      <PageHeader
        title={`Welcome, ${user?.name.split(' ').slice(0, 2).join(' ') ?? 'there'}`}
        subtitle={`Calibration overview for ${user?.organization?.name ?? 'your organization'}.`}
        actions={
          <LinkButton to="/app/requests/new" icon={<Plus size={16} aria-hidden="true" />}>
            New calibration request
          </LinkButton>
        }
      />

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh your overview" /> : null}

      {overdue > 0 ? (
        <Alert
          tone="warning"
          title={`${overdue} device${overdue === 1 ? '' : 's'} overdue for calibration`}
          action={
            <LinkButton to="/app/equipment?overdue=true" variant="secondary" size="sm">
              Review equipment
            </LinkButton>
          }
        >
          Overdue devices should be prioritised in your next calibration request.
        </Alert>
      ) : null}

      <div className="stats-grid stats-grid--six">
        <StatCard
          label="Open requests"
          value={data.requests.open}
          hint={`${data.requests.total} request${data.requests.total === 1 ? '' : 's'} in total`}
          icon={<ClipboardList size={20} aria-hidden="true" />}
          tone="blue"
          to="/app/requests"
        />
        <StatCard
          label="Upcoming visits"
          value={data.upcoming_appointments.length}
          hint="Scheduled appointments"
          icon={<CalendarDays size={20} aria-hidden="true" />}
          tone="cyan"
          to="/app/requests"
        />
        <StatCard
          label="Devices tracked"
          value={data.equipment.total}
          hint={`${data.equipment.by_status.operational ?? 0} operational`}
          icon={<Stethoscope size={20} aria-hidden="true" />}
          tone="indigo"
          to="/app/equipment"
        />
        <StatCard
          label="Overdue calibration"
          value={overdue}
          hint="Needs attention"
          icon={<Clock size={20} aria-hidden="true" />}
          tone="red"
          to="/app/equipment?overdue=true"
        />
        <StatCard
          label="Due within 30 days"
          value={data.equipment.due_within_30_days}
          hint="Plan ahead"
          icon={<CalendarClock size={20} aria-hidden="true" />}
          tone="amber"
          to="/app/equipment"
        />
        <StatCard
          label="Certificates"
          value={data.certificates.issued}
          hint={`${data.certificates.total} on record`}
          icon={<Award size={20} aria-hidden="true" />}
          tone="green"
          to="/app/certificates"
        />
      </div>

      <Card>
        <CardHeader title="Request pipeline" subtitle="Your calibration requests by current status." />
        <div className="pipeline">
          {CALIBRATION_STATUSES.map((status) => {
            const meta = CALIBRATION_STATUS_META[status];
            const count = data.requests.by_status[status] ?? 0;
            return (
              <Link
                key={status}
                to={`/app/requests?status=${status}`}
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
            title="Upcoming calibration visits"
            subtitle="Scheduled visits for your requests."
            action={
              <Link to="/app/requests" className="link-action">
                All requests
              </Link>
            }
          />
          {data.upcoming_appointments.length === 0 ? (
            <EmptyState
              icon={<CalendarDays size={22} aria-hidden="true" />}
              title="No upcoming visits scheduled"
              description="Once operations schedules a visit for one of your requests, it will appear here."
            />
          ) : (
            <ul className="record-list">
              {data.upcoming_appointments.map((appointment) => (
                <li key={appointment.id} className="record-list__item">
                  <div>
                    <Link to={`/app/requests/${appointment.calibration_request_id}`} className="link-strong">
                      {appointment.request_number ?? `Request #${appointment.calibration_request_id}`}
                    </Link>
                    <div className="cell-sub">
                      {appointment.branch?.name ?? 'Branch'} · {appointment.location ?? 'Location to be confirmed'}
                    </div>
                  </div>
                  <div className="record-list__meta">
                    <div className="cell-strong">{formatDate(appointment.scheduled_date)}</div>
                    <div className="cell-sub">{formatTimeRange(appointment.start_time, appointment.end_time)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Recent requests"
            subtitle="Your latest calibration requests."
            action={
              <Link to="/app/requests" className="link-action">
                View all
              </Link>
            }
          />
          {data.recent_requests.length === 0 ? (
            <EmptyState
              title="No requests yet"
              description="Create your first calibration request to schedule a visit for your equipment."
              action={
                <LinkButton to="/app/requests/new" size="sm" icon={<Plus size={15} aria-hidden="true" />}>
                  New calibration request
                </LinkButton>
              }
            />
          ) : (
            <ul className="record-list">
              {data.recent_requests.map((request) => (
                <li key={request.id} className="record-list__item">
                  <div>
                    <Link to={`/app/requests/${request.id}`} className="link-strong">
                      {request.request_number}
                    </Link>
                    <div className="cell-sub">
                      {request.branch?.name ?? '—'} · {request.items_count} device{request.items_count === 1 ? '' : 's'}
                    </div>
                    <div className="cell-sub">
                      <PriorityBadge priority={request.priority} />
                    </div>
                  </div>
                  <div className="record-list__meta">
                    <RequestStatusBadge status={request.status} />
                    <span className="cell-sub">Created {formatDate(request.created_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="split-grid">
        <Card>
          <CardHeader
            title="Upcoming calibrations"
            subtitle="Active devices due within the next 30 days."
            action={
              <Link to="/app/equipment" className="link-action">
                My equipment
              </Link>
            }
          />
          {data.upcoming_calibrations.length === 0 ? (
            <EmptyState title="Nothing due in the next 30 days" description="No active devices are due for calibration soon." />
          ) : (
            <ul className="record-list">
              {data.upcoming_calibrations.map((item) => (
                <li key={item.id} className="record-list__item">
                  <div>
                    <Link to={`/app/equipment/${item.id}`} className="link-strong">
                      {item.name}
                    </Link>
                    <div className="cell-sub">
                      {item.branch?.name ?? '—'} · Serial {item.serial_number}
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

        <Card>
          <CardHeader
            title="Recent certificates"
            subtitle="Certificates recently issued for your equipment."
            action={
              <Link to="/app/certificates" className="link-action">
                All certificates
              </Link>
            }
          />
          {data.recent_certificates.length === 0 ? (
            <EmptyState
              icon={<Award size={22} aria-hidden="true" />}
              title="No certificates yet"
              description="Certificates appear here once calibration reports receive final approval."
            />
          ) : (
            <ul className="record-list">
              {data.recent_certificates.map((certificate) => (
                <li key={certificate.id} className="record-list__item">
                  <div>
                    <Link to={`/app/certificates/${certificate.id}`} className="link-strong">
                      {certificate.certificate_number}
                    </Link>
                    <div className="cell-sub">{certificate.equipment?.name ?? 'Equipment'}</div>
                  </div>
                  <div className="record-list__meta">
                    <div className="cell-strong">{formatDate(certificate.issued_at)}</div>
                    <div className="cell-sub">{certificate.status === 'ISSUED' ? 'Issued' : 'Revoked'}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
