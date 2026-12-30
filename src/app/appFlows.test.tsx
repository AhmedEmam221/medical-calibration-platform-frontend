import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { api } from '../services';
import { setStoredSession } from '../services/session';
import { DEMO_PASSWORD } from '../mocks/fixtures';
import { App } from './App';
import { AuthProvider } from './auth';
import { ToastProvider } from './toast';

function renderApp(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <StrictMode>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </StrictMode>
    </MemoryRouter>,
  );
}

/** Signs in through the demo gateway and stores the session like a prior tab visit would. */
async function seedSession(email: string) {
  const result = await api.auth.login({ email, password: DEMO_PASSWORD, device_name: 'vitest' });
  setStoredSession(result.token, result.user);
  return result;
}

const REVIEWER_EMAIL = 'reviewer@demo.medcalibrate.test';
const ENGINEER_EMAIL = 'engineer@demo.medcalibrate.test';

describe('staff sign-in screen', () => {
  it('fills the demo account, signs in and lands on the operations dashboard without storing the password', async () => {
    const user = userEvent.setup();
    renderApp('/admin/login');

    expect(screen.getByRole('heading', { name: 'Staff sign in' })).toBeInTheDocument();
    const demoPanel = screen.getByRole('region', { name: 'Demo accounts' });
    expect(within(demoPanel).getByText(DEMO_PASSWORD)).toBeInTheDocument();

    await user.click(within(demoPanel).getByRole('button', { name: /Omar Khaled/ }));

    const emailInput = screen.getByLabelText(/Work email/) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/^Password/) as HTMLInputElement;
    expect(emailInput.value).toBe('admin@demo.medcalibrate.test');
    expect(passwordInput.value).toBe(DEMO_PASSWORD);

    await user.click(screen.getByRole('button', { name: /Sign in to workspace/ }));

    expect(await screen.findByRole('heading', { name: 'Operations overview' })).toBeInTheDocument();
    await user.click(screen.getByText('Operations metrics and recent activity'));
    expect(
      await screen.findByRole('heading', { name: 'Operations dashboard' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    const token = sessionStorage.getItem('medcalibrate.auth.token');
    expect(token).toMatch(/^demo-token-1-/);
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index) as string;
      expect(sessionStorage.getItem(key)).not.toContain(DEMO_PASSWORD);
    }

    expect(screen.getByText(/Welcome back, Omar/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('You have been signed out.')).toBeInTheDocument();
    expect(screen.queryByText(/Welcome back, Omar/)).not.toBeInTheDocument();
  });

  it('shows a clear error and keeps the user signed out when the password is wrong', async () => {
    const user = userEvent.setup();
    renderApp('/admin/login');

    await user.type(screen.getByLabelText(/Work email/), 'admin@demo.medcalibrate.test');
    await user.type(screen.getByLabelText(/^Password/), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /Sign in to workspace/ }));

    expect(await screen.findByText('Could not sign you in')).toBeInTheDocument();
    expect(screen.getByText('The provided email or password is incorrect.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Staff sign in' })).toBeInTheDocument();
    expect(sessionStorage.getItem('medcalibrate.auth.token')).toBeNull();
  });
});

describe('technical review decision on a report', () => {
  it('requires comments before returning a report, then records the decision and refreshes the report', async () => {
    const user = userEvent.setup();
    await seedSession(REVIEWER_EMAIL);
    renderApp('/admin/reports/3');

    expect(
      await screen.findByRole('heading', { name: 'Outpatient Monitor M-08' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    const decisionGroup = await screen.findByRole('group', { name: 'Review decision' });
    await user.click(within(decisionGroup).getByRole('button', { name: /Return for correction/ }));

    const submitReturn = screen.getByRole('button', { name: /^Return for correction$/ });

    // Submitting with no comments is blocked client-side with the same message the API returns.
    await user.click(submitReturn);
    expect(
      await screen.findByText('Comments are required when returning a report for correction.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Outpatient Monitor M-08')).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Review comments/),
      'Repeat the SpO2 accuracy check with a calibrated simulator and attach the corrected trace.',
    );
    await user.click(screen.getByRole('button', { name: /^Return for correction$/ }));

    expect(
      await screen.findByText('Returned for correction by Dr. Salma Farid', undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    const returnComments = screen.getAllByText(
      'Repeat the SpO2 accuracy check with a calibrated simulator and attach the corrected trace.',
    );
    expect(returnComments.length).toBeGreaterThan(0);
    expect(screen.getByText('Report returned to the engineer for correction.')).toBeInTheDocument();

    // The decision panel is gone because a returned report can no longer be reviewed.
    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Review decision' })).not.toBeInTheDocument();
    });
  });
});

describe('report editor', () => {
  it('highlights a missing parameter name, then saves the draft after it is restored', async () => {
    const user = userEvent.setup();
    await seedSession(ENGINEER_EMAIL);
    renderApp('/admin/reports/1/edit');

    expect(
      await screen.findByRole('heading', { name: 'Edit draft report R-1' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    const parameterInputs = screen.getAllByLabelText(/Parameter name/) as HTMLInputElement[];
    expect(parameterInputs.length).toBeGreaterThan(0);
    const originalParameter = parameterInputs[0].value;
    expect(originalParameter).toBe('Leukocyte count (control)');

    await user.clear(parameterInputs[0]);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Parameter name is required.')).toBeInTheDocument();
    expect(screen.getByText('Please fix the highlighted fields before continuing.')).toBeInTheDocument();
    expect(screen.queryByText('Draft saved.')).not.toBeInTheDocument();

    // Restore the parameter and save again.
    await user.type(screen.getAllByLabelText(/Parameter name/)[0], originalParameter);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Draft saved.', undefined, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Please fix the highlighted fields before continuing.')).not.toBeInTheDocument();
      expect(screen.queryByText('Parameter name is required.')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save & submit for review' })).toBeEnabled();
    expect((screen.getAllByLabelText(/Parameter name/)[0] as HTMLInputElement).value).toBe(originalParameter);
  });
});

describe('calibration planner', () => {
  it('combines search and status, resets empty results and carries the selected device into the form', async () => {
    const user = userEvent.setup();
    await seedSession('customer@demo.medcalibrate.test');
    renderApp('/app');
    const input = await screen.findByRole('searchbox', {name: 'Search equipment'});
    await user.type(input, 'NCH-PM-0001');
    expect(screen.getByRole('button', {name: 'All devices 1'})).toBeInTheDocument();
    expect(screen.getByRole('heading', {name: 'ICU Bedside Monitor 01'})).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name: 'Overdue 0'}));
    expect(screen.getByText('No devices found')).toBeInTheDocument();
    expect(screen.queryByText('Request calibration')).not.toBeInTheDocument();
    await user.click(screen.getByText('Clear filters'));
    await user.click(screen.getByRole('button', {name: /NCH-PM-0001/}));
    await user.click(screen.getByText('Request calibration'));
    expect(await screen.findByRole('checkbox', {name: /ICU Bedside Monitor/})).toBeChecked();
  });

  it('changes weeks and shows the reports for both devices to operations', async () => {
    const user = userEvent.setup();
    await seedSession('admin@demo.medcalibrate.test');
    renderApp('/admin');
    const first = (await screen.findByRole('group', {name:'Scheduled visits'})).firstElementChild?.getAttribute('aria-label');
    if (new Date().getDay() !== 0 && new Date().getDay() < 6) {
      await user.click(screen.getByRole('button', {name: 'Previous week'}));
    }
    await user.click(await screen.findByRole('button', {name: /CR-.*00010/}));
    const panel = within(screen.getByRole('region', {name:'Selected equipment'}));
    expect(panel.getByText('12-Lead ECG Cart ECG-12')).toBeInTheDocument();
    expect(panel.getAllByRole('link', {name: /Certificate issued/i})).toHaveLength(2);
    await user.click(screen.getByRole('button', {name:'Next week'}));
    await user.click(screen.getByRole('button', {name:'Today'}));
    expect(screen.getByRole('group', {name:'Scheduled visits'}).firstElementChild?.getAttribute('aria-label')?.split(',')[0])
      .toBe(first?.split(',')[0]);
  });

  it('redirects customers away from the schedule and clears equipment when the organization changes', async () => {
    const user = userEvent.setup();
    await seedSession('customer@demo.medcalibrate.test');
    renderApp('/admin/schedule');
    expect(await screen.findByRole('heading', {name: 'Nile Care Hospital'})).toBeInTheDocument();
    expect(screen.queryByText('Visit schedule')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', {name: 'Sign out'}));
    await user.click(await screen.findByRole('button', {name: /Tarek Shawky/}));
    await user.click(screen.getByRole('button', {name: /Sign in to portal/}));
    expect(await screen.findByRole('heading', {name: 'Delta Diagnostics Center'})).toBeInTheDocument();
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    expect(screen.queryByText(/NCH-PM-0001/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nile Care Hospital/)).not.toBeInTheDocument();
  });
});
