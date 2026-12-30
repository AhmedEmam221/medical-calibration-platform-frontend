import { Link } from 'react-router-dom';
import { Building2, MapPin, Phone, User } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import { formatDate } from '../../utils/format';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '../../components/ui';

export function CustomerBranchesPage() {
  const { user } = useAuth();
  const query = useQuery(`customer:branches:${user!.id}`, () => api.branches.list({ per_page: 100 }));
  const branches = query.data?.data ?? [];

  return (
    <div className="page">
      <PageHeader
        title="My branches"
        subtitle={`Sites registered for ${user?.organization?.name ?? 'your organization'}. Calibration visits are scheduled at these locations.`}
      />

      <Card>
        {query.loading && !query.data ? (
          <LoadingState label="Loading branches…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load branches" />
        ) : branches.length === 0 ? (
          <EmptyState
            icon={<Building2 size={22} aria-hidden="true" />}
            title="No branches registered"
            description="Your organization has no branches yet. Contact your MedCalibrate coordinator to add a site before requesting calibration."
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
                  {branch.contact_person ? (
                    <span className="icon-text">
                      <User size={14} aria-hidden="true" /> {branch.contact_person}
                    </span>
                  ) : null}
                  {branch.phone ? (
                    <span className="icon-text">
                      <Phone size={14} aria-hidden="true" /> {branch.phone}
                    </span>
                  ) : null}
                </div>
                <div className="branch-card__foot">
                  <Link to={`/app/equipment?branch_id=${branch.id}`} className="link-action">
                    {branch.equipment_count} device{branch.equipment_count === 1 ? '' : 's'}
                  </Link>
                  <span className="muted">Added {formatDate(branch.created_at)}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      <p className="muted page-note">
        Need to update branch or equipment details? Contact your MedCalibrate coordinator — customer accounts cannot
        edit organization records.
      </p>
    </div>
  );
}
