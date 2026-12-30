import type { ReactNode } from 'react';
import {
  Award,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileText,
  PenLine,
  PlayCircle,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  CalibrationRequest,
  CalibrationStatus,
  Certificate,
  CertificateStatus,
  EquipmentStatus,
  Priority,
  ReportMeasurement,
  ReportResult,
  ReportStatus,
} from '../types/api';
import {
  CALIBRATION_STATUS_META,
  CERTIFICATE_STATUS_META,
  EQUIPMENT_STATUS_META,
  PRIORITY_META,
  REPORT_RESULT_META,
  REPORT_STATUS_META,
  type BadgeTone,
} from '../utils/status';
import { formatDate, formatDateTime, formatNumber, formatTimeRange } from '../utils/format';
import { Badge, DemoModeBadge } from './ui';

/* -------------------------------------------------------------------------- */
/* Status badges                                                              */
/* -------------------------------------------------------------------------- */

export function RequestStatusBadge({ status }: { status: CalibrationStatus }) {
  const meta = CALIBRATION_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const meta = REPORT_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function EquipmentStatusBadge({ status }: { status: EquipmentStatus }) {
  const meta = EQUIPMENT_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function ResultBadge({ result }: { result: ReportResult | null | undefined }) {
  if (!result) return <Badge tone="neutral">Not set</Badge>;
  const meta = REPORT_RESULT_META[result];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function CertificateStatusBadge({ status }: { status: CertificateStatus }) {
  const meta = CERTIFICATE_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/* -------------------------------------------------------------------------- */
/* Request timeline                                                           */
/* -------------------------------------------------------------------------- */

export interface TimelineEvent {
  key: string;
  title: string;
  description?: string;
  timestamp: string | null;
  tone: BadgeTone;
  icon: ReactNode;
}

const TIMELINE_TONES = new Set<BadgeTone>(['blue', 'teal', 'green', 'amber', 'orange', 'red', 'slate', 'violet', 'indigo', 'cyan']);

function timelineToneFromBadge(tone: BadgeTone): BadgeTone {
  return TIMELINE_TONES.has(tone) ? tone : 'neutral';
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildRequestTimeline(request: CalibrationRequest): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const equipmentName = (equipmentId: number) =>
    request.items.find((item) => item.equipment_id === equipmentId)?.equipment?.name ?? `Equipment #${equipmentId}`;

  events.push({
    key: 'created',
    title: 'Request submitted',
    description: request.requested_by ? `Submitted by ${request.requested_by.name}.` : undefined,
    timestamp: request.created_at,
    tone: 'blue',
    icon: <FileText size={15} aria-hidden="true" />,
  });

  if (request.acknowledged_at) {
    events.push({
      key: 'acknowledged',
      title: 'Acknowledged for review',
      description: request.acknowledged_by ? `Reviewed by ${request.acknowledged_by.name}.` : undefined,
      timestamp: request.acknowledged_at,
      tone: 'indigo',
      icon: <ClipboardCheck size={15} aria-hidden="true" />,
    });
  }

  if (request.appointment) {
    const appointment = request.appointment;
    events.push({
      key: 'scheduled',
      title: appointment.status === 'CANCELLED' ? 'Scheduled visit cancelled' : 'Visit scheduled',
      description: [
        formatDate(appointment.scheduled_date),
        formatTimeRange(appointment.start_time, appointment.end_time),
        appointment.location,
      ]
        .filter(Boolean)
        .join(' · '),
      timestamp: request.updated_at,
      tone: appointment.status === 'CANCELLED' ? 'slate' : 'cyan',
      icon: <CalendarClock size={15} aria-hidden="true" />,
    });
  }

  if (request.active_assignment) {
    events.push({
      key: 'assigned',
      title: 'Field engineer assigned',
      description: request.active_assignment.engineer
        ? `${request.active_assignment.engineer.name}${request.active_assignment.notes ? ` — ${request.active_assignment.notes}` : ''}`
        : undefined,
      timestamp: request.active_assignment.assigned_at,
      tone: 'blue',
      icon: <Wrench size={15} aria-hidden="true" />,
    });
  }

  if (request.work_started_at) {
    events.push({
      key: 'work-started',
      title: 'Field work started',
      description: request.active_assignment?.engineer
        ? `${request.active_assignment.engineer.name} started the calibration visit.`
        : undefined,
      timestamp: request.work_started_at,
      tone: 'amber',
      icon: <PlayCircle size={15} aria-hidden="true" />,
    });
  }

  for (const report of request.reports) {
    const equipment = equipmentName(report.equipment_id);
    const meta = REPORT_STATUS_META[report.status];
    const titleByStatus: Record<ReportStatus, string> = {
      DRAFT: `Draft report in progress — ${equipment}`,
      SUBMITTED: `Report submitted for technical review — ${equipment}`,
      UNDER_TECHNICAL_REVIEW: `Technical review in progress — ${equipment}`,
      RETURNED_FOR_CORRECTION: `Report returned for correction — ${equipment}`,
      TECHNICALLY_APPROVED: `Technically approved, awaiting final approval — ${equipment}`,
      FINAL_APPROVED: `Final approval granted — ${equipment}`,
      CERTIFICATE_ISSUED: `Certificate issued — ${equipment}`,
    };
    let icon: ReactNode = <FileText size={15} aria-hidden="true" />;
    if (report.status === 'DRAFT') icon = <PenLine size={15} aria-hidden="true" />;
    if (report.status === 'SUBMITTED' || report.status === 'UNDER_TECHNICAL_REVIEW') icon = <FileCheck2 size={15} aria-hidden="true" />;
    if (report.status === 'TECHNICALLY_APPROVED') icon = <ShieldCheck size={15} aria-hidden="true" />;
    if (report.status === 'RETURNED_FOR_CORRECTION') icon = <XCircle size={15} aria-hidden="true" />;
    if (report.status === 'FINAL_APPROVED' || report.status === 'CERTIFICATE_ISSUED') icon = <Award size={15} aria-hidden="true" />;

    const details: string[] = [];
    if (report.overall_result) details.push(`Overall result: ${REPORT_RESULT_META[report.overall_result].label}`);
    if (report.current_version_number) details.push(`Version ${report.current_version_number}`);
    events.push({
      key: `report-${report.id}-${report.status}`,
      title: titleByStatus[report.status],
      description: details.join(' · ') || `Engineer #${report.engineer_id}`,
      timestamp: report.updated_at,
      tone: timelineToneFromBadge(meta.tone),
      icon,
    });
  }

  for (const certificate of request.certificates) {
    events.push({
      key: `certificate-${certificate.id}`,
      title: `Certificate ${certificate.certificate_number} issued`,
      description: equipmentName(certificate.equipment_id),
      timestamp: certificate.issued_at,
      tone: certificate.status === 'REVOKED' ? 'red' : 'green',
      icon: <Award size={15} aria-hidden="true" />,
    });
  }

  if (request.cancelled_at) {
    events.push({
      key: 'cancelled',
      title: 'Request cancelled',
      description: [
        request.cancelled_by ? `Cancelled by ${request.cancelled_by.name}.` : null,
        request.cancellation_reason ? `Reason: ${request.cancellation_reason}` : null,
      ]
        .filter(Boolean)
        .join(' '),
      timestamp: request.cancelled_at,
      tone: 'red',
      icon: <XCircle size={15} aria-hidden="true" />,
    });
  }

  // Chronological order, keeping the insertion order for entries without a timestamp.
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => {
      const aTime = a.event.timestamp ? Date.parse(a.event.timestamp) : Number.NaN;
      const bTime = b.event.timestamp ? Date.parse(b.event.timestamp) : Number.NaN;
      if (Number.isNaN(aTime) || Number.isNaN(bTime)) return a.index - b.index;
      return aTime - bTime || a.index - b.index;
    })
    .map(({ event }) => event);
}

export function RequestTimeline({ request }: { request: CalibrationRequest }) {
  const events = buildRequestTimeline(request);
  return (
    <ol className="timeline">
      {events.map((event, index) => (
        <li key={event.key} className="timeline__item">
          <div className={`timeline__marker timeline__marker--${event.tone}`} aria-hidden="true">
            {event.icon}
          </div>
          {index < events.length - 1 ? <div className="timeline__line" aria-hidden="true" /> : null}
          <div className="timeline__content">
            <div className="timeline__title">{event.title}</div>
            {event.description ? <div className="timeline__description">{event.description}</div> : null}
            {event.timestamp ? <div className="timeline__time">{formatDateTime(event.timestamp)}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* -------------------------------------------------------------------------- */
/* Report content                                                             */
/* -------------------------------------------------------------------------- */

export function MeasurementTable({ measurements }: { measurements: ReportMeasurement[] }) {
  if (measurements.length === 0) {
    return <p className="muted">No measurements have been recorded yet.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="data-table data-table--compact">
        <thead>
          <tr>
            <th>#</th>
            <th>Parameter</th>
            <th className="num">Reference</th>
            <th className="num">Measured</th>
            <th className="num">Deviation</th>
            <th>Tolerance</th>
            <th>Result</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {measurements.map((measurement, index) => (
            <tr key={measurement.id ?? index}>
              <td className="muted">{index + 1}</td>
              <td>
                <div className="cell-strong">{measurement.parameter_name}</div>
                {measurement.unit ? <div className="cell-sub">{measurement.unit}</div> : null}
              </td>
              <td className="num">{formatNumber(measurement.reference_value)}</td>
              <td className="num cell-strong">{formatNumber(measurement.measured_value)}</td>
              <td className="num">{formatNumber(measurement.deviation)}</td>
              <td>
                {measurement.tolerance_min === null && measurement.tolerance_max === null
                  ? '—'
                  : `${formatNumber(measurement.tolerance_min)} – ${formatNumber(measurement.tolerance_max)}`}
              </td>
              <td>
                {measurement.passed === null ? (
                  <Badge tone="neutral">Not rated</Badge>
                ) : measurement.passed ? (
                  <Badge tone="green">Pass</Badge>
                ) : (
                  <Badge tone="red">Fail</Badge>
                )}
              </td>
              <td>{measurement.remarks || <span className="muted">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Certificate preview                                                        */
/* -------------------------------------------------------------------------- */

export function CertificatePreview({
  certificate,
  actions,
  footerNote,
}: {
  certificate: Certificate;
  actions?: ReactNode;
  footerNote?: ReactNode;
}) {
  const equipment = certificate.equipment;
  return (
    <div className="certificate">
      <div className="certificate__ribbon">
        <span>Certificate preview</span>
        <DemoModeBadge />
      </div>
      <div className="certificate__head">
        <div>
          <div className="certificate__brand">MedCalibrate</div>
          <h2 className="certificate__title">Calibration Certificate</h2>
          <div className="certificate__number">{certificate.certificate_number}</div>
        </div>
        <div className="certificate__status">
          <CertificateStatusBadge status={certificate.status} />
        </div>
      </div>

      <div className="certificate__verify">
        <div>
          <div className="certificate__label">Verification code</div>
          <div className="certificate__code">{certificate.verification_code}</div>
        </div>
        <p className="certificate__verify-note">
          Shown for record matching only. The API does not expose a public verification endpoint, so no QR code or
          online verification link is generated.
        </p>
      </div>

      <div className="certificate__grid">
        <div>
          <span className="certificate__label">Issued to</span>
          <strong>{certificate.organization?.name ?? '—'}</strong>
        </div>
        <div>
          <span className="certificate__label">Issued on</span>
          <strong>{formatDate(certificate.issued_at)}</strong>
        </div>
        <div>
          <span className="certificate__label">Equipment</span>
          <strong>{equipment?.name ?? '—'}</strong>
          <span className="certificate__sub">{[equipment?.manufacturer, equipment?.model].filter(Boolean).join(' ') || '—'}</span>
        </div>
        <div>
          <span className="certificate__label">Serial number</span>
          <strong>{equipment?.serial_number ?? '—'}</strong>
          <span className="certificate__sub">{equipment?.asset_tag ? `Asset tag ${equipment.asset_tag}` : 'No asset tag'}</span>
        </div>
        <div>
          <span className="certificate__label">Calibration request</span>
          <strong>{certificate.request?.request_number ?? `#${certificate.calibration_request_id}`}</strong>
          <span className="certificate__sub">Report #{certificate.calibration_report_id}</span>
        </div>
        <div>
          <span className="certificate__label">Final approval by</span>
          <strong>{certificate.issued_by?.name ?? '—'}</strong>
          <span className="certificate__sub">{certificate.issued_by?.role.replace(/_/g, ' ') ?? ''}</span>
        </div>
      </div>

      {certificate.status === 'REVOKED' ? (
        <div className="certificate__revoked">
          <strong>Revoked {formatDate(certificate.revoked_at)}.</strong> {certificate.revocation_reason ?? 'No reason recorded.'}
        </div>
      ) : null}

      {actions ? <div className="certificate__actions">{actions}</div> : null}

      <div className="certificate__foot">
        {footerNote ?? (
          <span>
            This is a system-generated record preview. It documents the calibration workflow outcome recorded in the
            platform and is not a substitute for any accreditation or legal certification process.
          </span>
        )}
      </div>
    </div>
  );
}
