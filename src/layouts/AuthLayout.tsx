import { Instrument } from '../components/Instrument';
import type { ReactNode } from 'react';
import { Activity } from 'lucide-react';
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
          <Instrument name="Patient monitor" />
          <h1>Medical equipment calibration</h1>
          <p>Track service visits, review calibration reports and find certificates for your equipment.</p>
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
