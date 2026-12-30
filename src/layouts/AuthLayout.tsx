import type { ReactNode } from 'react';
import { Activity, CheckCircle2, ShieldCheck, Workflow } from 'lucide-react';
import { DEMO_MODE } from '../config';
import { DemoModeBadge } from '../components/ui';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-brand">
        <div className="auth-brand__top">
          <div className="brand brand--light">
            <span className="brand__mark" aria-hidden="true">
              <Activity size={22} />
            </span>
            <span className="brand__text">
              <span className="brand__name">MedCalibrate</span>
              <span className="brand__sub">Medical device calibration platform</span>
            </span>
          </div>
          {DEMO_MODE ? <DemoModeBadge /> : null}
        </div>

        <div className="auth-brand__hero">
          <h1>Calibration operations, from request to certificate.</h1>
          <p>
            One shared workspace for hospital biomedical teams, operations coordinators, field engineers, technical
            reviewers and final approvers.
          </p>
          <ul className="auth-brand__points">
            <li>
              <Workflow size={18} aria-hidden="true" />
              <span>Track every request through scheduling, field work, two-stage review and certificate issue.</span>
            </li>
            <li>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>Role-scoped access with enforced separation of duties between engineers, reviewers and approvers.</span>
            </li>
            <li>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>Customers see only their own organization's equipment, visits, reports and certificates.</span>
            </li>
          </ul>
        </div>

        <div className="auth-brand__foot">
          <span>Calibration management &amp; compliance workspace</span>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">{children}</div>
        <p className="auth-main__foot">MedCalibrate · Secure session handling with short-lived tab storage</p>
      </main>
    </div>
  );
}
