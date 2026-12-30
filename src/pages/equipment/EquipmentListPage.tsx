import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Search, Stethoscope, Tags } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type {
  Equipment,
  EquipmentCategory,
  EquipmentCategoryPayload,
  EquipmentFilters,
  EquipmentStatus,
} from '../../types/api';
import { EQUIPMENT_STATUSES } from '../../types/api';
import { EQUIPMENT_STATUS_META } from '../../utils/status';
import { formatDate } from '../../utils/format';
import { baseForRole, canManageCatalog, equipmentLink } from '../../utils/links';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/ui';
import { EquipmentStatusBadge } from '../../components/domain';

function CategoryModal({
  category,
  onClose,
  onSaved,
}: {
  category: EquipmentCategory | null;
  onClose: () => void;
  onSaved: (saved: EquipmentCategory, created: boolean) => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setErrors({ name: ['Category name is required.'] });
      return;
    }
    const payload: EquipmentCategoryPayload = { name: name.trim(), description: description.trim() || null };
    try {
      const saved = await pending.run('save', () =>
        category ? api.categories.update(category.id, payload) : api.categories.create(payload),
      );
      onSaved(saved, !category);
    } catch (error) {
      if (isApiError(error)) {
        setErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'The category could not be saved.'));
      }
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title={category ? 'Edit category' : 'New equipment category'}
      subtitle="Categories group similar medical devices such as ventilators, analyzers or imaging systems."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" loading={pending.isPending}>
            {category ? 'Save changes' : 'Create category'}
          </Button>
        </>
      }
    >
      <form id="category-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field label="Category name" htmlFor="category-name" required error={errors.name}>
          <TextInput
            id="category-name"
            value={name}
            invalid={Boolean(errors.name)}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Patient Monitors"
          />
        </Field>
        <Field label="Description" htmlFor="category-description" error={errors.description} hint="Optional.">
          <TextareaInput
            id="category-description"
            rows={3}
            value={description}
            invalid={Boolean(errors.description)}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

export function EquipmentListPage({ portal }: { portal: 'staff' | 'customer' }) {
  const { user } = useAuth();
  const role = user!.role;
  const isStaffArea = portal === 'staff';
  const canManage = isStaffArea && canManageCatalog(role);
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchDraft, setSearchDraft] = useState(searchParams.get('q') ?? '');
  const [categoryModal, setCategoryModal] = useState<{ category: EquipmentCategory | null } | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const organizationId = searchParams.get('organization_id') ?? '';
  const branchId = searchParams.get('branch_id') ?? '';
  const categoryId = searchParams.get('category_id') ?? '';
  const status = searchParams.get('equipment_operational_status') ?? '';
  const overdue = searchParams.get('overdue') === 'true';
  const search = searchParams.get('q') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<EquipmentFilters>(
    () => ({
      organization_id: isStaffArea && organizationId ? Number(organizationId) : undefined,
      branch_id: branchId ? Number(branchId) : undefined,
      category_id: categoryId ? Number(categoryId) : undefined,
      equipment_operational_status: (status || undefined) as EquipmentStatus | undefined,
      overdue: overdue || undefined,
      search: search || undefined,
      page,
      per_page: 10,
    }),
    [isStaffArea, organizationId, branchId, categoryId, status, overdue, search, page],
  );

  const organizationsQuery = useQuery(
    isStaffArea ? `equipment:org-options:${user!.id}` : null,
    () => api.organizations.list({ type: 'customer', per_page: 100 }),
  );
  const branchesQuery = useQuery(
    `equipment:branch-options:${role}:${organizationId}`,
    () =>
      api.branches.list({
        organization_id: isStaffArea && organizationId ? Number(organizationId) : undefined,
        per_page: 100,
      }),
  );
  const categoriesQuery = useQuery(`equipment:categories:${user!.id}`, () => api.categories.list({ per_page: 100 }));
  const query = useQuery(
    `equipment:${portal}:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.equipment.list(filters),
  );

  const organizations = organizationsQuery.data?.data ?? [];
  const branches = branchesQuery.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];
  const base = baseForRole(role);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const hasFilters = Boolean(organizationId || branchId || categoryId || status || overdue || search);
  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className="page">
      <PageHeader
        title={isStaffArea ? 'Equipment' : 'My equipment'}
        subtitle={
          isStaffArea
            ? 'Every medical device registered across customer organizations, with calibration due dates and operational status.'
            : 'Medical devices registered for your organization. Select a device to see its calibration history and certificates.'
        }
        actions={
          canManage ? (
            <>
              <Button
                variant="secondary"
                icon={<Tags size={16} aria-hidden="true" />}
                onClick={() => setCategoriesOpen(true)}
              >
                Categories
              </Button>
              <LinkButton to="/admin/equipment/new" icon={<Plus size={16} aria-hidden="true" />}>
                New equipment
              </LinkButton>
            </>
          ) : undefined
        }
      />

      <Card className="filter-card">
        <form className="filter-bar filter-bar--wrap" onSubmit={submitSearch} role="search">
          <Field label="Search" htmlFor="equipment-search" className="filter-bar__grow">
            <TextInput
              id="equipment-search"
              type="search"
              placeholder="Name, serial number, asset tag or manufacturer"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          {isStaffArea ? (
            <Field label="Customer" htmlFor="equipment-org">
              <SelectInput
                id="equipment-org"
                value={organizationId}
                onChange={(event) => {
                  const next = new URLSearchParams(searchParams);
                  if (event.target.value) next.set('organization_id', event.target.value);
                  else next.delete('organization_id');
                  next.delete('branch_id');
                  next.delete('page');
                  setSearchParams(next, { replace: true });
                }}
              >
                <option value="">All customers</option>
                {organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          ) : null}
          <Field label="Branch" htmlFor="equipment-branch">
            <SelectInput
              id="equipment-branch"
              value={branchId}
              onChange={(event) => updateParams({ branch_id: event.target.value || null })}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Category" htmlFor="equipment-category">
            <SelectInput
              id="equipment-category"
              value={categoryId}
              onChange={(event) => updateParams({ category_id: event.target.value || null })}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Operational status" htmlFor="equipment-status">
            <SelectInput
              id="equipment-status"
              value={status}
              onChange={(event) => updateParams({ equipment_operational_status: event.target.value || null })}
            >
              <option value="">All statuses</option>
              {EQUIPMENT_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {EQUIPMENT_STATUS_META[item].label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <div className="filter-bar__checks">
            <Checkbox
              label="Overdue only"
              checked={overdue}
              onChange={(event) => updateParams({ overdue: event.target.checked ? 'true' : null })}
            />
          </div>
          <div className="filter-bar__actions">
            <Button type="submit" variant="secondary" icon={<Search size={15} aria-hidden="true" />}>
              Apply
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
          <LoadingState label="Loading equipment…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load equipment" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<Stethoscope size={22} aria-hidden="true" />}
            title={hasFilters ? 'No equipment matches these filters' : 'No equipment registered yet'}
            description={
              hasFilters
                ? 'Try clearing a filter or searching for a different term.'
                : isStaffArea
                  ? 'Register a customer’s medical devices so calibration requests can be raised for them.'
                  : 'Devices registered for your organization will appear here. Contact your MedCalibrate coordinator if something is missing.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : canManage ? (
                <LinkButton to="/admin/equipment/new" icon={<Plus size={16} aria-hidden="true" />}>
                  New equipment
                </LinkButton>
              ) : undefined
            }
          />
        ) : query.data ? (
          <>
            <div className="table-wrap" aria-busy={query.loading}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Equipment</th>
                    {isStaffArea ? <th>Customer &amp; branch</th> : <th>Branch</th>}
                    <th>Category</th>
                    <th>Operational status</th>
                    <th>Last calibrated</th>
                    <th>Next due</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((item: Equipment) => (
                    <tr key={item.id}>
                      <td>
                        <Link to={equipmentLink(role, item.id)} className="link-strong">
                          {item.name}
                        </Link>
                        <div className="cell-sub">
                          {[item.manufacturer, item.model].filter(Boolean).join(' ') || 'Unknown make/model'}
                        </div>
                        <div className="cell-sub">
                          Serial {item.serial_number}
                          {item.asset_tag ? ` · Asset ${item.asset_tag}` : ''}
                        </div>
                      </td>
                      <td>
                        {isStaffArea ? (
                          <>
                            <div className="cell-strong">{item.organization?.name ?? '—'}</div>
                            <div className="cell-sub">{item.branch?.name ?? '—'}</div>
                          </>
                        ) : (
                          <>
                            <div className="cell-strong">{item.branch?.name ?? '—'}</div>
                            <div className="cell-sub">{item.branch?.city ?? ''}</div>
                          </>
                        )}
                      </td>
                      <td>{item.category?.name ?? '—'}</td>
                      <td>
                        <EquipmentStatusBadge status={item.equipment_operational_status} />
                      </td>
                      <td>{item.last_calibration_date ? formatDate(item.last_calibration_date) : <span className="muted">Never</span>}</td>
                      <td>
                        {item.next_calibration_due_date ? (
                          <>
                            <div className={item.is_calibration_overdue ? 'text-danger cell-strong' : ''}>
                              {formatDate(item.next_calibration_due_date)}
                            </div>
                            {item.is_calibration_overdue ? (
                              <Badge tone="red">Overdue</Badge>
                            ) : item.days_until_due !== null ? (
                              <div className="cell-sub">in {item.days_until_due} days</div>
                            ) : null}
                          </>
                        ) : (
                          <span className="muted">Not set</span>
                        )}
                      </td>
                      <td className="cell-actions">
                        <div className="row-actions">
                          <Link to={equipmentLink(role, item.id)} className="link-action">
                            View
                          </Link>
                          {canManage ? (
                            <Link to={`/admin/equipment/${item.id}/edit`} className="link-action">
                              <Pencil size={14} aria-hidden="true" /> Edit
                            </Link>
                          ) : null}
                        </div>
                      </td>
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh equipment" /> : null}
          </>
        ) : null}
      </Card>

      <p className="muted page-note">
        <Link to={`${base}/requests`}>View calibration requests</Link>
      </p>

      {canManage ? (
        <Modal
          open={categoriesOpen}
          onClose={() => setCategoriesOpen(false)}
          title="Equipment categories"
          subtitle="Categories are shared across all customer organizations."
          size="lg"
        >
          <div className="stack">
            <div className="toolbar-row">
              <span className="muted">{categories.length} categories</span>
              <Button
                size="sm"
                icon={<Plus size={15} aria-hidden="true" />}
                onClick={() => {
                  setCategoriesOpen(false);
                  setCategoryModal({ category: null });
                }}
              >
                Add category
              </Button>
            </div>
            <div className="table-wrap">
              <table className="data-table data-table--compact">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Devices</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.id}>
                      <td className="cell-strong">{category.name}</td>
                      <td>{category.description || <span className="muted">—</span>}</td>
                      <td>{category.equipment_count}</td>
                      <td className="cell-actions">
                        <button
                          type="button"
                          className="link-action link-action--button"
                          onClick={() => {
                            setCategoriesOpen(false);
                            setCategoryModal({ category });
                          }}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      ) : null}

      {categoryModal ? (
        <CategoryModal
          category={categoryModal.category}
          onClose={() => setCategoryModal(null)}
          onSaved={(saved, created) => {
            setCategoryModal(null);
            toast.success(created ? `Category “${saved.name}” created.` : `Category “${saved.name}” updated.`);
            categoriesQuery.reload();
          }}
        />
      ) : null}
    </div>
  );
}
