import { allPages } from '../../utils/planner';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarClock, CheckCircle2, Send } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { CalibrationRequestPayload, Priority } from '../../types/api';
import { PRIORITIES } from '../../types/api';
import { PRIORITY_META } from '../../utils/status';
import { formatDate } from '../../utils/format';
import { baseForRole, requestLink } from '../../utils/links';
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
} from '../../components/ui';
import { EquipmentStatusBadge } from '../../components/domain';

export function RequestFormPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const role = user!.role;
  const isStaff = role !== 'customer';
  const base = baseForRole(role);

  const [organizationId, setOrganizationId] = useState('');
  const { state } = useLocation();
  const prefill = isStaff ? null : state;
  const [branchId, setBranchId] = useState(String(prefill?.branch ?? ''));
  const [selectedIds, setSelectedIds] = useState<number[]>(prefill?.equipment ? [prefill.equipment] : []);
  const [priority, setPriority] = useState<Priority>('NORMAL');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const orgs = useQuery(isStaff ? 'request-form:customer-orgs' : null, () =>
    api.organizations.list({ type: 'customer', per_page: 100 }),
  );

  const branches = useQuery(
    isStaff ? (organizationId ? `request-form:branches:${organizationId}` : null) : 'request-form:branches:own',
    () =>
      allPages(page => api.branches.list({ page,
        organization_id: isStaff ? Number(organizationId) : undefined,
        is_active: true,
        per_page: 100,
      })),
  );

  // Default to the only branch when there is no choice to make.
  useEffect(() => {
    const list = branches.data;
    if (!list) return;
    if (list.length === 1) {
      setBranchId(String(list[0].id));
    } else if (branchId && !list.some((branch) => String(branch.id) === branchId)) {
      setBranchId('');
      setSelectedIds([]);
    }
  }, [branches.data, branchId]);

  const branchOptions = useMemo(() => branches.data ?? [], [branches.data]);

  const equipment = useQuery(
    branchId ? `request-form:equipment:${branchId}` : null,
    () => allPages(page => api.equipment.list({ branch_id: Number(branchId), per_page: 100, page })),
  );

  // Drop selections that are no longer part of the selected branch.
  useEffect(() => {
    const list = equipment.data;
    if (!list) return;
    setSelectedIds((current) => current.filter((id) => list.some((item) => item.id === id && item.equipment_operational_status !== 'retired')));
  }, [equipment.data]);

  const toggleEquipment = (id: number) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  };

  const handleOrgChange = (value: string) => {
    setOrganizationId(value);
    setBranchId('');
    setSelectedIds([]);
    setFieldErrors({});
  };

  const handleBranchChange = (value: string) => {
    setBranchId(value);
    setSelectedIds([]);
    setFieldErrors({});
  };

  const equipmentFieldError =
    fieldErrors.equipment_ids ?? Object.entries(fieldErrors).find(([key]) => key.startsWith('equipment_ids.'))?.[1];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const clientErrors: Record<string, string[]> = {};
    if (isStaff && !organizationId) clientErrors.organization_id = ['Select the customer organization.'];
    if (!branchId) clientErrors.branch_id = ['Select the branch where the equipment is located.'];
    const validSelection = selectedIds.every(id => equipment.data?.some(item =>
      item.id === id && item.equipment_operational_status !== 'retired' && item.branch_id === Number(branchId),
    ));
    if (!selectedIds.length || !validSelection) clientErrors.equipment_ids = ['Select at least one device to calibrate.'];
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    const payload: CalibrationRequestPayload = {
      branch_id: Number(branchId),
      priority,
      description: description.trim() ? description.trim() : null,
      equipment_ids: selectedIds,
      ...(isStaff ? { organization_id: Number(organizationId) } : {}),
    };

    setSubmitting(true);
    try {
      const created = await api.requests.create(payload);
      toast.success(`Calibration request ${created.request_number} submitted.`);
      navigate(requestLink(role, created.id));
    } catch (error) {
      if (isApiError(error)) {
        setFieldErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const branchError = fieldErrors.branch_id ?? fieldErrors.branch;
  const orgError = fieldErrors.organization_id;
  const descriptionError = fieldErrors.description;
  const priorityError = fieldErrors.priority;

  return (
    <div className="page">
      <PageHeader
        title="New calibration request"
        subtitle={
          isStaff
            ? 'Create a calibration request on behalf of a customer. Pick a branch, then choose the devices to include.'
            : 'Choose where the equipment is located and which devices need calibration. Our team will review and schedule a visit.'
        }
        back={{ to: `${base}/requests`, label: 'Back to requests' }}
      />

      {formError ? (
        <Alert tone="danger" title="Request not submitted">
          {formError}
        </Alert>
      ) : null}

      <form className="request-form" onSubmit={handleSubmit} noValidate>
        <div className="request-form__main">
          <Card>
            <CardHeader
              title={isStaff ? '1. Customer & location' : '1. Location'}
              subtitle={
                isStaff
                  ? 'Only customer organizations can own calibration requests.'
                  : `Requesting for ${user?.organization?.name ?? 'your organization'}.`
              }
            />
            <div className="form-grid">
              {isStaff ? (
                <Field label="Customer organization" htmlFor="req-org" required error={orgError}>
                  {orgs.loading ? (
                    <LoadingState label="Loading customers…" />
                  ) : orgs.error ? (
                    <ErrorState error={orgs.error} onRetry={orgs.reload} />
                  ) : (
                    <SelectInput
                      id="req-org"
                      value={organizationId}
                      invalid={Boolean(orgError)}
                      onChange={(event) => handleOrgChange(event.target.value)}
                    >
                      <option value="">Select a customer…</option>
                      {(orgs.data?.data ?? []).map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                          {org.code ? ` (${org.code})` : ''}
                        </option>
                      ))}
                    </SelectInput>
                  )}
                </Field>
              ) : null}

              <Field
                label="Branch"
                htmlFor="req-branch"
                required
                error={branchError}
                hint={isStaff && !organizationId ? 'Select a customer first.' : undefined}
              >
                <SelectInput
                  id="req-branch"
                  value={branchId}
                  invalid={Boolean(branchError)}
                  disabled={isStaff && !organizationId}
                  onChange={(event) => handleBranchChange(event.target.value)}
                >
                  <option value="">{branches.loading ? 'Loading branches…' : 'Select a branch…'}</option>
                  {branchOptions.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                      {branch.city ? ` — ${branch.city}` : ''}
                    </option>
                  ))}
                </SelectInput>
                {branches.error ? (
                  <div className="field__error">
                    Could not load branches.{' '}
                    <button type="button" className="link-action" onClick={branches.reload}>
                      Retry
                    </button>
                  </div>
                ) : null}
                {branches.data && branchOptions.length === 0 && !branches.loading ? (
                  <div className="field__hint">No active branches are available for this customer.</div>
                ) : null}
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="2. Equipment to calibrate"
              subtitle="Select every device that should be covered by this request. Retired devices cannot be submitted."
              action={
                selectedIds.length > 0 ? (
                  <span className="pill pill--teal">
                    <CheckCircle2 size={14} aria-hidden="true" /> {selectedIds.length} selected
                  </span>
                ) : undefined
              }
            />
            {!branchId ? (
              <EmptyState
                title="Select a branch first"
                description="Devices are listed from the branch you choose so the visit can be planned at the right location."
              />
            ) : equipment.loading && !equipment.data ? (
              <LoadingState label="Loading equipment…" />
            ) : equipment.error && !equipment.data ? (
              <ErrorState error={equipment.error} onRetry={equipment.reload} title="Could not load equipment" />
            ) : !equipment.data?.length ? (
              <EmptyState
                title="No equipment at this branch"
                description="Ask your MedCalibrate coordinator to register the devices for this branch first."
              />
            ) : (
              <div className="equipment-picker" role="group" aria-label="Equipment to calibrate">
                {equipment.data.map((item) => {
                  const retired = item.equipment_operational_status === 'retired';
                  const checked = selectedIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={`equipment-option ${checked ? 'is-selected' : ''} ${retired ? 'is-disabled' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={retired}
                        onChange={() => toggleEquipment(item.id)}
                      />
                      <span className="equipment-option__body">
                        <span className="equipment-option__top">
                          <span className="equipment-option__name">{item.name}</span>
                          <EquipmentStatusBadge status={item.equipment_operational_status} />
                        </span>
                        <span className="equipment-option__meta">
                          {[item.manufacturer, item.model].filter(Boolean).join(' ') || 'Unknown make/model'} · Serial{' '}
                          {item.serial_number}
                        </span>
                        <span className="equipment-option__meta">
                          <CalendarClock size={13} aria-hidden="true" /> Next due {formatDate(item.next_calibration_due_date)}
                          {item.is_calibration_overdue ? <span className="text-danger"> · Overdue</span> : null}
                          {retired ? ' · Retired devices cannot be requested' : ''}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {equipmentFieldError ? (
              <div className="field__error" role="alert">
                {equipmentFieldError.join(' ')}
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="3. Request details" subtitle="Help the operations team prioritise and plan the visit." />
            <div className="form-grid">
              <Field label="Priority" htmlFor="req-priority" error={priorityError}>
                <SelectInput
                  id="req-priority"
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as Priority)}
                >
                  {PRIORITIES.map((item) => (
                    <option key={item} value={item}>
                      {PRIORITY_META[item].label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field
                label="Description"
                htmlFor="req-description"
                error={descriptionError}
                hint={`Optional — ${description.length}/2000 characters. Mention access requirements, deadlines or known faults.`}
                className="field--full"
              >
                <TextareaInput
                  id="req-description"
                  rows={4}
                  maxLength={2000}
                  placeholder="e.g. Annual preventive calibration for the ICU monitors ahead of the accreditation audit."
                  value={description}
                  invalid={Boolean(descriptionError)}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="request-form__side">
          <Card className="summary-card">
            <CardHeader title="Request summary" />
            <dl className="summary-list">
              <div>
                <dt>Customer</dt>
                <dd>
                  {isStaff
                    ? (orgs.data?.data.find((org) => String(org.id) === organizationId)?.name ?? 'Not selected')
                    : (user?.organization?.name ?? '—')}
                </dd>
              </div>
              <div>
                <dt>Branch</dt>
                <dd>{branchOptions.find((branch) => String(branch.id) === branchId)?.name ?? 'Not selected'}</dd>
              </div>
              <div>
                <dt>Devices</dt>
                <dd>{selectedIds.length === 0 ? 'None selected' : `${selectedIds.length} device${selectedIds.length === 1 ? '' : 's'}`}</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{PRIORITY_META[priority].label}</dd>
              </div>
            </dl>
            <Alert tone="info">
              Every request starts in <strong>New</strong> status. Operations will acknowledge it, schedule a visit and
              assign a field engineer.
            </Alert>
            <div className="form-actions form-actions--stack">
              <Button type="submit" size="lg" block loading={submitting} icon={<Send size={16} aria-hidden="true" />}>
                {submitting ? 'Submitting…' : 'Submit calibration request'}
              </Button>
              <LinkButton to={`${base}/requests`} variant="ghost" block>
                Cancel
              </LinkButton>
            </div>
            {selectedIds.length === 0 ? (
              <p className="summary-note">
                <AlertCircle size={14} aria-hidden="true" /> Choose at least one device before submitting.
              </p>
            ) : null}
          </Card>
        </aside>
      </form>
      <p className="muted page-note">
        Need different equipment? <Link to={`${base}/equipment`}>Browse your equipment list</Link>.
      </p>
    </div>
  );
}
