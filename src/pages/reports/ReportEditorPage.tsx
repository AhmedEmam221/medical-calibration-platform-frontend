import { DEMO_MODE } from '../../config';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarClock, Info, Plus, RotateCcw, Save, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { ApiError, api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type {
  CalibrationReport,
  MeasurementInput,
  ReportContentPayload,
  ReportResult,
  StandardUsed,
} from '../../types/api';
import { REPORT_RESULTS } from '../../types/api';
import { REPORT_RESULT_META } from '../../utils/status';
import { addMonths, formatDate, validationToday } from '../../utils/format';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  PageHeader,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/ui';
import { ReportStatusBadge } from '../../components/domain';

/* -------------------------------------------------------------------------- */
/* Form model                                                                 */
/* -------------------------------------------------------------------------- */

interface MeasurementRow {
  key: string;
  parameter_name: string;
  unit: string;
  reference_value: string;
  measured_value: string;
  tolerance_min: string;
  tolerance_max: string;
  remarks: string;
}

interface StandardRow {
  key: string;
  name: string;
  certificate_number: string;
  valid_until: string;
}

interface FormState {
  calibration_date: string;
  next_due_date: string;
  overall_result: ReportResult;
  summary: string;
  temperature: string;
  humidity: string;
  measurements: MeasurementRow[];
  standards: StandardRow[];
}

type RowIssues = Record<string, string>;

const REPORTABLE_REQUEST_STATUSES = [
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'TECHNICAL_REVIEW',
  'TECHNICALLY_APPROVED',
  'RETURNED_FOR_CORRECTION',
];

let rowSequence = 0;
function nextRowKey(prefix: string): string {
  rowSequence += 1;
  return `${prefix}-${rowSequence}`;
}

function blankMeasurement(): MeasurementRow {
  return {
    key: nextRowKey('m'),
    parameter_name: '',
    unit: '',
    reference_value: '',
    measured_value: '',
    tolerance_min: '',
    tolerance_max: '',
    remarks: '',
  };
}

function blankStandard(): StandardRow {
  return { key: nextRowKey('s'), name: '', certificate_number: '', valid_until: '' };
}

function emptyForm(calibrationDate = validationToday(), nextDue = ''): FormState {
  return {
    calibration_date: calibrationDate,
    next_due_date: nextDue,
    overall_result: 'PASS',
    summary: '',
    temperature: '',
    humidity: '',
    measurements: [blankMeasurement()],
    standards: [blankStandard()],
  };
}

function stringOrEmpty(value: number | string | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function formFromReport(report: CalibrationReport): FormState {
  const version = report.current_version;
  if (!version) return emptyForm();
  return {
    calibration_date: version.calibration_date ?? '',
    next_due_date: version.next_due_date ?? '',
    overall_result: version.overall_result ?? 'PASS',
    summary: version.summary ?? '',
    temperature: stringOrEmpty(version.environmental_conditions?.temperature_c),
    humidity: stringOrEmpty(version.environmental_conditions?.humidity_percent),
    measurements:
      version.measurements.length > 0
        ? version.measurements.map((measurement) => ({
            key: nextRowKey('m'),
            parameter_name: measurement.parameter_name,
            unit: measurement.unit ?? '',
            reference_value: stringOrEmpty(measurement.reference_value),
            measured_value: stringOrEmpty(measurement.measured_value),
            tolerance_min: stringOrEmpty(measurement.tolerance_min),
            tolerance_max: stringOrEmpty(measurement.tolerance_max),
            remarks: measurement.remarks ?? '',
          }))
        : [blankMeasurement()],
    standards:
      version.standards_used && version.standards_used.length > 0
        ? version.standards_used.map((standard) => ({
            key: nextRowKey('s'),
            name: standard.name,
            certificate_number: standard.certificate_number ?? '',
            valid_until: standard.valid_until ?? '',
          }))
        : [blankStandard()],
  };
}

function isMeasurementTouched(row: MeasurementRow): boolean {
  return [
    row.parameter_name,
    row.unit,
    row.reference_value,
    row.measured_value,
    row.tolerance_min,
    row.tolerance_max,
    row.remarks,
  ].some((value) => value.trim() !== '');
}

function isStandardTouched(row: StandardRow): boolean {
  return [row.name, row.certificate_number, row.valid_until].some((value) => value.trim() !== '');
}

function newIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `submit-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function buildContent(form: FormState): ReportContentPayload {
  const measurements: MeasurementInput[] = form.measurements.filter(isMeasurementTouched).map((row) => ({
    parameter_name: row.parameter_name.trim(),
    unit: row.unit.trim() || null,
    reference_value: row.reference_value.trim() === '' ? null : Number(row.reference_value),
    measured_value: Number(row.measured_value),
    tolerance_min: row.tolerance_min.trim() === '' ? null : Number(row.tolerance_min),
    tolerance_max: row.tolerance_max.trim() === '' ? null : Number(row.tolerance_max),
    remarks: row.remarks.trim() || null,
  }));

  const standards: StandardUsed[] = form.standards.filter(isStandardTouched).map((row) => ({
    name: row.name.trim(),
    certificate_number: row.certificate_number.trim() || null,
    valid_until: row.valid_until || null,
  }));

  const hasEnvironment = form.temperature.trim() !== '' || form.humidity.trim() !== '';

  return {
    calibration_date: form.calibration_date,
    next_due_date: form.next_due_date,
    overall_result: form.overall_result,
    summary: form.summary.trim(),
    environmental_conditions: hasEnvironment
      ? {
          temperature_c: form.temperature.trim() === '' ? null : Number(form.temperature),
          humidity_percent: form.humidity.trim() === '' ? null : Number(form.humidity),
        }
      : null,
    standards_used: standards,
    measurements,
  };
}

function validateForm(form: FormState): {
  top: Record<string, string[]>;
  measurements: Record<string, RowIssues>;
  standards: Record<string, RowIssues>;
} {
  const top: Record<string, string[]> = {};
  const measurementErrors: Record<string, RowIssues> = {};
  const standardErrors: Record<string, RowIssues> = {};
  const today = validationToday();

  if (!form.calibration_date) top.calibration_date = ['Calibration date is required.'];
  else if (form.calibration_date > today) top.calibration_date = ['Calibration date cannot be in the future.'];

  if (!form.next_due_date) top.next_due_date = ['Next due date is required.'];
  else if (form.calibration_date && form.next_due_date <= form.calibration_date) {
    top.next_due_date = ['Next due date must be after the calibration date.'];
  }

  const summary = form.summary.trim();
  if (summary.length < 5) top.summary = ['Summary must be at least 5 characters.'];
  else if (summary.length > 5000) top.summary = ['Summary may not be longer than 5000 characters.'];

  if (form.temperature.trim() !== '' && !Number.isFinite(Number(form.temperature))) {
    top['environmental_conditions.temperature_c'] = ['Enter a number or leave this blank.'];
  }
  if (form.humidity.trim() !== '' && !Number.isFinite(Number(form.humidity))) {
    top['environmental_conditions.humidity_percent'] = ['Enter a number or leave this blank.'];
  }

  const touchedStandards = form.standards.filter(isStandardTouched);
  if (touchedStandards.length > 20) top.standards_used = ['A report may list at most 20 reference standards.'];
  for (const row of touchedStandards) {
    const issues: RowIssues = {};
    if (!row.name.trim()) issues.name = 'Standard name is required.';
    if (row.valid_until && !/^\d{4}-\d{2}-\d{2}$/.test(row.valid_until)) issues.valid_until = 'Use a valid date.';
    if (Object.keys(issues).length > 0) standardErrors[row.key] = issues;
  }

  const touchedMeasurements = form.measurements.filter(isMeasurementTouched);
  if (touchedMeasurements.length === 0) {
    top.measurements = ['Add at least one measurement with a parameter name and measured value.'];
  } else if (touchedMeasurements.length > 200) {
    top.measurements = ['A report may contain at most 200 measurements.'];
  }

  const optionalNumber = (value: string): string | null => {
    if (value.trim() === '') return null;
    return Number.isFinite(Number(value)) ? null : 'Enter a number or leave blank.';
  };

  for (const row of touchedMeasurements) {
    const issues: RowIssues = {};
    if (!row.parameter_name.trim()) issues.parameter_name = 'Parameter name is required.';
    if (row.measured_value.trim() === '') issues.measured_value = 'Measured value is required.';
    else if (!Number.isFinite(Number(row.measured_value))) issues.measured_value = 'Enter a number.';
    const refIssue = optionalNumber(row.reference_value);
    if (refIssue) issues.reference_value = refIssue;
    const minIssue = optionalNumber(row.tolerance_min);
    if (minIssue) issues.tolerance_min = minIssue;
    const maxIssue = optionalNumber(row.tolerance_max);
    if (maxIssue) issues.tolerance_max = maxIssue;
    if (
      !minIssue &&
      !maxIssue &&
      row.tolerance_min.trim() !== '' &&
      row.tolerance_max.trim() !== '' &&
      Number(row.tolerance_min) > Number(row.tolerance_max)
    ) {
      issues.tolerance_max = 'Maximum must be greater than or equal to minimum.';
    }
    if (Object.keys(issues).length > 0) measurementErrors[row.key] = issues;
  }

  return { top, measurements: measurementErrors, standards: standardErrors };
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export function ReportEditorPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const pending = usePending();

  const createMode = !id;
  const reportId = Number(id);
  const requestId = Number(searchParams.get('request_id'));
  const equipmentId = Number(searchParams.get('equipment_id'));
  const validCreateIds =
    Number.isInteger(requestId) && requestId > 0 && Number.isInteger(equipmentId) && equipmentId > 0;

  const [savedReport, setSavedReport] = useState<CalibrationReport | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm());
  const [formReady, setFormReady] = useState(false);
  const [topErrors, setTopErrors] = useState<Record<string, string[]>>({});
  const [measurementErrors, setMeasurementErrors] = useState<Record<string, RowIssues>>({});
  const [standardErrors, setStandardErrors] = useState<Record<string, RowIssues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const initializedRef = useRef(false);
  const [idempotencyKey] = useState(() => newIdempotencyKey());

  const editQuery = useQuery(
    !createMode && Number.isInteger(reportId) && reportId > 0 ? `report-editor:${user!.id}:${reportId}` : null,
    () => api.reports.get(reportId),
  );
  const createQuery = useQuery(
    createMode && validCreateIds ? `report-editor:request:${user!.id}:${requestId}` : null,
    () => api.requests.get(requestId),
  );

  const effectiveReport = savedReport ?? editQuery.data;

  // Reset local editor state when the edited report changes.
  useEffect(() => {
    initializedRef.current = false;
    setSavedReport(null);
    setFormReady(false);
    setTopErrors({});
    setMeasurementErrors({});
    setStandardErrors({});
    setFormError(null);
    setStale(false);
  }, [reportId, createMode]);

  // Populate the form once from the server data (or from the request's equipment for new reports).
  useEffect(() => {
    if (initializedRef.current) return;
    if (!createMode) {
      if (editQuery.loading || !editQuery.data || editQuery.data.id !== reportId) return;
      setForm(formFromReport(editQuery.data));
      initializedRef.current = true;
      setFormReady(true);
      return;
    }
    if (createQuery.loading || !createQuery.data) return;
    const item = createQuery.data.items.find((entry) => entry.equipment_id === equipmentId);
    const calibrationDate = validationToday();
    const interval = item?.equipment?.calibration_interval_months ?? 12;
    setForm(emptyForm(calibrationDate, addMonths(calibrationDate, interval)));
    initializedRef.current = true;
    setFormReady(true);
  }, [createMode, editQuery.data, editQuery.loading, createQuery.data, createQuery.loading, reportId, equipmentId]);

  const filteredMeasurements = useMemo(() => form.measurements.filter(isMeasurementTouched), [form.measurements]);
  const filteredStandards = useMemo(() => form.standards.filter(isStandardTouched), [form.standards]);

  const clearErrors = () => {
    setTopErrors({});
    setMeasurementErrors({});
    setStandardErrors({});
    setFormError(null);
    setStale(false);
  };

  const reloadLatest = () => {
    clearErrors();
    initializedRef.current = false;
    setFormReady(false);
    setSavedReport(null);
    editQuery.reload();
  };

  const applyServerErrors = (error: ApiError) => {
    const top: Record<string, string[]> = {};
    const mErr: Record<string, RowIssues> = {};
    const sErr: Record<string, RowIssues> = {};
    for (const [path, messages] of Object.entries(error.fieldErrors)) {
      const measurementMatch = /^measurements\.(\d+)\.([a-z_]+)$/.exec(path);
      if (measurementMatch) {
        const row = filteredMeasurements[Number(measurementMatch[1])];
        if (row) {
          mErr[row.key] = { ...(mErr[row.key] ?? {}), [measurementMatch[2]]: messages.join(' ') };
          continue;
        }
      }
      const standardMatch = /^standards_used\.(\d+)\.([a-z_]+)$/.exec(path);
      if (standardMatch) {
        const row = filteredStandards[Number(standardMatch[1])];
        if (row) {
          sErr[row.key] = { ...(sErr[row.key] ?? {}), [standardMatch[2]]: messages.join(' ') };
          continue;
        }
      }
      top[path] = messages;
    }
    setTopErrors(top);
    setMeasurementErrors(mErr);
    setStandardErrors(sErr);
  };

  const validateOrNull = (): ReportContentPayload | null => {
    const result = validateForm(form);
    setTopErrors(result.top);
    setMeasurementErrors(result.measurements);
    setStandardErrors(result.standards);
    setStale(false);
    if (
      Object.keys(result.top).length > 0 ||
      Object.keys(result.measurements).length > 0 ||
      Object.keys(result.standards).length > 0
    ) {
      setFormError('Please fix the highlighted fields before continuing.');
      return null;
    }
    setFormError(null);
    return buildContent(form);
  };

  const handleError = (error: unknown, fallbackMessage: string) => {
    if (isApiError(error)) {
      if (error.code === 'STALE_WRITE') {
        setStale(true);
        setFormError(error.message);
      } else {
        applyServerErrors(error);
        setFormError(error.message || fallbackMessage);
      }
    } else {
      setFormError(getErrorMessage(error, fallbackMessage));
    }
  };

  const handleSaveDraft = async () => {
    const content = validateOrNull();
    if (!content) return;
    if (createMode) {
      if (!validCreateIds) return;
      try {
        const created = await pending.run('save', () =>
          api.reports.create(requestId, { equipment_id: equipmentId, ...content }),
        );
        toast.success('Draft report created. You can now review the content and submit it.');
        navigate(`/admin/reports/${created.id}/edit`, { replace: true });
      } catch (error) {
        handleError(error, 'The draft report could not be created.');
      }
      return;
    }
    if (!effectiveReport) return;
    try {
      const updated = await pending.run('save', () =>
        api.reports.updateDraft(reportId, { ...content, expected_updated_at: effectiveReport.updated_at }),
      );
      setSavedReport(updated);
      toast.success('Draft saved.');
    } catch (error) {
      handleError(error, 'The draft could not be saved.');
    }
  };

  const handleSubmitForReview = async () => {
    if (!effectiveReport) return;
    const content = validateOrNull();
    if (!content) return;
    try {
      const result = await pending.run('submit', async () => {
        // Always persist the draft first: returned reports require a fresh revision before resubmission.
        const updated = await api.reports.updateDraft(reportId, {
          ...content,
          expected_updated_at: effectiveReport.updated_at,
        });
        setSavedReport(updated);
        return api.reports.submit(reportId, {
          idempotency_key: idempotencyKey,
          expected_updated_at: updated.updated_at,
        });
      });
      toast.success(
        result.replayed
          ? 'This submission was already recorded earlier (idempotent replay).'
          : 'Report submitted for technical review.',
      );
      navigate(`/admin/reports/${reportId}`);
    } catch (error) {
      handleError(error, 'The report could not be submitted.');
    }
  };

  /* ------------------------------- Create guards ------------------------------ */

  if (createMode) {
    if (!validCreateIds) {
      return (
        <div className="page">
          <PageHeader title="New calibration report" back={{ to: '/admin/tasks', label: 'Back to tasks' }} />
          <Card>
            <EmptyState
              title="Choose a task and device first"
              description="Reports are created from a field task, one report per device. Open a task and choose “Create report” next to the device."
              action={
                <LinkButton to="/admin/tasks" size="md">
                  Go to field tasks
                </LinkButton>
              }
            />
          </Card>
        </div>
      );
    }
    if (createQuery.loading && !createQuery.data) {
      return (
        <div className="page">
          <Card>
            <LoadingState label="Preparing the report editor…" />
          </Card>
        </div>
      );
    }
    if (createQuery.error && !createQuery.data) {
      return (
        <div className="page">
          <PageHeader title="New calibration report" back={{ to: '/admin/tasks', label: 'Back to tasks' }} />
          <Card>
            <ErrorState error={createQuery.error} onRetry={createQuery.reload} title="Could not load the task" />
          </Card>
        </div>
      );
    }
    const request = createQuery.data;
    if (!request) return null;
    const item = request.items.find((entry) => entry.equipment_id === equipmentId);
    const existing = request.reports.find((report) => report.equipment_id === equipmentId);
    if (!item || !item.equipment) {
      return (
        <div className="page">
          <PageHeader
            title="New calibration report"
            back={{ to: `/admin/tasks/${request.id}`, label: `Back to ${request.request_number}` }}
          />
          <Card>
            <EmptyState
              title="This device is not part of the request"
              description="Return to the task and choose one of its devices to create a report."
              action={
                <LinkButton to={`/admin/tasks/${request.id}`} size="md">
                  Back to task
                </LinkButton>
              }
            />
          </Card>
        </div>
      );
    }
    if (existing) {
      return (
        <div className="page">
          <PageHeader
            title="New calibration report"
            back={{ to: `/admin/tasks/${request.id}`, label: `Back to ${request.request_number}` }}
          />
          <Card>
            <EmptyState
              title="A report already exists for this device"
              description={`Report #${existing.id} is currently ${existing.status.replace(/_/g, ' ').toLowerCase()}. Open it to continue working on it.`}
              action={
                <LinkButton to={`/admin/reports/${existing.id}`} size="md">
                  Open existing report
                </LinkButton>
              }
            />
          </Card>
        </div>
      );
    }
    if (!REPORTABLE_REQUEST_STATUSES.includes(request.status)) {
      return (
        <div className="page">
          <PageHeader
            title="New calibration report"
            back={{ to: `/admin/tasks/${request.id}`, label: `Back to ${request.request_number}` }}
          />
          <Alert tone="warning" title="Field work has not started yet">
            Reports can only be created after the engineer starts the task (request status In progress or later). Current
            status: {request.status.replace(/_/g, ' ').toLowerCase()}.
          </Alert>
          <Card>
            <EmptyState
              title="Start the task first"
              description="Open the task and start the visit, then create the calibration report."
              action={
                <LinkButton to={`/admin/tasks/${request.id}`} size="md">
                  Open task
                </LinkButton>
              }
            />
          </Card>
        </div>
      );
    }
    if (!formReady) {
      return (
        <div className="page">
          <PageHeader title="New calibration report" back={{ to: `/admin/tasks/${request.id}`, label: `Back to ${request.request_number}` }} />
          <Card>
            <LoadingState label="Preparing the report editor…" />
          </Card>
        </div>
      );
    }
    return (
      <EditorView
        mode="create"
        form={form}
        setForm={setForm}
        filteredMeasurements={filteredMeasurements}
        topErrors={topErrors}
        measurementErrors={measurementErrors}
        standardErrors={standardErrors}
        formError={formError}
        stale={stale}
        pendingLabel={pending.pending}
        title="New calibration report"
        back={{ to: `/admin/tasks/${request.id}`, label: `Back to ${request.request_number}` }}
        subtitle={`${item.equipment.name} · ${request.request_number}`}
        report={null}
        equipmentName={item.equipment.name}
        onBack={() => navigate(`/admin/tasks/${request.id}`)}
        onSave={handleSaveDraft}
        onSubmit={handleSubmitForReview}
        onReload={reloadLatest}
        onClearErrors={clearErrors}
      />
    );
  }

  /* --------------------------------- Edit mode -------------------------------- */

  if (editQuery.loading && !effectiveReport) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading the report editor…" />
        </Card>
      </div>
    );
  }
  if (editQuery.error && !effectiveReport) {
    return (
      <div className="page">
        <PageHeader title="Edit calibration report" back={{ to: '/admin/reports', label: 'Back to reports' }} />
        <Card>
          <ErrorState error={editQuery.error} onRetry={editQuery.reload} title="Could not load this report" />
        </Card>
      </div>
    );
  }
  if (!effectiveReport) return null;
  if (!effectiveReport.permissions.can_edit) {
    return (
      <div className="page">
        <PageHeader
          title={`Report R-${effectiveReport.id}`}
          back={{ to: `/admin/reports/${effectiveReport.id}`, label: 'Back to report' }}
        />
        <Alert tone="warning" title="This report cannot be edited right now">
          {effectiveReport.status === 'DRAFT' || effectiveReport.status === 'RETURNED_FOR_CORRECTION'
            ? 'Only the field engineer who authored this report can edit its draft.'
            : `Reports in ${effectiveReport.status.replace(/_/g, ' ').toLowerCase()} status are locked and can no longer be edited.`}
        </Alert>
        <LinkButton to={`/admin/reports/${effectiveReport.id}`} variant="secondary" size="md">
          View report
        </LinkButton>
      </div>
    );
  }
  if (!formReady) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Preparing the report editor…" />
        </Card>
      </div>
    );
  }

  const returnedReview = [...effectiveReport.reviews].reverse().find((review) => review.decision === 'RETURNED');

  return (
    <EditorView
      mode="edit"
      form={form}
      setForm={setForm}
      filteredMeasurements={filteredMeasurements}
      topErrors={topErrors}
      measurementErrors={measurementErrors}
      standardErrors={standardErrors}
      formError={formError}
      stale={stale}
      pendingLabel={pending.pending}
      title={effectiveReport.status === 'RETURNED_FOR_CORRECTION' ? `Revise returned report R-${effectiveReport.id}` : `Edit draft report R-${effectiveReport.id}`}
      back={{ to: `/admin/reports/${effectiveReport.id}`, label: 'Back to report' }}
      subtitle={`${effectiveReport.equipment?.name ?? `Equipment #${effectiveReport.equipment_id}`} · ${effectiveReport.request?.request_number ?? `Request #${effectiveReport.calibration_request_id}`}`}
      report={effectiveReport}
      equipmentName={effectiveReport.equipment?.name ?? `Equipment #${effectiveReport.equipment_id}`}
      returnedComments={effectiveReport.status === 'RETURNED_FOR_CORRECTION' ? returnedReview?.comments ?? null : null}
      onBack={() => navigate(`/admin/reports/${effectiveReport.id}`)}
      onSave={handleSaveDraft}
      onSubmit={handleSubmitForReview}
      onReload={reloadLatest}
      onClearErrors={clearErrors}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Editor view                                                                */
/* -------------------------------------------------------------------------- */

interface EditorViewProps {
  mode: 'create' | 'edit';
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  filteredMeasurements: MeasurementRow[];
  topErrors: Record<string, string[]>;
  measurementErrors: Record<string, RowIssues>;
  standardErrors: Record<string, RowIssues>;
  formError: string | null;
  stale: boolean;
  pendingLabel: string | null;
  title: string;
  subtitle: string;
  back: { to: string; label: string };
  report: CalibrationReport | null;
  equipmentName: string;
  returnedComments?: string | null;
  onBack: () => void;
  onSave: () => void;
  onSubmit: () => void;
  onReload: () => void;
  onClearErrors: () => void;
}

function MiniField({
  label,
  error,
  children,
  className = '',
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`mini-field ${error ? 'mini-field--invalid' : ''} ${className}`}>
      <span className="mini-field__label">{label}</span>
      {children}
      {error ? (
        <span className="mini-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function EditorView({
  mode,
  form,
  setForm,
  filteredMeasurements,
  topErrors,
  measurementErrors,
  standardErrors,
  formError,
  stale,
  pendingLabel,
  title,
  subtitle,
  back,
  report,
  equipmentName,
  returnedComments,
  onBack,
  onSave,
  onSubmit,
  onReload,
  onClearErrors,
}: EditorViewProps) {
  const saving = pendingLabel === 'save';
  const submitting = pendingLabel === 'submit';
  const busy = saving || submitting;

  const setTop = (patch: Partial<FormState>) => {
    onClearErrors();
    setForm((current) => ({ ...current, ...patch }));
  };

  const updateMeasurement = (key: string, field: keyof MeasurementRow, value: string) => {
    onClearErrors();
    setForm((current) => ({
      ...current,
      measurements: current.measurements.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    }));
  };

  const updateStandard = (key: string, field: keyof StandardRow, value: string) => {
    onClearErrors();
    setForm((current) => ({
      ...current,
      standards: current.standards.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    }));
  };

  const addMeasurement = () => {
    setForm((current) => ({ ...current, measurements: [...current.measurements, blankMeasurement()] }));
  };

  const removeMeasurement = (key: string) => {
    setForm((current) => {
      const remaining = current.measurements.filter((row) => row.key !== key);
      return { ...current, measurements: remaining.length > 0 ? remaining : [blankMeasurement()] };
    });
  };

  const addStandard = () => {
    setForm((current) => ({ ...current, standards: [...current.standards, blankStandard()] }));
  };

  const removeStandard = (key: string) => {
    setForm((current) => {
      const remaining = current.standards.filter((row) => row.key !== key);
      return { ...current, standards: remaining.length > 0 ? remaining : [blankStandard()] };
    });
  };

  return (
    <div className="page">
      <PageHeader
        back={back}
        eyebrow={mode === 'create' ? 'New calibration report' : 'Calibration report editor'}
        title={title}
        subtitle={
          <span className="inline-badges">
            {report ? <ReportStatusBadge status={report.status} /> : null}
            <span className="muted">{subtitle}</span>
          </span>
        }
      />

      {returnedComments ? (
        <Alert tone="warning" title="Reviewer comments from the returned report">
          <p>{returnedComments}</p>
          <p className="muted">
            Revise the content below, save the draft, then submit the new version for technical review.
          </p>
        </Alert>
      ) : null}

      {mode === 'create' ? (
        <Alert tone="info" title="You are creating a draft report">
          Creating the report saves it as a draft for {equipmentName}. You can keep editing and submit it for technical
          review on the next screen. One report is required for each device on a request.
        </Alert>
      ) : null}

      {formError ? (
        <Alert
          tone="danger"
          title={stale ? 'The report changed on the server' : 'The report was not saved'}
          action={
            stale ? (
              <Button variant="secondary" size="sm" icon={<RotateCcw size={15} aria-hidden="true" />} onClick={onReload}>
                Reload latest
              </Button>
            ) : undefined
          }
        >
          {formError}
          {stale ? ' Your unsaved edits will be replaced if you reload.' : ''}
        </Alert>
      ) : null}

      <div className="editor-layout">
        <div className="editor-layout__main">
          <Card>
            <CardHeader title="Calibration details" subtitle="Dates and overall outcome recorded for this calibration." />
            <div className="form-grid">
              <Field
                label="Calibration date"
                htmlFor="report-calibration-date"
                required
                error={topErrors.calibration_date}
                hint={DEMO_MODE ? 'Cannot be in the future.' : 'Use today or earlier in UTC.'}
              >
                <TextInput
                  id="report-calibration-date"
                  type="date"
                  max={validationToday()}
                  value={form.calibration_date}
                  invalid={Boolean(topErrors.calibration_date)}
                  onChange={(event) => setTop({ calibration_date: event.target.value })}
                />
              </Field>
              <Field
                label="Next calibration due date"
                htmlFor="report-next-due"
                required
                error={topErrors.next_due_date}
                hint="Must be after the calibration date."
              >
                <TextInput
                  id="report-next-due"
                  type="date"
                  min={form.calibration_date || undefined}
                  value={form.next_due_date}
                  invalid={Boolean(topErrors.next_due_date)}
                  onChange={(event) => setTop({ next_due_date: event.target.value })}
                />
              </Field>
              <Field label="Overall result" htmlFor="report-overall-result" required error={topErrors.overall_result}>
                <SelectInput
                  id="report-overall-result"
                  value={form.overall_result}
                  onChange={(event) => setTop({ overall_result: event.target.value as ReportResult })}
                >
                  {REPORT_RESULTS.map((result) => (
                    <option key={result} value={result}>
                      {REPORT_RESULT_META[result].label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field
                label="Summary"
                htmlFor="report-summary"
                required
                error={topErrors.summary}
                hint={`${form.summary.trim().length}/5000 characters — at least 5 characters. Describe what was tested and the outcome.`}
                className="field--full"
              >
                <TextareaInput
                  id="report-summary"
                  rows={5}
                  value={form.summary}
                  invalid={Boolean(topErrors.summary)}
                  onChange={(event) => setTop({ summary: event.target.value })}
                  placeholder="Summarise the calibration checks performed, reference standards used and any findings."
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Reference standards"
              subtitle="Optional. List the calibrated instruments or standards used during this calibration (up to 20)."
            />
            {topErrors.standards_used ? (
              <div className="field__error" role="alert">
                {topErrors.standards_used.join(' ')}
              </div>
            ) : null}
            <div className="standards-list">
              {form.standards.map((row, index) => {
                const issues = standardErrors[row.key] ?? {};
                return (
                  <div key={row.key} className="standards-row">
                    <MiniField label={`Standard ${index + 1} name`} error={issues.name} className="mini-field--grow">
                      <TextInput
                        value={row.name}
                        invalid={Boolean(issues.name)}
                        onChange={(event) => updateStandard(row.key, 'name', event.target.value)}
                        placeholder="e.g. Fluke Biomedical ESA620 Analyzer"
                      />
                    </MiniField>
                    <MiniField label="Certificate number" error={issues.certificate_number}>
                      <TextInput
                        value={row.certificate_number}
                        invalid={Boolean(issues.certificate_number)}
                        onChange={(event) => updateStandard(row.key, 'certificate_number', event.target.value)}
                        placeholder="e.g. STD-ESA620-2026-014"
                      />
                    </MiniField>
                    <MiniField label="Valid until" error={issues.valid_until}>
                      <TextInput
                        type="date"
                        value={row.valid_until}
                        invalid={Boolean(issues.valid_until)}
                        onChange={(event) => updateStandard(row.key, 'valid_until', event.target.value)}
                      />
                    </MiniField>
                    <button
                      type="button"
                      className="icon-btn icon-btn--danger"
                      aria-label={`Remove standard ${index + 1}`}
                      onClick={() => removeStandard(row.key)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
            <Button variant="secondary" size="sm" icon={<Plus size={15} aria-hidden="true" />} onClick={addStandard}>
              Add reference standard
            </Button>
          </Card>

          <Card>
            <CardHeader
              title="Measurements"
              subtitle="Record each tested parameter with its measured value. Add a tolerance range to have pass/fail rated automatically (if both bounds are given)."
              action={
                <Button variant="secondary" size="sm" icon={<Plus size={15} aria-hidden="true" />} onClick={addMeasurement}>
                  Add measurement
                </Button>
              }
            />
            {topErrors.measurements ? (
              <div className="field__error" role="alert">
                {topErrors.measurements.join(' ')}
              </div>
            ) : null}
            <div className="measurements-list">
              {form.measurements.map((row, index) => {
                const issues = measurementErrors[row.key] ?? {};
                return (
                  <fieldset key={row.key} className="measurement-row">
                    <legend className="measurement-row__legend">Measurement {index + 1}</legend>
                    <div className="measurement-row__grid">
                      <MiniField label="Parameter name *" error={issues.parameter_name} className="measurement-row__parameter">
                        <TextInput
                          value={row.parameter_name}
                          invalid={Boolean(issues.parameter_name)}
                          onChange={(event) => updateMeasurement(row.key, 'parameter_name', event.target.value)}
                          placeholder="e.g. Energy delivery (200 J setting)"
                        />
                      </MiniField>
                      <MiniField label="Unit" error={issues.unit}>
                        <TextInput
                          value={row.unit}
                          invalid={Boolean(issues.unit)}
                          onChange={(event) => updateMeasurement(row.key, 'unit', event.target.value)}
                          placeholder="e.g. J"
                        />
                      </MiniField>
                      <MiniField label="Reference value" error={issues.reference_value}>
                        <TextInput
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={row.reference_value}
                          invalid={Boolean(issues.reference_value)}
                          onChange={(event) => updateMeasurement(row.key, 'reference_value', event.target.value)}
                          placeholder="—"
                        />
                      </MiniField>
                      <MiniField label="Measured value *" error={issues.measured_value}>
                        <TextInput
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={row.measured_value}
                          invalid={Boolean(issues.measured_value)}
                          onChange={(event) => updateMeasurement(row.key, 'measured_value', event.target.value)}
                          placeholder="e.g. 197.5"
                        />
                      </MiniField>
                      <MiniField label="Tolerance min" error={issues.tolerance_min}>
                        <TextInput
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={row.tolerance_min}
                          invalid={Boolean(issues.tolerance_min)}
                          onChange={(event) => updateMeasurement(row.key, 'tolerance_min', event.target.value)}
                          placeholder="Optional"
                        />
                      </MiniField>
                      <MiniField label="Tolerance max" error={issues.tolerance_max}>
                        <TextInput
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={row.tolerance_max}
                          invalid={Boolean(issues.tolerance_max)}
                          onChange={(event) => updateMeasurement(row.key, 'tolerance_max', event.target.value)}
                          placeholder="Optional"
                        />
                      </MiniField>
                      <MiniField label="Remarks" error={issues.remarks} className="measurement-row__remarks">
                        <TextInput
                          value={row.remarks}
                          invalid={Boolean(issues.remarks)}
                          onChange={(event) => updateMeasurement(row.key, 'remarks', event.target.value)}
                          placeholder="Optional observation or out-of-tolerance note"
                        />
                      </MiniField>
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger measurement-row__remove"
                        aria-label={`Remove measurement ${index + 1}`}
                        onClick={() => removeMeasurement(row.key)}
                        disabled={form.measurements.length === 1}
                        title={form.measurements.length === 1 ? 'At least one measurement row is required' : 'Remove measurement'}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </fieldset>
                );
              })}
            </div>
            <p className="muted card-note">
              {filteredMeasurements.length} measurement{filteredMeasurements.length === 1 ? '' : 's'} ready to save. Fully
              blank rows are ignored.
            </p>
          </Card>

          <Card>
            <CardHeader
              title="Environmental conditions"
              subtitle="Optional. Record the temperature and humidity at the time of calibration."
            />
            <div className="form-grid form-grid--three">
              <Field label="Temperature (°C)" htmlFor="report-temperature" error={topErrors['environmental_conditions.temperature_c']}>
                <TextInput
                  id="report-temperature"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={form.temperature}
                  invalid={Boolean(topErrors['environmental_conditions.temperature_c'])}
                  onChange={(event) => setTop({ temperature: event.target.value })}
                  placeholder="e.g. 22.5"
                />
              </Field>
              <Field label="Humidity (%RH)" htmlFor="report-humidity" error={topErrors['environmental_conditions.humidity_percent']}>
                <TextInput
                  id="report-humidity"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={form.humidity}
                  invalid={Boolean(topErrors['environmental_conditions.humidity_percent'])}
                  onChange={(event) => setTop({ humidity: event.target.value })}
                  placeholder="e.g. 45"
                />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="editor-layout__side">
          <Card className="summary-card">
            <CardHeader title="Save & submit" />
            <ul className="guideline-list">
              <li>Calibration date cannot be in the future and the next due date must be later.</li>
              <li>At least one measurement with a parameter name and measured value is required.</li>
              <li>When both tolerance bounds are set, the minimum cannot exceed the maximum.</li>
              <li>Submitting sends the report to technical review. After that it is locked until approved or returned.</li>
            </ul>
            {returnedComments ? (
              <Alert tone="warning">
                This is a returned report: saving creates a new draft revision before it can be resubmitted.
              </Alert>
            ) : null}
            {mode === 'edit' ? (
              <div className="form-actions form-actions--stack">
                <Button
                  variant="secondary"
                  size="lg"
                  block
                  icon={<Save size={16} aria-hidden="true" />}
                  loading={saving}
                  disabled={busy}
                  onClick={onSave}
                >
                  {saving ? 'Saving draft…' : 'Save draft'}
                </Button>
                <Button
                  size="lg"
                  block
                  icon={<Send size={16} aria-hidden="true" />}
                  loading={submitting}
                  disabled={busy}
                  onClick={onSubmit}
                >
                  {submitting ? 'Submitting…' : 'Save & submit for review'}
                </Button>
                <Button variant="ghost" block disabled={busy} onClick={onBack}>
                  Back to report
                </Button>
              </div>
            ) : (
              <div className="form-actions form-actions--stack">
                <Button
                  size="lg"
                  block
                  icon={<Save size={16} aria-hidden="true" />}
                  loading={saving}
                  disabled={busy}
                  onClick={onSave}
                >
                  {saving ? 'Creating draft…' : 'Create draft report'}
                </Button>
                <Button variant="ghost" block disabled={busy} onClick={onBack}>
                  Cancel
                </Button>
              </div>
            )}
            <p className="summary-note">
              <Info size={14} aria-hidden="true" /> Only the engineer who authored the report can save drafts or submit
              it for review.
            </p>
          </Card>

          <Card>
            <CardHeader title="Report context" />
            <div className="stack-tight">
              <div className="icon-text">
                <CalendarClock size={15} aria-hidden="true" />
                <span>{equipmentName}</span>
              </div>
              {report?.request ? (
                <Link to={`/admin/requests/${report.request.id}`} className="link-action">
                  {report.request.request_number}
                </Link>
              ) : null}
              {report ? (
                <span className="muted">
                  Submissions so far: {report.submission_count}. Version {report.current_version?.version_number ?? '—'} is
                  current.
                </span>
              ) : null}
              <span className="muted">
                Suggested next due date is based on the equipment calibration interval ({formatDate(form.next_due_date)}).
              </span>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
