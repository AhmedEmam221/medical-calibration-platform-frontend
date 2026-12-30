import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { EquipmentPayload, EquipmentStatus } from '../../types/api';
import { EQUIPMENT_STATUSES, STAFF_ROLES } from '../../types/api';
import { EQUIPMENT_STATUS_META } from '../../utils/status';
import { formatDate, validationToday } from '../../utils/format';
import { canManageCatalog } from '../../utils/links';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  PageHeader,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/ui';

interface EquipmentFormState {
  organization_id: string;
  branch_id: string;
  category_id: string;
  name: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  asset_tag: string;
  calibration_interval_months: string;
  last_calibration_date: string;
  next_calibration_due_date: string;
  equipment_operational_status: EquipmentStatus;
  notes: string;
}

const emptyState: EquipmentFormState = {
  organization_id: '',
  branch_id: '',
  category_id: '',
  name: '',
  manufacturer: '',
  model: '',
  serial_number: '',
  asset_tag: '',
  calibration_interval_months: '12',
  last_calibration_date: '',
  next_calibration_due_date: '',
  equipment_operational_status: 'operational',
  notes: '',
};

export function EquipmentFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const canManage = canManageCatalog(role);
  const editingId = id ? Number(id) : null;
  const editing = editingId !== null;

  const [form, setForm] = useState<EquipmentFormState>(() => ({
    ...emptyState,
    organization_id: searchParams.get('organization_id') ?? '',
    branch_id: searchParams.get('branch_id') ?? '',
  }));
  const [initialized, setInitialized] = useState(!editing);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const equipmentQuery = useQuery(
    editing && canManage && editingId && Number.isFinite(editingId) ? `equipment-edit:${editingId}` : null,
    () => api.equipment.get(editingId as number),
  );
  const organizationsQuery = useQuery(
    canManage ? 'equipment-form:orgs' : null,
    () => api.organizations.list({ type: 'customer', per_page: 100 }),
  );
  const categoriesQuery = useQuery(
    canManage ? 'equipment-form:categories' : null,
    () => api.categories.list({ per_page: 100 }),
  );
  const branchesQuery = useQuery(
    canManage && form.organization_id ? `equipment-form:branches:${form.organization_id}` : null,
    () => api.branches.list({ organization_id: Number(form.organization_id), per_page: 100 }),
  );

  useEffect(() => {
    if (!editing || initialized || !equipmentQuery.data) return;
    const equipment = equipmentQuery.data;
    setForm({
      organization_id: String(equipment.organization_id),
      branch_id: String(equipment.branch_id),
      category_id: String(equipment.category_id),
      name: equipment.name,
      manufacturer: equipment.manufacturer ?? '',
      model: equipment.model ?? '',
      serial_number: equipment.serial_number,
      asset_tag: equipment.asset_tag ?? '',
      calibration_interval_months: String(equipment.calibration_interval_months),
      last_calibration_date: equipment.last_calibration_date ?? '',
      next_calibration_due_date: equipment.next_calibration_due_date ?? '',
      equipment_operational_status: equipment.equipment_operational_status,
      notes: equipment.notes ?? '',
    });
    setInitialized(true);
  }, [editing, initialized, equipmentQuery.data]);

  const organizations = organizationsQuery.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];
  const branches = useMemo(() => branchesQuery.data?.data ?? [], [branchesQuery.data]);
  const editingEquipment = equipmentQuery.data;

  const set = <K extends keyof EquipmentFormState>(key: K, value: EquipmentFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key as string]) return current;
      const next = { ...current };
      delete next[key as string];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const clientErrors: Record<string, string[]> = {};
    if (!editing && !form.organization_id) clientErrors.organization_id = ['Select the customer organization.'];
    if (!form.branch_id) clientErrors.branch_id = ['Select the branch where this device is located.'];
    if (!form.category_id) clientErrors.category_id = ['Select an equipment category.'];
    if (!form.name.trim()) clientErrors.name = ['Equipment name is required.'];
    if (!form.serial_number.trim()) clientErrors.serial_number = ['Serial number is required.'];
    const interval = Number(form.calibration_interval_months);
    if (!Number.isInteger(interval) || interval < 1 || interval > 120) {
      clientErrors.calibration_interval_months = ['Enter a whole number of months between 1 and 120.'];
    }
    if (form.last_calibration_date && form.last_calibration_date > validationToday()) {
      clientErrors.last_calibration_date = ['Last calibration date cannot be in the future.'];
    }
    if (
      form.last_calibration_date &&
      form.next_calibration_due_date &&
      form.next_calibration_due_date < form.last_calibration_date
    ) {
      clientErrors.next_calibration_due_date = ['Next due date must be on or after the last calibration date.'];
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setFormError('Please fix the highlighted fields.');
      return;
    }

    const payload: EquipmentPayload = {
      branch_id: Number(form.branch_id),
      category_id: Number(form.category_id),
      name: form.name.trim(),
      manufacturer: form.manufacturer.trim() || null,
      model: form.model.trim() || null,
      serial_number: form.serial_number.trim(),
      asset_tag: form.asset_tag.trim() || null,
      calibration_interval_months: interval,
      last_calibration_date: form.last_calibration_date || null,
      next_calibration_due_date: form.next_calibration_due_date || null,
      equipment_operational_status: form.equipment_operational_status,
      notes: form.notes.trim() || null,
      ...(editing ? {} : { organization_id: Number(form.organization_id) }),
    };

    setSubmitting(true);
    try {
      const saved = editing
        ? await api.equipment.update(editingId as number, payload)
        : await api.equipment.create(payload);
      toast.success(editing ? `Equipment “${saved.name}” updated.` : `Equipment “${saved.name}” registered.`);
      navigate(`/admin/equipment/${saved.id}`);
    } catch (error) {
      if (isApiError(error)) {
        setErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'The equipment could not be saved.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canManage || !STAFF_ROLES.includes(role)) {
    return (
      <div className="page">
        <PageHeader title="Equipment" back={{ to: '/admin/equipment', label: 'Back to equipment' }} />
        <Alert tone="warning" title="You do not have permission to manage equipment">
          Only administrators and customer service / operations staff can register or edit equipment.
        </Alert>
      </div>
    );
  }

  if (editing && equipmentQuery.loading && !editingEquipment) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading equipment…" />
        </Card>
      </div>
    );
  }
  if (editing && equipmentQuery.error && !editingEquipment) {
    return (
      <div className="page">
        <PageHeader title="Edit equipment" back={{ to: '/admin/equipment', label: 'Back to equipment' }} />
        <Card>
          <ErrorState error={equipmentQuery.error} onRetry={equipmentQuery.reload} title="Could not load this equipment" />
        </Card>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        back={
          editing
            ? { to: `/admin/equipment/${editingId}`, label: 'Back to equipment' }
            : { to: '/admin/equipment', label: 'Back to equipment' }
        }
        eyebrow={editing ? 'Edit equipment' : 'Register equipment'}
        title={editing ? form.name || 'Edit equipment' : 'New medical device'}
        subtitle={
          editing
            ? `Update details for ${editingEquipment?.name ?? 'this device'}. Organization ownership cannot be changed after registration.`
            : 'Register a device under a customer branch. Customers can then include it in calibration requests.'
        }
      />

      {formError ? (
        <Alert tone="danger" title="Equipment not saved">
          {formError}
        </Alert>
      ) : null}

      <form className="request-form" onSubmit={handleSubmit} noValidate>
        <div className="request-form__main">
          <Card>
            <CardHeader
              title="Ownership & location"
              subtitle={
                editing
                  ? 'The owning customer is fixed. You can move the device to another branch of the same organization.'
                  : 'Choose the customer organization first, then the branch where the device is kept.'
              }
            />
            <div className="form-grid">
              <Field label="Customer organization" htmlFor="equipment-org" required error={errors.organization_id}>
                <SelectInput
                  id="equipment-org"
                  value={form.organization_id}
                  disabled={editing || organizationsQuery.loading}
                  invalid={Boolean(errors.organization_id)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, organization_id: value, branch_id: '' }));
                    setErrors((current) => {
                      const next = { ...current };
                      delete next.organization_id;
                      delete next.branch_id;
                      return next;
                    });
                  }}
                >
                  <option value="">{organizationsQuery.loading ? 'Loading customers…' : 'Select a customer…'}</option>
                  {organizations.map((organization) => (
                    <option key={organization.id} value={organization.id}>
                      {organization.name}
                      {organization.code ? ` (${organization.code})` : ''}
                    </option>
                  ))}
                </SelectInput>
                {organizationsQuery.error ? (
                  <div className="field__error">
                    Could not load customers.{' '}
                    <button type="button" className="link-action link-action--button" onClick={organizationsQuery.reload}>
                      Retry
                    </button>
                  </div>
                ) : null}
              </Field>
              <Field
                label="Branch"
                htmlFor="equipment-branch"
                required
                error={errors.branch_id}
                hint={!form.organization_id ? 'Select a customer organization first.' : undefined}
              >
                <SelectInput
                  id="equipment-branch"
                  value={form.branch_id}
                  disabled={!form.organization_id || branchesQuery.loading}
                  invalid={Boolean(errors.branch_id)}
                  onChange={(event) => set('branch_id', event.target.value)}
                >
                  <option value="">
                    {branchesQuery.loading ? 'Loading branches…' : 'Select a branch…'}
                  </option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                      {branch.city ? ` — ${branch.city}` : ''}
                    </option>
                  ))}
                </SelectInput>
                {form.organization_id && branchesQuery.data && branches.length === 0 ? (
                  <div className="field__hint">
                    This organization has no branches yet.{' '}
                    <Link to={`/admin/customers/${form.organization_id}`}>Add a branch first</Link>.
                  </div>
                ) : null}
              </Field>
              <Field label="Category" htmlFor="equipment-category" required error={errors.category_id}>
                <SelectInput
                  id="equipment-category"
                  value={form.category_id}
                  disabled={categoriesQuery.loading}
                  invalid={Boolean(errors.category_id)}
                  onChange={(event) => set('category_id', event.target.value)}
                >
                  <option value="">{categoriesQuery.loading ? 'Loading categories…' : 'Select a category…'}</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Operational status" htmlFor="equipment-status" error={errors.equipment_operational_status}>
                <SelectInput
                  id="equipment-status"
                  value={form.equipment_operational_status}
                  invalid={Boolean(errors.equipment_operational_status)}
                  onChange={(event) => set('equipment_operational_status', event.target.value as EquipmentStatus)}
                >
                  {EQUIPMENT_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {EQUIPMENT_STATUS_META[item].label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Device details" subtitle="Identifying information shown on requests, reports and certificates." />
            <div className="form-grid">
              <Field label="Equipment name" htmlFor="equipment-name" required error={errors.name} className="field--full">
                <TextInput
                  id="equipment-name"
                  value={form.name}
                  invalid={Boolean(errors.name)}
                  onChange={(event) => set('name', event.target.value)}
                  placeholder="e.g. ICU Ventilator — Bed 4"
                />
              </Field>
              <Field label="Manufacturer" htmlFor="equipment-manufacturer" error={errors.manufacturer}>
                <TextInput
                  id="equipment-manufacturer"
                  value={form.manufacturer}
                  invalid={Boolean(errors.manufacturer)}
                  onChange={(event) => set('manufacturer', event.target.value)}
                  placeholder="e.g. Dräger"
                />
              </Field>
              <Field label="Model" htmlFor="equipment-model" error={errors.model}>
                <TextInput
                  id="equipment-model"
                  value={form.model}
                  invalid={Boolean(errors.model)}
                  onChange={(event) => set('model', event.target.value)}
                  placeholder="e.g. Evita V500"
                />
              </Field>
              <Field
                label="Serial number"
                htmlFor="equipment-serial"
                required
                error={errors.serial_number}
                hint="Must be unique within the customer organization."
              >
                <TextInput
                  id="equipment-serial"
                  value={form.serial_number}
                  invalid={Boolean(errors.serial_number)}
                  onChange={(event) => set('serial_number', event.target.value)}
                />
              </Field>
              <Field label="Asset tag" htmlFor="equipment-asset" error={errors.asset_tag}>
                <TextInput
                  id="equipment-asset"
                  value={form.asset_tag}
                  invalid={Boolean(errors.asset_tag)}
                  onChange={(event) => set('asset_tag', event.target.value)}
                  placeholder="Optional internal asset tag"
                />
              </Field>
              <Field label="Notes" htmlFor="equipment-notes" error={errors.notes} className="field--full">
                <TextareaInput
                  id="equipment-notes"
                  rows={3}
                  value={form.notes}
                  invalid={Boolean(errors.notes)}
                  onChange={(event) => set('notes', event.target.value)}
                  placeholder="Location notes, accessories, known issues or access requirements."
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Calibration schedule"
              subtitle="Issuing a certificate updates the last calibration date and next due date automatically. You can also record planned dates here."
            />
            <div className="form-grid form-grid--three">
              <Field
                label="Calibration interval (months)"
                htmlFor="equipment-interval"
                error={errors.calibration_interval_months}
                hint="1 to 120 months."
              >
                <TextInput
                  id="equipment-interval"
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  value={form.calibration_interval_months}
                  invalid={Boolean(errors.calibration_interval_months)}
                  onChange={(event) => set('calibration_interval_months', event.target.value)}
                />
              </Field>
              <Field label="Last calibration date" htmlFor="equipment-last" error={errors.last_calibration_date}>
                <TextInput
                  id="equipment-last"
                  type="date"
                  max={validationToday()}
                  value={form.last_calibration_date}
                  invalid={Boolean(errors.last_calibration_date)}
                  onChange={(event) => set('last_calibration_date', event.target.value)}
                />
              </Field>
              <Field label="Next calibration due" htmlFor="equipment-next" error={errors.next_calibration_due_date}>
                <TextInput
                  id="equipment-next"
                  type="date"
                  min={form.last_calibration_date || undefined}
                  value={form.next_calibration_due_date}
                  invalid={Boolean(errors.next_calibration_due_date)}
                  onChange={(event) => set('next_calibration_due_date', event.target.value)}
                />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="request-form__side">
          <Card className="summary-card">
            <CardHeader title={editing ? 'Save changes' : 'Register device'} />
            <DetailList
              columns={1}
              items={[
                {
                  label: 'Customer',
                  value:
                    organizations.find((organization) => String(organization.id) === form.organization_id)?.name ??
                    editingEquipment?.organization?.name ??
                    'Not selected',
                },
                {
                  label: 'Branch',
                  value:
                    branches.find((branch) => String(branch.id) === form.branch_id)?.name ??
                    editingEquipment?.branch?.name ??
                    'Not selected',
                },
                {
                  label: 'Category',
                  value:
                    categories.find((category) => String(category.id) === form.category_id)?.name ??
                    editingEquipment?.category?.name ??
                    'Not selected',
                },
                {
                  label: 'Operational status',
                  value: EQUIPMENT_STATUS_META[form.equipment_operational_status].label,
                },
                ...(form.next_calibration_due_date
                  ? [{ label: 'Next due', value: formatDate(form.next_calibration_due_date) }]
                  : []),
              ]}
            />
            <Alert tone="info">
              Operational status is maintained manually and is never changed automatically when a certificate is issued.
            </Alert>
            <div className="form-actions form-actions--stack">
              <Button type="submit" size="lg" block loading={submitting} icon={<Save size={16} aria-hidden="true" />}>
                {submitting ? 'Saving…' : editing ? 'Save changes' : 'Register equipment'}
              </Button>
              <LinkButton
                to={editing ? `/admin/equipment/${editingId}` : '/admin/equipment'}
                variant="ghost"
                block
              >
                Cancel
              </LinkButton>
            </div>
          </Card>
        </aside>
      </form>
    </div>
  );
}
