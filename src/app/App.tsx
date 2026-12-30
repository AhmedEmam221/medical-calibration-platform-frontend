import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { useAuth } from './auth';
import { AppLayout } from '../layouts/AppLayout';
import { LoginPage } from '../pages/auth/LoginPage';
import { AdminHomePage } from '../pages/admin/AdminHomePage';
import { SchedulePage } from '../pages/admin/SchedulePage';
import { CustomersPage } from '../pages/admin/CustomersPage';
import { CustomerDetailPage } from '../pages/admin/CustomerDetailPage';
import { AuditLogsPage } from '../pages/admin/AuditLogsPage';
import { CustomerHomePage } from '../pages/customer/CustomerHomePage';
import { CustomerBranchesPage } from '../pages/customer/CustomerBranchesPage';
import { RequestsListPage } from '../pages/requests/RequestsListPage';
import { RequestFormPage } from '../pages/requests/RequestFormPage';
import { RequestDetailPage } from '../pages/requests/RequestDetailPage';
import { ReportsListPage } from '../pages/reports/ReportsListPage';
import { ReviewQueuePage } from '../pages/reports/ReviewQueuePage';
import { ReportDetailPage } from '../pages/reports/ReportDetailPage';
import { ReportEditorPage } from '../pages/reports/ReportEditorPage';
import { CertificatesListPage } from '../pages/certificates/CertificatesListPage';
import { CertificateDetailPage } from '../pages/certificates/CertificateDetailPage';
import { EquipmentListPage } from '../pages/equipment/EquipmentListPage';
import { EquipmentDetailPage } from '../pages/equipment/EquipmentDetailPage';
import { EquipmentFormPage } from '../pages/equipment/EquipmentFormPage';
import { TasksListPage } from '../pages/tasks/TasksListPage';
import { TaskDetailPage } from '../pages/tasks/TaskDetailPage';
import { NotificationsPage } from '../pages/shared/NotificationsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import type { Role } from '../types/api';

function FullPageLoading() {
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <div className="boot-screen__brand">
        <span className="brand__mark" aria-hidden="true">
          <Activity size={22} />
        </span>
        <span>
          <strong>MedCalibrate</strong>
          <small>Restoring your session…</small>
        </span>
      </div>
    </div>
  );
}

function RequireAuth({ area }: { area: 'staff' | 'customer' }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) return <FullPageLoading />;
  if (!user) {
    return <Navigate to={area === 'staff' ? '/admin/login' : '/login'} replace state={{ from: location.pathname + location.search }} />;
  }
  if (area === 'customer' && user.role !== 'customer') {
    return <Navigate to="/admin" replace />;
  }
  if (area === 'staff' && user.role === 'customer') {
    return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}

function RoleRoute({ roles, children }: { roles: Role[]; children: React.ReactElement }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) {
    const home = user.role === 'customer' ? '/app' : '/admin';
    return <Navigate to={home} replace />;
  }
  return children;
}

function HomeRedirect() {
  const { user, initializing } = useAuth();
  if (initializing) return <FullPageLoading />;
  if (!user) return <Navigate to="/admin/login" replace />;
  return <Navigate to={user.role === 'customer' ? '/app' : '/admin'} replace />;
}

const OPS_ROLES: Role[] = ['admin', 'customer_service'];
const ADMIN_ONLY: Role[] = ['admin'];

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      <Route path="/admin/login" element={<LoginPage portal="staff" />} />
      <Route path="/login" element={<LoginPage portal="customer" />} />

      {/* Staff / operations workspace. Route guards are UX only; the API enforces authorization. */}
      <Route element={<RequireAuth area="staff" />}>
        <Route path="/admin" element={<AppLayout area="staff" />}>
          <Route index element={<AdminHomePage />} />

          <Route path="requests" element={<RequestsListPage portal="staff" />} />
          <Route
            path="requests/new"
            element={
              <RoleRoute roles={[...OPS_ROLES, 'admin']}>
                <RequestFormPage />
              </RoleRoute>
            }
          />
          <Route path="requests/:id" element={<RequestDetailPage />} />

          <Route
            path="schedule"
            element={
              <RoleRoute roles={OPS_ROLES}>
                <SchedulePage />
              </RoleRoute>
            }
          />

          <Route
            path="reviews"
            element={
              <RoleRoute roles={['admin', 'technical_reviewer', 'final_approver']}>
                <ReviewQueuePage />
              </RoleRoute>
            }
          />
          <Route path="reports" element={<ReportsListPage />} />
          <Route
            path="reports/new"
            element={
              <RoleRoute roles={['admin', 'field_engineer']}>
                <ReportEditorPage />
              </RoleRoute>
            }
          />
          <Route
            path="reports/:id/edit"
            element={
              <RoleRoute roles={['admin', 'field_engineer']}>
                <ReportEditorPage />
              </RoleRoute>
            }
          />
          <Route path="reports/:id" element={<ReportDetailPage />} />

          <Route
            path="tasks"
            element={
              <RoleRoute roles={['admin', 'field_engineer']}>
                <TasksListPage />
              </RoleRoute>
            }
          />
          <Route
            path="tasks/:id"
            element={
              <RoleRoute roles={['admin', 'field_engineer']}>
                <TaskDetailPage />
              </RoleRoute>
            }
          />

          <Route path="certificates" element={<CertificatesListPage portal="staff" />} />
          <Route path="certificates/:id" element={<CertificateDetailPage />} />

          <Route
            path="customers"
            element={
              <RoleRoute roles={OPS_ROLES}>
                <CustomersPage />
              </RoleRoute>
            }
          />
          <Route
            path="customers/:id"
            element={
              <RoleRoute roles={OPS_ROLES}>
                <CustomerDetailPage />
              </RoleRoute>
            }
          />

          <Route path="equipment" element={<EquipmentListPage portal="staff" />} />
          <Route
            path="equipment/new"
            element={
              <RoleRoute roles={OPS_ROLES}>
                <EquipmentFormPage />
              </RoleRoute>
            }
          />
          <Route
            path="equipment/:id/edit"
            element={
              <RoleRoute roles={OPS_ROLES}>
                <EquipmentFormPage />
              </RoleRoute>
            }
          />
          <Route path="equipment/:id" element={<EquipmentDetailPage portal="staff" />} />

          <Route path="notifications" element={<NotificationsPage />} />
          <Route
            path="audit-logs"
            element={
              <RoleRoute roles={ADMIN_ONLY}>
                <AuditLogsPage />
              </RoleRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* Customer portal. The API enforces organization scoping for every request. */}
      <Route element={<RequireAuth area="customer" />}>
        <Route path="/app" element={<AppLayout area="customer" />}>
          <Route index element={<CustomerHomePage />} />
          <Route path="branches" element={<CustomerBranchesPage />} />
          <Route path="equipment" element={<EquipmentListPage portal="customer" />} />
          <Route path="equipment/:id" element={<EquipmentDetailPage portal="customer" />} />
          <Route path="requests" element={<RequestsListPage portal="customer" />} />
          <Route path="requests/new" element={<RequestFormPage />} />
          <Route path="requests/:id" element={<RequestDetailPage />} />
          <Route path="reports/:id" element={<ReportDetailPage />} />
          <Route path="certificates" element={<CertificatesListPage portal="customer" />} />
          <Route path="certificates/:id" element={<CertificateDetailPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
