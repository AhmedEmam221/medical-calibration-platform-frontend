import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  FileText,
  MapPin,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { CalibrationRequest, CertificateSummary, RequestReportSummary } from '../../types/api';
import { formatDate, formatDateTime, formatTimeRange, validationToday } from '../../utils/format';
import {
  CANCELLABLE_BY_CUSTOMER,
  CANCELLABLE_BY_STAFF,
  ROLE_LABELS,
  SCHEDULABLE_STATUSES,
} from '../../utils/status';
import {
  baseForRole,
  canManageRequests,
  certificateLink,
  equipmentLink,
  reportLink,
  requestLink,
} from '../../utils/links';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DetailList,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/ui';
import {
  EquipmentStatusBadge,
  PriorityBadge,
  RequestStatusBadge,
  RequestTimeline,
  ResultBadge,
  ReportStatusBadge,
  CertificateStatusBadge,
} from '../../components/domain';
/* -------------------------------------------------------------------------- */
/* Schedule modal                                                             */
/* -------------------------------------------------------------------------- */

function ScheduleModal({
  request,
  onClose,
  onDone,
}: {
  request: CalibrationRequest;
  onClose: () => void;
  onDone: (updated: CalibrationRequest, rescheduled: boolean) => void;
}) {
  const appointment = request.appointment;
  const [date, setDate] = useState(appointment?.scheduled_date ?? '');
  const [startTime, setStartTime] = useState(appointment?.start_time?.slice(0, 5) ?? '');
  const [endTime, setEndTime] = useState(appointment?.end_time?.slice(0, 5) ?? '');
  const [location, setLocation] = useState(appointment?.location ?? '');
  const [notes, setNotes] = useState(appointment?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();
  const today = validationToday();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const clientErrors: Record<string, string[]> = {};
    if (!date) clientErrors.scheduled_date = ['Choose a visit date.'];
    else if (date < today) clientErrors.scheduled_date = ['The visit date cannot be in the past.'];
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (startTime && !timePattern.test(startTime)) clientErrors.start_time = ['Use 24-hour HH:mm format.'];
    if (endTime && !timePattern.test(endTime)) clientErrors.end_time = ['Use 24-hour HH:mm format.'];
    if (startTime && endTime && timePattern.test(startTime) && timePattern.test(endTime) && endTime <= startTime) {
      clientErrors.end_time = ['The end time must be after the start time.'];
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }
    try {
      const updated = await pending.run('schedule', () =>
        api.requests.schedule(request.id, {
          scheduled_date: date,
          start_time: startTime || null,
          end_time: endTime || null,
          location: location.trim() || null,
          notes: notes.trim() || null,
        }),
      );
      onDone(updated, Boolean(appointment));
    } catch (error) {
      if (isApiError(error)) setErrors(error.fieldErrors);
      setFormError(getErrorMessage(error, 'The visit could not be scheduled.'));
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title={appointment ? 'Reschedule calibration visit' : 'Schedule calibration visit'}
      subtitle={`Request ${request.request_number} · ${request.branch?.name ?? 'Branch'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="schedule-form" loading={pending.isPending}>
            {appointment ? 'Save new schedule' : 'Schedule visit'}
          </Button>
        </>
      }
    >
      <form id="schedule-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        {appointment ? (
          <Alert tone="info">Scheduling again replaces the current appointment and cancels the previous visit slot.</Alert>
        ) : null}
        <div className="form-grid">
          <Field label="Visit date" htmlFor="schedule-date" required error={errors.scheduled_date}>
            <TextInput
              id="schedule-date"
              type="date"
              min={today}
              value={date}
              invalid={Boolean(errors.scheduled_date)}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field label="Location" htmlFor="schedule-location" error={errors.location}>
            <TextInput
              id="schedule-location"
              placeholder="e.g. ICU, Bed 4"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
          <Field label="Start time" htmlFor="schedule-start" error={errors.start_time} hint="24-hour format, optional">
            <TextInput
              id="schedule-start"
              type="time"
              value={startTime}
              invalid={Boolean(errors.start_time)}
              onChange={(event) => setStartTime(event.target.value)}
            />
          </Field>
          <Field label="End time" htmlFor="schedule-end" error={errors.end_time} hint="Must be after the start time">
            <TextInput
              id="schedule-end"
              type="time"
              value={endTime}
              invalid={Boolean(errors.end_time)}
              onChange={(event) => setEndTime(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Visit notes" htmlFor="schedule-notes" error={errors.notes} hint="Shared with the customer and assigned engineer.">
          <TextareaInput
            id="schedule-notes"
            rows={3}
            maxLength={1000}
            placeholder="Access instructions, escort contact or preparation steps."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Assign engineer modal                                                      */
/* -------------------------------------------------------------------------- */

function AssignModal({
  request,
  onClose,
  onDone,
}: {
  request: CalibrationRequest;
  onClose: () => void;
  onDone: (updated: CalibrationRequest) => void;
}) {
  const [engineerId, setEngineerId] = useState(
    request.active_assignment?.engineer?.id ? String(request.active_assignment.engineer.id) : '',
  );
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();
  const engineersQuery = useQuery('engineers:active', () =>
    api.engineers.list({ is_active: true, per_page: 100 }),
  );
  const engineers = engineersQuery.data?.data ?? [];
  const selectDisabled =
    engineersQuery.loading || Boolean(engineersQuery.error) || (engineersQuery.data !== null && engineers.length === 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const numeric = Number(engineerId);
    if (!engineerId || !Number.isInteger(numeric) || numeric <= 0 || !engineers.some((engineer) => engineer.id === numeric)) {
      setErrors({ engineer_id: ['Select an active field engineer.'] });
      return;
    }
    try {
      const updated = await pending.run('assign', () =>
        api.requests.assignEngineer(request.id, { engineer_id: numeric, notes: notes.trim() || null }),
      );
      onDone(updated);
    } catch (error) {
      if (isApiError(error)) setErrors(error.fieldErrors);
      setFormError(getErrorMessage(error, 'The engineer could not be assigned.'));
    }
  };

  const currentEngineer = request.active_assignment?.engineer;

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title={currentEngineer ? 'Reassign field engineer' : 'Assign field engineer'}
      subtitle={`Request ${request.request_number} · ${request.branch?.name ?? 'Branch'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="assign-form" loading={pending.isPending} disabled={selectDisabled}>
            {currentEngineer ? 'Reassign engineer' : 'Assign engineer'}
          </Button>
        </>
      }
    >
      <form id="assign-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        {currentEngineer ? (
          <Alert tone="info">
            Currently assigned to <strong>{currentEngineer.name}</strong>. Choosing the same engineer again is rejected by
            the API.
          </Alert>
        ) : null}
        {engineersQuery.error ? (
          <Alert tone="danger">
            Could not load field engineers.{' '}
            <button type="button" className="link-action" onClick={engineersQuery.reload}>
              Retry
            </button>
          </Alert>
        ) : null}
        {!engineersQuery.loading && !engineersQuery.error && engineersQuery.data !== null && engineers.length === 0 ? (
          <Alert tone="warning">No active field engineers are available to assign.</Alert>
        ) : null}
        <Field
          label="Field engineer"
          htmlFor="assign-engineer"
          required
          error={errors.engineer_id}
          hint="Only active field engineers are listed."
        >
          <SelectInput
            id="assign-engineer"
            value={engineerId}
            invalid={Boolean(errors.engineer_id)}
            disabled={selectDisabled}
            onChange={(event) => {
              setEngineerId(event.target.value);
              if (errors.engineer_id) {
                setErrors((previous) => {
                  const next = { ...previous };
                  delete next.engineer_id;
                  return next;
                });
              }
            }}
          >
            <option value="">{engineersQuery.loading ? 'Loading engineers…' : 'Select an engineer…'}</option>
            {engineers.map((engineer) => (
              <option key={engineer.id} value={engineer.id}>
                {engineer.name}
                {engineer.job_title ? ` — ${engineer.job_title}` : engineer.email ? ` — ${engineer.email}` : ''}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field label="Assignment notes" htmlFor="assign-notes" error={errors.notes} hint="Optional — visible to the engineer on the task.">
          <TextareaInput
            id="assign-notes"
            rows={3}
            maxLength={1000}
            placeholder="Special tools, safety clearance or contact person."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Cancel modal                                                               */
/* -------------------------------------------------------------------------- */

function CancelModal({
  request,
  onClose,
  onDone,
}: {
  request: CalibrationRequest;
  onClose: () => void;
  onDone: (updated: CalibrationRequest) => void;
}) {
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setErrors({ cancellation_reason: ['Please give a reason of at least 3 characters.'] });
      return;
    }
    try {
      const updated = await pending.run('cancel', () => api.requests.cancel(request.id, trimmed));
      onDone(updated);
    } catch (error) {
      if (isApiError(error)) setErrors(error.fieldErrors);
      setFormError(getErrorMessage(error, 'The request could not be cancelled.'));
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title="Cancel calibration request"
      subtitle={`Request ${request.request_number}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Keep request
          </Button>
          <Button type="submit" form="cancel-form" variant="danger" loading={pending.isPending}>
            Cancel request
          </Button>
        </>
      }
    >
      <form id="cancel-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Alert tone="warning">
          Cancelling is permanent for this request. Any scheduled visit is cancelled and the assigned engineer is
          notified. This action cannot be undone.
        </Alert>
        <Field
          label="Cancellation reason"
          htmlFor="cancel-reason"
          required
          error={errors.cancellation_reason ?? errors.reason}
          hint={`${reason.trim().length}/1000 characters — between 3 and 1000 characters.`}
        >
          <TextareaInput
            id="cancel-reason"
            rows={4}
            value={reason}
            invalid={Boolean(errors.cancellation_reason ?? errors.reason)}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this request is being cancelled."
          />
        </Field>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Detail page                                                                */
/* -------------------------------------------------------------------------- */

function findReportForItem(request: CalibrationRequest, equipmentId: number): RequestReportSummary | undefined {
  return [...request.reports].reverse().find((report) => report.equipment_id === equipmentId);
}

function findCertificateForItem(request: CalibrationRequest, equipmentId: number): CertificateSummary | undefined {
  return request.certificates.find((certificate) => certificate.equipment_id === equipmentId);
}

export function RequestDetailPage() {
  const { id } = useParams();
  const requestId = Number(id);
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const isStaff = role !== 'customer';
  const base = baseForRole(role);
  const { state } = useLocation();
  const [modal, setModal] = useState<'schedule' | 'assign' | 'cancel' | null>(state?.assign ? 'assign' : null);
  const [confirmAcknowledge, setConfirmAcknowledge] = useState(false);

  const query = useQuery(
    Number.isFinite(requestId) ? `request:${role}:${user!.id}:${requestId}` : null,
    () => api.requests.get(requestId),
  );
  const acknowledge = usePending();

  const request = query.data;
  const manage = canManageRequests(role);

  const permissions = useMemo(() => {
    if (!request) {
      return { canAcknowledge: false, canSchedule: false, canAssign: false, canCancel: false };
    }
    const canAcknowledge = manage && request.status === 'NEW';
    const canSchedule = manage && SCHEDULABLE_STATUSES.includes(request.status);
    const canAssign = manage && request.status === 'SCHEDULED';
    const canCancel = isStaff
      ? manage && CANCELLABLE_BY_STAFF.includes(request.status)
      : CANCELLABLE_BY_CUSTOMER.includes(request.status);
    return { canAcknowledge, canSchedule, canAssign, canCancel };
  }, [request, manage, isStaff]);

  if (query.loading && !request) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading calibration request…" />
        </Card>
      </div>
    );
  }

  if (query.error && !request) {
    return (
      <div className="page">
        <PageHeader title="Calibration request" back={{ to: `${base}/requests`, label: 'Back to requests' }} />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load this request" />
        </Card>
      </div>
    );
  }

  if (!request) return null;

  const handleAcknowledge = async () => {
    try {
      await acknowledge.run('acknowledge', () => api.requests.acknowledge(request.id));
      toast.success('Request acknowledged and moved to under review.');
      setConfirmAcknowledge(false);
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'The request could not be acknowledged.'));
    }
  };

  const onUpdated = (message: string) => {
    setModal(null);
    toast.success(message);
    query.reload();
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: `${base}/requests`, label: 'Back to requests' }}
        eyebrow="Calibration request"
        title={request.request_number}
        subtitle={
          <span className="inline-badges">
            <RequestStatusBadge status={request.status} />
            <PriorityBadge priority={request.priority} />
            <span className="muted">
              {request.organization?.name ?? 'Unknown customer'} · Created {formatDate(request.created_at)}
            </span>
          </span>
        }
        actions={
          <>
            {permissions.canAcknowledge ? (
              <Button
                icon={<CheckCircle2 size={16} aria-hidden="true" />}
                loading={acknowledge.pending === 'acknowledge'}
                onClick={() => setConfirmAcknowledge(true)}
              >
                Acknowledge request
              </Button>
            ) : null}
            {permissions.canSchedule ? (
              <Button
                variant={permissions.canAcknowledge ? 'secondary' : 'primary'}
                icon={<CalendarClock size={16} aria-hidden="true" />}
                onClick={() => setModal('schedule')}
              >
                {request.appointment ? 'Reschedule visit' : 'Schedule visit'}
              </Button>
            ) : null}
            {permissions.canAssign ? (
              <Button
                variant="secondary"
                icon={<UserCheck size={16} aria-hidden="true" />}
                onClick={() => setModal('assign')}
              >
                {request.active_assignment ? 'Reassign engineer' : 'Assign engineer'}
              </Button>
            ) : null}
            {permissions.canCancel ? (
              <Button variant="ghost" icon={<XCircle size={16} aria-hidden="true" />} onClick={() => setModal('cancel')}>
                Cancel request
              </Button>
            ) : null}
          </>
        }
      />

      {request.status === 'RETURNED_FOR_CORRECTION' ? (
        <Alert tone="warning" title="A report was returned for correction">
          The assigned engineer must revise the report and submit it again before technical review can continue.
        </Alert>
      ) : null}

      {request.status === 'CANCELLED' ? (
        <Alert tone="danger" title="This request was cancelled">
          {request.cancelled_by ? `Cancelled by ${request.cancelled_by.name}` : 'Cancelled'}
          {request.cancelled_at ? ` on ${formatDateTime(request.cancelled_at)}` : ''}. Reason:{' '}
          {request.cancellation_reason ?? 'No reason recorded.'}
        </Alert>
      ) : null}

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh this request" /> : null}

      <div className="detail-layout">
        <div className="detail-layout__main">
          <Card>
            <CardHeader title="Request details" />
            <DetailList
              columns={2}
              items={[
                { label: 'Requested by', value: request.requested_by ? `${request.requested_by.name} (${ROLE_LABELS[request.requested_by.role]})` : '—' },
                { label: 'Priority', value: <PriorityBadge priority={request.priority} /> },
                { label: 'Branch', value: request.branch?.name ?? '—' },
                { label: 'Devices', value: `${request.items_count} ${request.items_count === 1 ? 'device' : 'devices'}` },
                { label: 'Description', value: request.description || <span className="muted">No description provided.</span>, full: true },
              ]}
            />
          </Card>

          <Card>
            <CardHeader
              title="Equipment on this request"
              subtitle="Each device needs its own calibration report before a certificate can be issued."
            />
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Operational status</th>
                    <th>Calibration report</th>
                    <th>Certificate</th>
                  </tr>
                </thead>
                <tbody>
                  {request.items.map((item) => {
                    const equipment = item.equipment;
                    const report = findReportForItem(request, item.equipment_id);
                    const certificate = findCertificateForItem(request, item.equipment_id) ?? report?.certificate ?? undefined;
                    return (
                      <tr key={item.id}>
                        <td>
                          {equipment ? (
                            <>
                              <Link className="link-strong" to={equipmentLink(role, equipment.id)}>
                                {equipment.name}
                              </Link>
                              <div className="cell-sub">
                                {[equipment.manufacturer, equipment.model].filter(Boolean).join(' ') || 'Unknown make/model'}
                              </div>
                              <div className="cell-sub">Serial {equipment.serial_number}</div>
                              {item.notes ? <div className="cell-sub">Note: {item.notes}</div> : null}
                            </>
                          ) : (
                            <span className="muted">Equipment #{item.equipment_id}</span>
                          )}
                        </td>
                        <td>{equipment ? <EquipmentStatusBadge status={equipment.equipment_operational_status} /> : '—'}</td>
                        <td>
                          {report ? (
                            <div className="stack-tight">
                              <ReportStatusBadge status={report.status} />
                              <div className="cell-sub">
                                <ResultBadge result={report.overall_result} />
                                {report.current_version_number ? <span> · v{report.current_version_number}</span> : null}
                              </div>
                              <Link to={reportLink(role, report.id)} className="link-action">
                                {isStaff && report.status === 'DRAFT' ? 'Open draft' : 'View report'}
                              </Link>
                            </div>
                          ) : (
                            <span className="muted">
                              {isStaff ? 'Not created yet' : 'No report published yet'}
                            </span>
                          )}
                        </td>
                        <td>
                          {certificate ? (
                            <div className="stack-tight">
                              <CertificateStatusBadge status={certificate.status} />
                              <Link to={certificateLink(role, certificate.id)} className="link-action">
                                {certificate.certificate_number}
                              </Link>
                            </div>
                          ) : (
                            <span className="muted">Not issued</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {request.certificates.length > 0 ? (
            <Card>
              <CardHeader title="Certificates issued" subtitle="Certificates are issued per device after final approval." />
              <ul className="record-list">
                {request.certificates.map((certificate) => (
                  <li key={certificate.id} className="record-list__item">
                    <div>
                      <div className="cell-strong">{certificate.certificate_number}</div>
                      <div className="cell-sub">
                        {request.items.find((item) => item.equipment_id === certificate.equipment_id)?.equipment?.name ??
                          `Equipment #${certificate.equipment_id}`}{' '}
                        · Issued {formatDate(certificate.issued_at)}
                      </div>
                    </div>
                    <div className="record-list__actions">
                      <CertificateStatusBadge status={certificate.status} />
                      <Link to={certificateLink(role, certificate.id)} className="link-action">
                        View certificate
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Activity timeline" subtitle="Chronological history recorded by the workflow." />
            {request.status === 'NEW' ? (
              <p className="muted">No workflow activity has been recorded beyond submission yet.</p>
            ) : null}
            <RequestTimeline request={request} />
          </Card>
        </div>

        <aside className="detail-layout__side">
          <Card>
            <CardHeader title="Scheduled visit" />
            {request.appointment ? (
              <div className="stack">
                <div className="visit-date">
                  <CalendarClock size={18} aria-hidden="true" />
                  <div>
                    <div className="cell-strong">{formatDate(request.appointment.scheduled_date)}</div>
                    <div className="cell-sub">
                      {formatTimeRange(request.appointment.start_time, request.appointment.end_time)}
                    </div>
                  </div>
                </div>
                <Badge
                  tone={
                    request.appointment.status === 'CANCELLED'
                      ? 'slate'
                      : request.appointment.status === 'COMPLETED'
                        ? 'green'
                        : 'cyan'
                  }
                >
                  {request.appointment.status}
                </Badge>
                {request.appointment.location ? (
                  <div className="icon-text">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{request.appointment.location}</span>
                  </div>
                ) : null}
                {request.appointment.notes ? <p className="muted">{request.appointment.notes}</p> : null}
              </div>
            ) : (
              <p className="muted">
                {request.status === 'NEW'
                  ? 'Acknowledge the request first, then schedule a visit.'
                  : request.status === 'CANCELLED'
                    ? 'No visit was scheduled for this request.'
                    : 'No visit has been scheduled yet.'}
              </p>
            )}
          </Card>

          <Card>
            <CardHeader title="Field engineer" />
            {request.active_assignment?.engineer ? (
              <div className="stack">
                <div className="person">
                  <span className="avatar avatar--teal" aria-hidden="true">
                    {request.active_assignment.engineer.name
                      .split(' ')
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <div>
                    <div className="cell-strong">{request.active_assignment.engineer.name}</div>
                    <div className="cell-sub">{request.active_assignment.engineer.email}</div>
                    {request.active_assignment.engineer.phone ? (
                      <div className="cell-sub">{request.active_assignment.engineer.phone}</div>
                    ) : null}
                  </div>
                </div>
                {request.active_assignment.assigned_at ? (
                  <div className="cell-sub">Assigned {formatDateTime(request.active_assignment.assigned_at)}</div>
                ) : null}
                {request.active_assignment.notes ? <p className="muted">{request.active_assignment.notes}</p> : null}
                {request.work_started_at ? (
                  <Alert tone="info" title="Field work started">
                    Started {formatDateTime(request.work_started_at)}
                  </Alert>
                ) : null}
              </div>
            ) : (
              <p className="muted">
                {request.status === 'SCHEDULED'
                  ? 'No engineer has been assigned yet. Assign one from the actions above.'
                  : 'No engineer is currently assigned.'}
              </p>
            )}
          </Card>

          {isStaff ? (
            <Card>
              <CardHeader title="Customer & branch" />
              <div className="stack">
                <div>
                  <div className="cell-strong">{request.organization?.name ?? '—'}</div>
                  <div className="cell-sub">
                    {request.organization ? `${request.organization.type.replace(/_/g, ' ')}${request.organization.code ? ` · ${request.organization.code}` : ''}` : ''}
                  </div>
                </div>
                <div className="divider" />
                <div>
                  <div className="cell-strong">{request.branch?.name ?? '—'}</div>
                  {request.branch?.address ? <div className="cell-sub">{request.branch.address}</div> : null}
                  <div className="cell-sub">{[request.branch?.city, request.branch?.phone].filter(Boolean).join(' · ')}</div>
                </div>
                <Link to={requestLink(role, request.id)} className="link-action">
                  <FileText size={14} aria-hidden="true" /> This request
                </Link>
              </div>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Need help?" />
              <p className="muted">
                A MedCalibrate coordinator reviews every request. You will receive a notification when the visit is
                scheduled, a report is submitted, or a certificate is issued.
              </p>
            </Card>
          )}
        </aside>
      </div>

      {modal === 'schedule' ? (
        <ScheduleModal
          request={request}
          onClose={() => setModal(null)}
          onDone={(_updated, rescheduled) => onUpdated(rescheduled ? 'Calibration visit rescheduled.' : 'Calibration visit scheduled.')}
        />
      ) : null}

      {modal === 'assign' && permissions.canAssign ? (
        <AssignModal request={request} onClose={() => setModal(null)} onDone={() => onUpdated('Field engineer assigned.')} />
      ) : null}

      {modal === 'cancel' ? (
        <CancelModal request={request} onClose={() => setModal(null)} onDone={() => onUpdated('Calibration request cancelled.')} />
      ) : null}

      <ConfirmDialog
        open={confirmAcknowledge}
        title="Acknowledge this request?"
        description={`Request ${request.request_number} will move from New to Under review so it can be scheduled.`}
        confirmLabel="Acknowledge request"
        loading={acknowledge.pending === 'acknowledge'}
        onConfirm={handleAcknowledge}
        onClose={() => setConfirmAcknowledge(false)}
      />
    </div>
  );
}
