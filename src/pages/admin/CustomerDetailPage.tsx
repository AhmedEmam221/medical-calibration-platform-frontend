import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, MapPin, Pencil, Plus, Stethoscope } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, isApiError } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { Branch, BranchPayload, Organization } from '../../types/api';
import { formatDate } from '../../utils/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Modal,
  PageHeader,
  TextareaInput,
  TextInput,
} from '../../components/ui';

function BranchFormModal({
  organizationId,
  branch,
  onClose,
  onSaved,
}: {
  organizationId: number;
  branch: Branch | null;
  onClose: () => void;
  onSaved: (saved: Branch, created: boolean) => void;
}) {
  const [form, setForm] = useState<BranchPayload>(
    branch
      ? {
          name: branch.name,
          code: branch.code ?? '',
          address: branch.address ?? '',
          city: branch.city ?? '',
          phone: branch.phone ?? '',
          contact_person: branch.contact_person ?? '',
          is_active: branch.is_active,
        }
      : { name: '', code: '', address: '', city: '', phone: '', contact_person: '', is_active: true },
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = usePending();

  const set = <K extends keyof BranchPayload>(key: K, value: BranchPayload[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!form.name.trim()) {
      setErrors({ name: ['Branch name is required.'] });
      return;
    }
    const payload: BranchPayload = {
      name: form.name.trim(),
      code: form.code?.trim() || null,
      address: form.address?.trim() || null,
      city: form.city?.trim() || null,
      phone: form.phone?.trim() || null,
      contact_person: form.contact_person?.trim() || null,
      is_active: form.is_active ?? true,
    };
    try {
      const saved = await pending.run('save', () =>
        branch
          ? api.branches.update(branch.id, payload)
          : api.branches.create({ ...payload, organization_id: organizationId }),
      );
      onSaved(saved, !branch);
    } catch (error) {
      if (isApiError(error)) {
        setErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'The branch could not be saved.'));
      }
    }
  };

  return (
    <Modal
      open
      onClose={pending.isPending ? () => undefined : onClose}
      title={branch ? 'Edit branch' : 'New branch'}
      subtitle="Branches group equipment at a physical site and are used when raising calibration requests."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="branch-form" loading={pending.isPending}>
            {branch ? 'Save changes' : 'Create branch'}
          </Button>
        </>
      }
    >
      <form id="branch-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <div className="form-grid">
          <Field label="Branch name" htmlFor="branch-name" required error={errors.name} className="field--full">
            <TextInput
              id="branch-name"
              value={form.name}
              invalid={Boolean(errors.name)}
              onChange={(event) => set('name', event.target.value)}
              placeholder="e.g. Gezira Main Campus"
            />
          </Field>
          <Field label="Short code" htmlFor="branch-code" error={errors.code}>
            <TextInput
              id="branch-code"
              value={form.code ?? ''}
              invalid={Boolean(errors.code)}
              onChange={(event) => set('code', event.target.value)}
              placeholder="NCH-MAIN"
            />
          </Field>
          <Field label="City" htmlFor="branch-city" error={errors.city}>
            <TextInput
              id="branch-city"
              value={form.city ?? ''}
              invalid={Boolean(errors.city)}
              onChange={(event) => set('city', event.target.value)}
            />
          </Field>
          <Field label="Phone" htmlFor="branch-phone" error={errors.phone}>
            <TextInput
              id="branch-phone"
              value={form.phone ?? ''}
              invalid={Boolean(errors.phone)}
              onChange={(event) => set('phone', event.target.value)}
            />
          </Field>
          <Field label="Contact person" htmlFor="branch-contact" error={errors.contact_person}>
            <TextInput
              id="branch-contact"
              value={form.contact_person ?? ''}
              invalid={Boolean(errors.contact_person)}
              onChange={(event) => set('contact_person', event.target.value)}
            />
          </Field>
          <Field label="Address" htmlFor="branch-address" error={errors.address} className="field--full">
            <TextareaInput
              id="branch-address"
              rows={2}
              value={form.address ?? ''}
              invalid={Boolean(errors.address)}
              onChange={(event) => set('address', event.target.value)}
            />
          </Field>
        </div>
        <Checkbox
          label="Branch is active"
          description="Inactive branches cannot be selected for new calibration requests."
          checked={form.is_active ?? true}
          onChange={(event) => set('is_active', event.target.checked)}
        />
      </form>
    </Modal>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams();
  const organizationId = Number(id);
  const { user } = useAuth();
  const role = user!.role;
  const canManage = role === 'admin' || role === 'customer_service';
  const toast = useToast();
  const [branchModal, setBranchModal] = useState<{ branch: Branch | null } | null>(null);

  const orgQuery = useQuery(
    Number.isFinite(organizationId) ? `organization:${role}:${user!.id}:${organizationId}` : null,
    () => api.organizations.get(organizationId),
  );
  const branchesQuery = useQuery(
    Number.isFinite(organizationId) ? `branches:org:${organizationId}` : null,
    () => api.branches.list({ organization_id: organizationId, per_page: 100 }),
  );

  const organization: Organization | null | undefined = orgQuery.data;

  if (orgQuery.loading && !organization) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading organization…" />
        </Card>
      </div>
    );
  }
  if (orgQuery.error && !organization) {
    return (
      <div className="page">
        <PageHeader title="Organization" back={{ to: '/admin/customers', label: 'Back to customers' }} />
        <Card>
          <ErrorState error={orgQuery.error} onRetry={orgQuery.reload} title="Could not load this organization" />
        </Card>
      </div>
    );
  }
  if (!organization) return null;

  const branches = branchesQuery.data?.data ?? organization.branches ?? [];

  return (
    <div className="page">
      <PageHeader
        back={{ to: '/admin/customers', label: 'Back to customers' }}
        eyebrow={organization.type === 'customer' ? 'Customer organization' : 'Calibration company'}
        title={organization.name}
        subtitle={
          <span className="inline-badges">
            <Badge tone={organization.is_active ? 'green' : 'slate'}>
              {organization.is_active ? 'Active' : 'Inactive'}
            </Badge>
            {organization.code ? <span className="muted">Code {organization.code}</span> : null}
            <span className="muted">Added {formatDate(organization.created_at)}</span>
          </span>
        }
        actions={
          <>
            <LinkButton
              to={`/admin/equipment?organization_id=${organization.id}`}
              variant="secondary"
              icon={<Stethoscope size={15} aria-hidden="true" />}
            >
              View equipment
            </LinkButton>
            <LinkButton
              to={`/admin/requests/new?organization_id=${organization.id}`}
              variant="secondary"
              icon={<Plus size={15} aria-hidden="true" />}
            >
              New request
            </LinkButton>
          </>
        }
      />

      {orgQuery.error ? <ErrorState error={orgQuery.error} onRetry={orgQuery.reload} title="Could not refresh the organization" /> : null}

      <div className="detail-layout">
        <div className="detail-layout__main">
          <Card>
            <CardHeader
              title="Branches"
              subtitle="Physical sites belonging to this organization. Equipment is always registered under a branch."
              action={
                canManage ? (
                  <Button size="sm" icon={<Plus size={15} aria-hidden="true" />} onClick={() => setBranchModal({ branch: null })}>
                    Add branch
                  </Button>
                ) : undefined
              }
            />
            {branchesQuery.loading && !branchesQuery.data ? (
              <LoadingState label="Loading branches…" />
            ) : branchesQuery.error && !branchesQuery.data ? (
              <ErrorState error={branchesQuery.error} onRetry={branchesQuery.reload} title="Could not load branches" />
            ) : branches.length === 0 ? (
              <EmptyState
                icon={<Building2 size={22} aria-hidden="true" />}
                title="No branches yet"
                description="Add at least one branch before equipment can be registered and calibration requests submitted."
                action={
                  canManage ? (
                    <Button size="sm" icon={<Plus size={15} aria-hidden="true" />} onClick={() => setBranchModal({ branch: null })}>
                      Add branch
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="branch-grid">
                {branches.map((branch) => (
                  <article key={branch.id} className="branch-card">
                    <div className="branch-card__head">
                      <div>
                        <div className="cell-strong">{branch.name}</div>
                        <div className="cell-sub">{branch.code ? `Code ${branch.code}` : 'No branch code'}</div>
                      </div>
                      <Badge tone={branch.is_active ? 'green' : 'slate'}>{branch.is_active ? 'Active' : 'Inactive'}</Badge>
                    </div>
                    <div className="branch-card__meta">
                      <span className="icon-text">
                        <MapPin size={14} aria-hidden="true" />
                        {[branch.address, branch.city].filter(Boolean).join(', ') || 'No address recorded'}
                      </span>
                      {branch.contact_person ? <span className="muted">Contact: {branch.contact_person}</span> : null}
                      {branch.phone ? <span className="muted">Phone: {branch.phone}</span> : null}
                    </div>
                    <div className="branch-card__foot">
                      <Link to={`/admin/equipment?branch_id=${branch.id}`} className="link-action">
                        {branch.equipment_count} device{branch.equipment_count === 1 ? '' : 's'}
                      </Link>
                      {canManage ? (
                        <button
                          type="button"
                          className="link-action link-action--button"
                          onClick={() => setBranchModal({ branch })}
                        >
                          <Pencil size={14} aria-hidden="true" /> Edit branch
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="detail-layout__side">
          <Card>
            <CardHeader title="Organization details" />
            <DetailList
              columns={1}
              items={[
                { label: 'Code', value: organization.code ?? '—' },
                { label: 'Contact person', value: organization.contact_person ?? '—' },
                { label: 'Email', value: organization.email ?? '—' },
                { label: 'Phone', value: organization.phone ?? '—' },
                { label: 'Address', value: organization.address ?? '—' },
                { label: 'City / country', value: [organization.city, organization.country].filter(Boolean).join(', ') || '—' },
                { label: 'Branches', value: organization.branches_count },
                { label: 'Equipment', value: organization.equipment_count },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Organization scope" />
            <Alert tone="info">
              Customers can only see their own organization’s branches, equipment, requests, reports and certificates.
              This scoping is enforced by the API, not by this screen.
            </Alert>
          </Card>
        </aside>
      </div>

      {branchModal ? (
        <BranchFormModal
          organizationId={organization.id}
          branch={branchModal.branch}
          onClose={() => setBranchModal(null)}
          onSaved={(saved, created) => {
            setBranchModal(null);
            toast.success(created ? `Branch “${saved.name}” created.` : `Branch “${saved.name}” updated.`);
            branchesQuery.reload();
            orgQuery.reload();
          }}
        />
      ) : null}
    </div>
  );
}
