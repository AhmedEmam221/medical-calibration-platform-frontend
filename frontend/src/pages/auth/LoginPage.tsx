import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { AuthLayout } from '../../layouts/AuthLayout';
import { Alert, Button, DemoModeBadge, Field, TextInput } from '../../components/ui';
import { getErrorMessage, isApiError } from '../../services';
import { DEMO_MODE } from '../../config';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../../mocks/fixtures';

export type LoginPortal = 'staff' | 'customer';

// eslint-disable-next-line react-refresh/only-export-components
export function roleHome(role: string): string {
  return role === 'customer' ? '/app' : '/admin';
}

export function LoginPage({ portal }: { portal: LoginPortal }) {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={roleHome(user.role)} replace />;
  }

  const isStaff = portal === 'staff';
  const demoAccounts = DEMO_ACCOUNTS.filter((account) =>
    isStaff ? account.role !== 'customer' : account.role === 'customer',
  );

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const errors: Record<string, string[]> = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) errors.email = ['The email field is required.'];
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = ['Enter a valid email address.'];
    }
    if (!password) errors.password = ['The password field is required.'];
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const signedIn = await login({ email: trimmedEmail, password, device_name: 'medcalibrate-web' });
      toast.success(`Welcome back, ${signedIn.name.split(' ')[0]}.`);
      const state = location.state as { from?: string } | null;
      const fallback = roleHome(signedIn.role);
      const target = state?.from && state.from.startsWith(signedIn.role === 'customer' ? '/app' : '/admin') ? state.from : fallback;
      navigate(target, { replace: true });
    } catch (error) {
      if (isApiError(error)) {
        setFieldErrors(error.fieldErrors);
        setFormError(error.message);
      } else {
        setFormError(getErrorMessage(error, 'Sign in failed. Please try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-head">
        <span className="auth-head__icon" aria-hidden="true">
          {isStaff ? <ShieldCheck size={22} /> : <Building2 size={22} />}
        </span>
        <div>
          <h2>{isStaff ? 'Staff sign in' : 'Customer portal sign in'}</h2>
          <p>
            {isStaff
              ? 'For administrators, operations, field engineers, technical reviewers and final approvers.'
              : 'For hospital and laboratory teams managing their own equipment calibration.'}
          </p>
        </div>
      </div>

      {DEMO_MODE ? (
        <div className="auth-demo-note">
          <DemoModeBadge />
          <span>Demo mode is active. Sign in with any fictional account below — nothing leaves your browser.</span>
        </div>
      ) : null}

      {formError ? (
        <Alert tone="danger" title="Could not sign you in">
          {formError}
        </Alert>
      ) : null}

      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        <Field label="Work email" htmlFor="login-email" required error={fieldErrors.email}>
          <div className="input-with-icon">
            <Mail size={16} aria-hidden="true" />
            <TextInput
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder={isStaff ? 'name@your-lab.example' : 'you@hospital.example'}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              invalid={Boolean(fieldErrors.email)}
            />
          </div>
        </Field>

        <Field label="Password" htmlFor="login-password" required error={fieldErrors.password}>
          <div className="input-with-icon input-with-icon--action">
            <Lock size={16} aria-hidden="true" />
            <TextInput
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              invalid={Boolean(fieldErrors.password)}
            />
            <button
              type="button"
              className="input-action"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
        </Field>

        <Button type="submit" size="lg" block loading={submitting} icon={<ArrowRight size={17} />}>
          {submitting ? 'Signing in…' : isStaff ? 'Sign in to workspace' : 'Sign in to portal'}
        </Button>
      </form>

      {DEMO_MODE ? (
        <section className="demo-accounts" aria-label="Demo accounts">
          <div className="demo-accounts__head">
            <div>
              <h3>Demo accounts</h3>
              <p>
                Shared password: <code>{DEMO_PASSWORD}</code>
              </p>
            </div>
          </div>
          <ul className="demo-accounts__list">
            {demoAccounts.map((account) => (
              <li key={account.email}>
                <button type="button" className="demo-account" onClick={() => fillDemo(account.email)}>
                  <span className="demo-account__main">
                    <span className="demo-account__name">{account.name}</span>
                    <span className="demo-account__email">{account.email}</span>
                    <span className="demo-account__desc">{account.description}</span>
                  </span>
                  <span className="demo-account__use">Use</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="auth-switch">
        {isStaff ? (
          <p>
            Are you a customer? <Link to="/login">Go to the customer portal</Link>
          </p>
        ) : (
          <p>
            MedCalibrate staff? <Link to="/admin/login">Sign in to the staff workspace</Link>
          </p>
        )}
      </div>
    </AuthLayout>
  );
}
