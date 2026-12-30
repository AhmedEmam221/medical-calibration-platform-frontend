import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, UserCheck } from 'lucide-react';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { CalibrationRequest } from '../../types/api';
import { formatDate, formatTimeRange, parseApiDate, todayIso } from '../../utils/format';
import { Alert, Badge, Card, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui';
import { RequestStatusBadge } from '../../components/domain';

interface DayGroup {
  date: string;
  label: string;
  sublabel: string;
  visits: CalibrationRequest[];
}

function relativeDayLabel(dateString: string): { label: string; sublabel: string } {
  const date = parseApiDate(dateString);
  const today = parseApiDate(todayIso());
  if (!date || !today) return { label: formatDate(dateString), sublabel: '' };
  const diff = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date);
  if (diff === 0) return { label: 'Today', sublabel: weekday };
  if (diff === 1) return { label: 'Tomorrow', sublabel: weekday };
  return { label: formatDate(dateString), sublabel: weekday };
}

export function SchedulePage() {
  const today = todayIso();
  const query = useQuery('schedule:upcoming', () =>
    api.requests.list({ scheduled_from: today, per_page: 100 }),
  );

  const groups = useMemo<DayGroup[]>(() => {
    const visits = (query.data?.data ?? []).filter(
      (request) =>
        request.appointment &&
        request.appointment.scheduled_date &&
        request.appointment.status !== 'CANCELLED',
    );
    const byDate = new Map<string, CalibrationRequest[]>();
    for (const visit of visits) {
      const date = visit.appointment!.scheduled_date as string;
      byDate.set(date, [...(byDate.get(date) ?? []), visit]);
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, dayVisits]) => {
        const sorted = [...dayVisits].sort((a, b) =>
          (a.appointment?.start_time ?? '99:99').localeCompare(b.appointment?.start_time ?? '99:99'),
        );
        const { label, sublabel } = relativeDayLabel(date);
        return { date, label, sublabel, visits: sorted };
      });
  }, [query.data]);

  const unassignedCount = groups.reduce(
    (total, group) => total + group.visits.filter((visit) => !visit.active_assignment).length,
    0,
  );

  return (
    <div className="page">
      <PageHeader
        title="Visit schedule"
        subtitle="Upcoming calibration visits built from scheduled requests, grouped by day."
        actions={
          <Link to="/admin/requests?status=SCHEDULED" className="btn btn--secondary btn--md">
            <CalendarDays size={16} aria-hidden="true" />
            <span>All scheduled requests</span>
          </Link>
        }
      />

      <Alert tone="info">
        This schedule is assembled from calibration requests with a visit date on or after today. The API does not expose
        a separate appointments endpoint, so rescheduling is done from the request itself.
      </Alert>

      {query.loading && !query.data ? (
        <Card>
          <LoadingState label="Loading upcoming visits…" />
        </Card>
      ) : query.error && !query.data ? (
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load the schedule" />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays size={22} aria-hidden="true" />}
            title="No upcoming visits scheduled"
            description="Acknowledge a request and schedule a visit date to add it to the calendar."
            action={
              <Link to="/admin/requests?status=UNDER_REVIEW" className="btn btn--primary btn--md">
                <span>Review requests awaiting scheduling</span>
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          {unassignedCount > 0 ? (
            <Alert tone="warning" title={`${unassignedCount} upcoming visit${unassignedCount === 1 ? '' : 's'} without an engineer`}>
              Scheduled visits need a field engineer assigned before the engineer can start work.
            </Alert>
          ) : null}
          {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh the schedule" /> : null}

          <div className="schedule">
            {groups.map((group) => (
              <section key={group.date} className="schedule-day" aria-label={`Visits on ${group.label}`}>
                <div className="schedule-day__head">
                  <div className="schedule-day__date">
                    <span className="schedule-day__day">{group.label}</span>
                    <span className="schedule-day__weekday">{group.sublabel}</span>
                  </div>
                  <span className="muted">
                    {group.visits.length} visit{group.visits.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="schedule-day__visits">
                  {group.visits.map((visit) => (
                    <Card key={visit.id} className="visit-card">
                      <div className="visit-card__time">
                        <Clock size={16} aria-hidden="true" />
                        <div>
                          <div className="cell-strong">
                            {formatTimeRange(visit.appointment?.start_time, visit.appointment?.end_time)}
                          </div>
                          <div className="cell-sub">{formatDate(visit.appointment?.scheduled_date)}</div>
                        </div>
                      </div>
                      <div className="visit-card__body">
                        <div className="visit-card__top">
                          <Link to={`/admin/requests/${visit.id}`} className="link-strong">
                            {visit.request_number}
                          </Link>
                          <RequestStatusBadge status={visit.status} />
                        </div>
                        <div className="visit-card__org">
                          {visit.organization?.name ?? '—'} · {visit.branch?.name ?? '—'}
                        </div>
                        <div className="visit-card__meta">
                          <span className="icon-text">
                            <MapPin size={14} aria-hidden="true" />
                            {visit.appointment?.location || visit.branch?.address || 'Location not specified'}
                          </span>
                          <span className="icon-text">
                            <UserCheck size={14} aria-hidden="true" />
                            {visit.active_assignment?.engineer ? (
                              visit.active_assignment.engineer.name
                            ) : (
                              <Badge tone="amber">Engineer not assigned</Badge>
                            )}
                          </span>
                        </div>
                        {visit.appointment?.notes ? <p className="visit-card__notes">{visit.appointment.notes}</p> : null}
                      </div>
                      <div className="visit-card__action">
                        <Link to={`/admin/requests/${visit.id}`} className="link-action">
                          Manage visit
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
