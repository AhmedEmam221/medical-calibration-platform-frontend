import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Pencil, Plus, Search } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { Organization, OrganizationFilters, OrganizationPayload, OrganizationType } from '../../types/api';
import { formatDate } from '../../utils/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/ui';

const emptyForm: OrganizationPayload = {
  name: '',
  type: 'customer',
  code: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: '',
  contact_person: '',
  is_active: true,
};

function OrganizationFormModal({
  organization,
  onClose,
  onSaved,
}: {
  organization: Organization | null;
  onClose: () => void;
  onSaved: (saved: Organization, created: boolean) => void;
}) {
  const [form, setForm] = useState<OrganizationPayload>(
    organization
      ? {
          name: organization.name,
          type: organization.type,
          code: organization.code ?? '',
          email: organization.email ?? '',
          phone: organization.phone ?? '',
          address: organization.address ?? '',
          city: organization.city ?? '',
          country: organization.country ?? '',
          contact_person: organization.contact_person ?? '',
          is_active: organization.is_active,
        }
      : emptyForm,
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const set = <K extends keyof OrganizationPayload>(key: K, value: OrganizationPayload[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const clientErrors: Record<string, string[]> = {};
    if (!form.name?.trim()) clientErrors.name = ['Organization name is required.'];
    if (!organization && !form.type) clientErrors.type = ['Organization type is required.'];
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      clientErrors.email = ['Enter a valid email address.'];
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }
    const payload: OrganizationPayload = {
      name: form.name!.trim(),
      ...(organization ? {} : { type: (form.type ?? 'customer') as OrganizationType }),
      code: form.code?.trim() || null,
      email: form.email?.trim() || null,
      phone: form.phone?.trim() || null,
      address: form.address?.trim() || null,
      city: form.city?.trim() || null,
      country: form.country?.trim() || null,
      contact_person: form.contact_person?.trim() || null,
      is_active: form.is_active ?? true,
    };
    try {
      const saved = await pending.run('save', () =>
        organization ? api.organizations.update(organization.id, payload) : api.organizations.create(payload),
      );
      onSaved(saved, !organization);
    } catch (error) {
      if (isApiError(error)) {
        setErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'The organization could not be saved.'));
      }
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title={organization ? 'Edit organization' : 'New customer organization'}
      subtitle={
        organization
          ? `Update the details for ${organization.name}.`
          : 'Create a customer account so branches, equipment and calibration requests can be registered.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="organization-form" loading={pending.isPending}>
            {organization ? 'Save changes' : 'Create organization'}
          </Button>
        </>
      }
    >
      <form id="organization-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <div className="form-grid">
          <Field label="Organization name" htmlFor="org-name" required error={errors.name} className="field--full">
            <TextInput
              id="org-name"
              value={form.name ?? ''}
              invalid={Boolean(errors.name)}
              onChange={(event) => set('name', event.target.value)}
              placeholder="e.g. Nile Care Hospital"
            />
          </Field>
          {organization ? (
            <Field label="Organization type" htmlFor="org-type-readonly" hint="The type cannot be changed after creation.">
              <TextInput
                id="org-type-readonly"
                value={organization.type === 'customer' ? 'Customer' : 'Calibration company'}
                disabled
                readOnly
              />
            </Field>
          ) : (
            <Field label="Organization type" htmlFor="org-type" required error={errors.type}>
              <SelectInput
                id="org-type"
                value={form.type}
                invalid={Boolean(errors.type)}
                onChange={(event) => set('type', event.target.value as OrganizationType)}
              >
                <option value="customer">Customer</option>
                <option value="calibration_company">Calibration company (internal)</option>
              </SelectInput>
            </Field>
          )}
          <Field label="Short code" htmlFor="org-code" error={errors.code} hint="Optional unique code such as NCH.">
            <TextInput
              id="org-code"
              value={form.code ?? ''}
              invalid={Boolean(errors.code)}
              onChange={(event) => set('code', event.target.value)}
              placeholder="NCH"
            />
          </Field>
          <Field label="Contact person" htmlFor="org-contact" error={errors.contact_person}>
            <TextInput
              id="org-contact"
              value={form.contact_person ?? ''}
              invalid={Boolean(errors.contact_person)}
              onChange={(event) => set('contact_person', event.target.value)}
              placeholder="e.g. Dr. Nadia Fahmy"
            />
          </Field>
          <Field label="Email" htmlFor="org-email" error={errors.email}>
            <TextInput
              id="org-email"
              type="email"
              value={form.email ?? ''}
              invalid={Boolean(errors.email)}
              onChange={(event) => set('email', event.target.value)}
              placeholder="quality@hospital.example"
            />
          </Field>
          <Field label="Phone" htmlFor="org-phone" error={errors.phone}>
            <TextInput
              id="org-phone"
              value={form.phone ?? ''}
              invalid={Boolean(errors.phone)}
              onChange={(event) => set('phone', event.target.value)}
              placeholder="+20 2 0000 0000"
            />
          </Field>
          <Field label="City" htmlFor="org-city" error={errors.city}>
            <TextInput
              id="org-city"
              value={form.city ?? ''}
              invalid={Boolean(errors.city)}
              onChange={(event) => set('city', event.target.value)}
            />
          </Field>
          <Field label="Country" htmlFor="org-country" error={errors.country}>
            <TextInput
              id="org-country"
              value={form.country ?? ''}
              invalid={Boolean(errors.country)}
              onChange={(event) => set('country', event.target.value)}
            />
          </Field>
          <Field label="Address" htmlFor="org-address" error={errors.address} className="field--full">
            <TextareaInput
              id="org-address"
              rows={2}
              value={form.address ?? ''}
              invalid={Boolean(errors.address)}
              onChange={(event) => set('address', event.target.value)}
            />
          </Field>
        </div>
        <Checkbox
          label="Organization is active"
          description="Inactive organizations are hidden from new request forms but keep their history."
          checked={form.is_active ?? true}
          onChange={(event) => set('is_active', event.target.checked)}
        />
      </form>
    </Modal>
  );
}

export function CustomersPage() {
  const { user } = useAuth();
  const role = user!.role;
  const canManage = role === 'admin' || role === 'customer_service';
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const type = searchParams.get('type') ?? '';
  const status = searchParams.get('status') ?? '';
  const search = searchParams.get('q') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const [searchDraft, setSearchDraft] = useState(search);
  const [modal, setModal] = useState<{ organization: Organization | null } | null>(null);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<OrganizationFilters>(
    () => ({
      type: (type || undefined) as OrganizationType | undefined,
      is_active: status === '' ? undefined : status === 'active',
      search: search || undefined,
      page,
      per_page: 10,
    }),
    [type, status, search, page],
  );

  const query = useQuery(
    `organizations:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.organizations.list(filters),
  );

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const hasFilters = Boolean(type || status || search);
  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className="page">
      <PageHeader
        title="Customers & branches"
        subtitle="Customer organizations using the calibration service, including their active status and branch counts."
        actions={
          canManage ? (
            <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setModal({ organization: null })}>
              New customer organization
            </Button>
          ) : undefined
        }
      />

      <Card className="filter-card">
        <form className="filter-bar" onSubmit={submitSearch} role="search">
          <Field label="Search" htmlFor="org-search" className="filter-bar__grow">
            <TextInput
              id="org-search"
              type="search"
              placeholder="Organization name, code, city or contact"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          <Field label="Type" htmlFor="org-filter-type">
            <SelectInput
              id="org-filter-type"
              value={type}
              onChange={(event) => updateParams({ type: event.target.value || null })}
            >
              <option value="">All types</option>
              <option value="customer">Customers</option>
              <option value="calibration_company">Calibration company</option>
            </SelectInput>
          </Field>
          <Field label="Status" htmlFor="org-filter-status">
            <SelectInput
              id="org-filter-status"
              value={status}
              onChange={(event) => updateParams({ status: event.target.value || null })}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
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
          <LoadingState label="Loading organizations…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load organizations" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<Building2 size={22} aria-hidden="true" />}
            title={hasFilters ? 'No organizations match these filters' : 'No organizations yet'}
            description={
              hasFilters
                ? 'Try a different type, status or search term.'
                : 'Create a customer organization to start registering branches and equipment.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setModal({ organization: null })}>
                  New customer organization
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
                    <th>Organization</th>
                    <th>Type</th>
                    <th>Contact</th>
                    <th>Location</th>
                    <th>Branches</th>
                    <th>Equipment</th>
                    <th>Status</th>
                    {canManage ? <th aria-label="Actions" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((organization) => (
                    <tr key={organization.id}>
                      <td>
                        <Link to={`/admin/customers/${organization.id}`} className="link-strong">
                          {organization.name}
                        </Link>
                        <div className="cell-sub">
                          {organization.code ? `Code ${organization.code} · ` : ''}Added {formatDate(organization.created_at)}
                        </div>
                      </td>
                      <td>
                        <Badge tone={organization.type === 'customer' ? 'blue' : 'violet'}>
                          {organization.type === 'customer' ? 'Customer' : 'Calibration company'}
                        </Badge>
                      </td>
                      <td>
                        <div>{organization.contact_person ?? '—'}</div>
                        <div className="cell-sub">{organization.email ?? organization.phone ?? ''}</div>
                      </td>
                      <td>
                        <div>{organization.city ?? '—'}</div>
                        <div className="cell-sub">{organization.country ?? ''}</div>
                      </td>
                      <td>
                        <Link to={`/admin/customers/${organization.id}`} className="link-action">
                          {organization.branches_count} branch{organization.branches_count === 1 ? '' : 'es'}
                        </Link>
                      </td>
                      <td>{organization.equipment_count}</td>
                      <td>
                        <Badge tone={organization.is_active ? 'green' : 'slate'}>
                          {organization.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      {canManage ? (
                        <td className="cell-actions">
                          <button
                            type="button"
                            className="link-action link-action--button"
                            onClick={() => setModal({ organization })}
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                        </td>
                      ) : null}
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh organizations" /> : null}
          </>
        ) : null}
      </Card>

      {modal ? (
        <OrganizationFormModal
          organization={modal.organization}
          onClose={() => setModal(null)}
          onSaved={(saved, created) => {
            setModal(null);
            toast.success(created ? `Organization “${saved.name}” created.` : `Organization “${saved.name}” updated.`);
            query.reload();
          }}
        />
      ) : null}
    </div>
  );
}
