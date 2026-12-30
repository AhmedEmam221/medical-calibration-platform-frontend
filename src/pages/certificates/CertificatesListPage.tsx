import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, Search } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { api } from '../../services';
import { useQuery } from '../../hooks/useQuery';
import type { CertificateFilters, CertificateStatus } from '../../types/api';
import { formatDate } from '../../utils/format';
import { certificateLink } from '../../utils/links';
import { CERTIFICATE_STATUS_META } from '../../utils/status';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
  SelectInput,
  TextInput,
} from '../../components/ui';
import { CertificateStatusBadge, EquipmentStatusBadge } from '../../components/domain';

export function CertificatesListPage({ portal }: { portal: 'staff' | 'customer' }) {
  const { user } = useAuth();
  const role = user!.role;
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? '';
  const search = searchParams.get('q') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const [searchDraft, setSearchDraft] = useState(search);

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = useMemo<CertificateFilters>(
    () => ({
      status: (status || undefined) as CertificateStatus | undefined,
      search: search || undefined,
      page,
      per_page: 10,
    }),
    [status, search, page],
  );

  const query = useQuery(
    `certificates:${role}:${user!.id}:${JSON.stringify(filters)}`,
    () => api.certificates.list(filters),
  );

  const hasFilters = Boolean(status || search);
  const clearFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: searchDraft.trim() || null });
  };

  const isStaff = portal === 'staff';

  return (
    <div className="page">
      <PageHeader
        title={isStaff ? 'Calibration certificates' : 'My certificates'}
        subtitle={
          isStaff
            ? 'Certificates issued after final approval. Each certificate covers one calibrated device.'
            : 'Certificates issued for your organization’s calibrated equipment. Open a certificate to preview and download it.'
        }
      />

      <Card className="filter-card">
        <form className="filter-bar" onSubmit={submitSearch} role="search">
          <Field label="Search" htmlFor="cert-search" className="filter-bar__grow">
            <TextInput
              id="cert-search"
              type="search"
              placeholder="Certificate number or verification code"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="cert-status">
            <SelectInput
              id="cert-status"
              value={status}
              onChange={(event) => updateParams({ status: event.target.value || null })}
            >
              <option value="">All statuses</option>
              {(Object.keys(CERTIFICATE_STATUS_META) as CertificateStatus[]).map((item) => (
                <option key={item} value={item}>
                  {CERTIFICATE_STATUS_META[item].label}
                </option>
              ))}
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
          <LoadingState label="Loading certificates…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load certificates" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<Award size={22} aria-hidden="true" />}
            title={hasFilters ? 'No certificates match these filters' : 'No certificates issued yet'}
            description={
              hasFilters
                ? 'Try a different status or search term.'
                : 'A certificate is issued automatically once a calibration report receives final approval.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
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
                    <th>Certificate</th>
                    {isStaff ? <th>Customer</th> : null}
                    <th>Equipment</th>
                    <th>Issued</th>
                    <th>Issued by</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((certificate) => (
                    <tr key={certificate.id}>
                      <td>
                        <Link to={certificateLink(role, certificate.id)} className="link-strong">
                          {certificate.certificate_number}
                        </Link>
                        <div className="cell-sub">Code {certificate.verification_code}</div>
                      </td>
                      {isStaff ? (
                        <td>
                          <div className="cell-strong">{certificate.organization?.name ?? '—'}</div>
                        </td>
                      ) : null}
                      <td>
                        <div className="cell-strong">{certificate.equipment?.name ?? 'Equipment unavailable'}</div>
                        <div className="cell-sub">
                          {[certificate.equipment?.manufacturer, certificate.equipment?.model].filter(Boolean).join(' ') || '—'}
                        </div>
                        {certificate.equipment ? (
                          <div className="cell-sub">
                            <EquipmentStatusBadge status={certificate.equipment.equipment_operational_status} />
                          </div>
                        ) : null}
                      </td>
                      <td>{formatDate(certificate.issued_at)}</td>
                      <td>{certificate.issued_by?.name ?? '—'}</td>
                      <td>
                        <CertificateStatusBadge status={certificate.status} />
                      </td>
                      <td className="cell-actions">
                        <Link to={certificateLink(role, certificate.id)} className="link-action">
                          View
                        </Link>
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
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh certificates" /> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
