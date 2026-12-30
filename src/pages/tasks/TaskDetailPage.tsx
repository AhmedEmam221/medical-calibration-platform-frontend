import { Link, useParams } from 'react-router-dom';
import { CalendarClock, FilePlus2, MapPin, PlayCircle, Wrench } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import { formatDate, formatDateTime, formatTimeRange } from '../../utils/format';
import { equipmentLink, reportLink, requestLink } from '../../utils/links';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
} from '../../components/ui';
import {
  EquipmentStatusBadge,
  RequestStatusBadge,
  ResultBadge,
  ReportStatusBadge,
} from '../../components/domain';
import { DEMO_MODE } from '../../config';

const REPORTABLE_STATUSES = [
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'RETURNED_FOR_CORRECTION',
];

export function TaskDetailPage() {
  const { id } = useParams();
  const taskId = Number(id);
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const pending = usePending();

  const query = useQuery(
    Number.isFinite(taskId) ? `task:${role}:${user!.id}:${taskId}` : null,
    () => api.engineer.task(taskId),
  );
  const task = query.data;

  if (query.loading && !task) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading field task…" />
        </Card>
      </div>
    );
  }
  if (query.error && !task) {
    return (
      <div className="page">
        <PageHeader title="Field task" back={{ to: '/admin/tasks', label: 'Back to tasks' }} />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load this task" />
        </Card>
      </div>
    );
  }
  if (!task) return null;

  const canStart = task.status === 'SCHEDULED' && (role === 'field_engineer' || role === 'admin');
  const canCreateReports = REPORTABLE_STATUSES.includes(task.status) && (role === 'field_engineer' || role === 'admin');

  const startTask = async () => {
    try {
      await pending.run('start', () => api.engineer.startTask(task.id));
      toast.success('Field work started. You can now create calibration reports for each device.');
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'The task could not be started.'));
    }
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: '/admin/tasks', label: 'Back to tasks' }}
        eyebrow="Field task"
        title={task.request_number}
        subtitle={
          <span className="inline-badges">
            <RequestStatusBadge status={task.status} />
            <span className="muted">
              {task.organization?.name ?? '—'} · {task.branch?.name ?? '—'}
            </span>
          </span>
        }
        actions={
          <>
            {canStart ? (
              <Button
                icon={<PlayCircle size={16} aria-hidden="true" />}
                loading={pending.pending === 'start'}
                onClick={startTask}
              >
                Start field work
              </Button>
            ) : null}
            <LinkButton to={requestLink(role, task.id)} variant="secondary" icon={<Wrench size={15} aria-hidden="true" />}>
              Open request
            </LinkButton>
          </>
        }
      />

      {DEMO_MODE ? (
        <Alert tone="info" title="Demo engineer simulation">
          In production the assigned engineer completes this visit in the Flutter mobile app. Here the same API
          operations are available so the review and certificate workflow can be demonstrated end to end. Demo
          accounts: engineer@demo.medcalibrate.test (Karim Nabil) and the hidden second engineer account
          engineer2@demo.medcalibrate.test.
        </Alert>
      ) : null}

      {task.status === 'SCHEDULED' ? (
        <Alert tone="info" title="Start the visit before creating reports">
          The request must move to <strong>In progress</strong> before report drafts can be created. Start field work
          when you arrive on site.
        </Alert>
      ) : null}

      {task.status === 'RETURNED_FOR_CORRECTION' ? (
        <Alert tone="warning" title="A report was returned for correction">
          Revise the returned report and submit a new version for technical review.
        </Alert>
      ) : null}

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh this task" /> : null}

      <div className="detail-layout">
        <div className="detail-layout__main">
          <Card>
            <CardHeader
              title="Devices on this visit"
              subtitle="One calibration report is required per device before the request can be certified."
            />
            <div className="task-devices">
              {task.items.map((item) => {
                const equipment = item.equipment;
                const reports = task.reports.filter((report) => report.equipment_id === item.equipment_id);
                const latest = reports[reports.length - 1];
                const hasEditable = latest && (latest.status === 'DRAFT' || latest.status === 'RETURNED_FOR_CORRECTION');
                const canCreate = canCreateReports && !latest;
                return (
                  <div key={item.id} className="task-device">
                    <div className="task-device__head">
                      <div>
                        {equipment ? (
                          <Link to={equipmentLink(role, equipment.id)} className="link-strong">
                            {equipment.name}
                          </Link>
                        ) : (
                          <span className="cell-strong">Equipment #{item.equipment_id}</span>
                        )}
                        <div className="cell-sub">
                          {equipment
                            ? `${[equipment.manufacturer, equipment.model].filter(Boolean).join(' ') || 'Unknown model'} · Serial ${equipment.serial_number}`
                            : ''}
                        </div>
                      </div>
                      {equipment ? <EquipmentStatusBadge status={equipment.equipment_operational_status} /> : null}
                    </div>

                    {item.notes ? <p className="muted">Device note: {item.notes}</p> : null}

                    {latest ? (
                      <div className="task-device__report">
                        <div className="task-device__report-info">
                          <ReportStatusBadge status={latest.status} />
                          <ResultBadge result={latest.overall_result} />
                          <span className="muted">Version {latest.current_version_number ?? '—'}</span>
                        </div>
                        <div className="task-device__actions">
                          <Link to={reportLink(role, latest.id)} className="btn btn--secondary btn--sm">
                            <span>View report</span>
                          </Link>
                          {hasEditable ? (
                            <Link to={`/admin/reports/${latest.id}/edit`} className="btn btn--primary btn--sm">
                              <span>{latest.status === 'RETURNED_FOR_CORRECTION' ? 'Revise report' : 'Edit draft'}</span>
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    ) : canCreate ? (
                      <div className="task-device__actions">
                        <Link
                          to={`/admin/reports/new?request_id=${task.id}&equipment_id=${item.equipment_id}`}
                          className="btn btn--primary btn--sm"
                        >
                          <FilePlus2 size={15} aria-hidden="true" />
                          <span>Create calibration report</span>
                        </Link>
                      </div>
                    ) : (
                      <p className="muted">
                        {canCreateReports
                          ? 'No report has been created for this device yet.'
                          : 'Report creation becomes available once field work has started.'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {task.reports.length > 0 ? (
            <Card>
              <CardHeader title="Reports on this request" />
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Equipment</th>
                      <th>Status</th>
                      <th>Result</th>
                      <th>Version</th>
                      <th>Updated</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {task.reports.map((report) => (
                      <tr key={report.id}>
                        <td>
                          {task.items.find((item) => item.equipment_id === report.equipment_id)?.equipment?.name ??
                            `Equipment #${report.equipment_id}`}
                        </td>
                        <td>
                          <ReportStatusBadge status={report.status} />
                        </td>
                        <td>
                          <ResultBadge result={report.overall_result} />
                        </td>
                        <td>{report.current_version_number ? `v${report.current_version_number}` : '—'}</td>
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
            </Card>
          ) : null}

          {task.items.length === 0 ? (
            <Card>
              <EmptyState
                title="No devices listed"
                description="This task has no equipment items attached. Contact the operations team."
              />
            </Card>
          ) : null}
        </div>

        <aside className="detail-layout__side">
          <Card>
            <CardHeader title="Visit details" />
            <DetailList
              columns={1}
              items={[
                {
                  label: 'Scheduled date',
                  value: task.appointment?.scheduled_date ? formatDate(task.appointment.scheduled_date) : 'Not scheduled',
                },
                {
                  label: 'Time window',
                  value: formatTimeRange(task.appointment?.start_time, task.appointment?.end_time),
                },
                {
                  label: 'Location',
                  value: task.appointment?.location ? (
                    <span className="icon-text">
                      <MapPin size={14} aria-hidden="true" />
                      {task.appointment.location}
                    </span>
                  ) : (
                    '—'
                  ),
                },
                { label: 'Branch', value: task.branch?.name ?? '—' },
                { label: 'Assigned engineer', value: task.active_assignment?.engineer?.name ?? '—' },
                { label: 'Assigned at', value: formatDateTime(task.active_assignment?.assigned_at) },
                { label: 'Work started', value: task.work_started_at ? formatDateTime(task.work_started_at) : 'Not started' },
              ]}
            />
            {task.appointment?.notes ? (
              <Alert tone="info" title="Visit notes">
                {task.appointment.notes}
              </Alert>
            ) : null}
            {task.active_assignment?.notes ? (
              <Alert tone="info" title="Assignment notes">
                {task.active_assignment.notes}
              </Alert>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Need to reschedule?" />
            <p className="muted">
              Visit dates, times and engineer assignments are managed by operations from the calibration request.
            </p>
            <Link to={requestLink(role, task.id)} className="btn btn--ghost btn--md btn--block">
              <CalendarClock size={16} aria-hidden="true" />
              <span>Open request</span>
            </Link>
          </Card>

          {task.status === 'CERTIFICATE_ISSUED' ? (
            <Alert tone="success" title="Calibration complete">
              All devices on this request have been certified. Certificates are available from the request or the
              certificates list.
            </Alert>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
