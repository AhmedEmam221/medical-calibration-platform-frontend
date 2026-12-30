import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, FileText } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage, saveBlob } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import { formatDate } from '../../utils/format';
import { baseForRole, certificateLink, equipmentLink, reportLink, requestLink } from '../../utils/links';
import { DEMO_MODE } from '../../config';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
} from '../../components/ui';
import { CertificatePreview } from '../../components/domain';

export function CertificateDetailPage() {
  const { id } = useParams();
  const certificateId = Number(id);
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const base = baseForRole(role);
  const download = usePending();
  const [downloadedName, setDownloadedName] = useState<string | null>(null);

  const query = useQuery(
    user && Number.isFinite(certificateId) ? `certificate:${role}:${user.id}:${certificateId}` : null,
    () => api.certificates.get(certificateId),
  );
  const certificate = query.data;

  if (query.loading && !certificate) {
    return (
      <div className="page">
        <Card>
          <LoadingState label="Loading certificate…" />
        </Card>
      </div>
    );
  }
  if (query.error && !certificate) {
    return (
      <div className="page">
        <PageHeader title="Certificate" back={{ to: `${base}/certificates`, label: 'Back to certificates' }} />
        <Card>
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load this certificate" />
        </Card>
      </div>
    );
  }
  if (!certificate) return null;

  const handleDownload = async () => {
    try {
      const result = await download.run('download', () => api.certificates.download(certificate));
      saveBlob(result.blob, result.filename);
      setDownloadedName(result.filename);
      toast.success(
        DEMO_MODE
          ? `Demo file “${result.filename}” prepared. It is clearly marked as sample data.`
          : `Certificate downloaded as “${result.filename}”.`,
      );
    } catch (error) {
      toast.error(getErrorMessage(error, 'The certificate file could not be downloaded.'));
    }
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: `${base}/certificates`, label: 'Back to certificates' }}
        eyebrow={certificate.request?.request_number ? `Request ${certificate.request.request_number}` : 'Certificate'}
        title={certificate.certificate_number}
        subtitle={
          <span className="inline-badges">
            <span className="muted">
              Issued {formatDate(certificate.issued_at)} · {certificate.organization?.name ?? 'Customer'}
            </span>
          </span>
        }
        actions={
          <Button
            icon={<Download size={16} aria-hidden="true" />}
            loading={download.pending === 'download'}
            onClick={handleDownload}
          >
            {DEMO_MODE ? 'Download demo sample' : 'Download certificate'}
          </Button>
        }
      />

      {DEMO_MODE ? (
        <Alert tone="info" title="Demo certificate file">
          Demo mode generates a clearly labelled sample HTML file named with a <code>-DEMO.html</code> suffix. It is not
          an official certificate and is not connected to any live verification service.
        </Alert>
      ) : null}

      {downloadedName ? (
        <Alert tone="success" title="Download prepared">
          The file <code>{downloadedName}</code> was passed to your browser. If the download did not start, check your
          browser’s download permissions.
        </Alert>
      ) : null}

      {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh this certificate" /> : null}

      <div className="detail-layout">
        <div className="detail-layout__main">
          <CertificatePreview certificate={certificate} />
        </div>
        <aside className="detail-layout__side">
          <Card>
            <CardHeader title="Record details" />
            <DetailList
              columns={1}
              items={[
                { label: 'Certificate number', value: certificate.certificate_number },
                { label: 'Verification code', value: <code>{certificate.verification_code}</code> },
                { label: 'Status', value: certificate.status },
                { label: 'Issued at', value: formatDate(certificate.issued_at) },
                {
                  label: 'Calibration report',
                  value: (
                    <Link to={reportLink(role, certificate.calibration_report_id)} className="link-action">
                      Report #{certificate.calibration_report_id}
                    </Link>
                  ),
                },
                {
                  label: 'Calibration request',
                  value: certificate.request ? (
                    <Link to={requestLink(role, certificate.request.id)} className="link-action">
                      {certificate.request.request_number}
                    </Link>
                  ) : (
                    `Request #${certificate.calibration_request_id}`
                  ),
                },
                {
                  label: 'Equipment',
                  value: certificate.equipment ? (
                    <Link to={equipmentLink(role, certificate.equipment.id)} className="link-action">
                      {certificate.equipment.name}
                    </Link>
                  ) : (
                    'Equipment unavailable'
                  ),
                },
                { label: 'Final approver', value: certificate.issued_by?.name ?? '—' },
                ...(certificate.revoked_at
                  ? [
                      { label: 'Revoked at', value: formatDate(certificate.revoked_at) },
                      { label: 'Revocation reason', value: certificate.revocation_reason ?? '—' },
                    ]
                  : []),
              ]}
            />
          </Card>

          <Card>
            <CardHeader title="Related records" />
            <div className="stack">
              <LinkButton
                to={requestLink(role, certificate.calibration_request_id)}
                variant="secondary"
                icon={<FileText size={15} aria-hidden="true" />}
              >
                Open calibration request
              </LinkButton>
              <LinkButton
                to={certificateLink(role, certificate.id)}
                variant="ghost"
                icon={<FileText size={15} aria-hidden="true" />}
              >
                Refresh this certificate
              </LinkButton>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
