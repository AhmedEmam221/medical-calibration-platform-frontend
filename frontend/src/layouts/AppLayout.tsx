import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  FileSearch,
  FileText,
  Gauge,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Stethoscope,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../app/auth';
import { useToast } from '../app/toast';
import { DEMO_MODE } from '../config';
import { api } from '../services';
import type { Role } from '../types/api';
import { ROLE_LABELS } from '../utils/status';
import { initials } from '../utils/format';
import { NOTIFICATIONS_CHANGED_EVENT } from '../utils/events';
import { useQuery } from '../hooks/useQuery';
import { DemoModeBadge, LiveModeBadge } from '../components/ui';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

function staffNav(role: Role, base: '/admin'): NavSection[] {
  const requests: NavItem = { to: `${base}/requests`, label: 'Calibration requests', icon: ClipboardList };
  const schedule: NavItem = { to: `${base}/schedule`, label: 'Schedule', icon: CalendarDays };
  const reviews: NavItem = { to: `${base}/reviews`, label: 'Review queue', icon: FileSearch };
  const reports: NavItem = { to: `${base}/reports`, label: 'Reports', icon: FileText };
  const certificates: NavItem = { to: `${base}/certificates`, label: 'Certificates', icon: Award };
  const customers: NavItem = { to: `${base}/customers`, label: 'Customers & branches', icon: Building2 };
  const equipment: NavItem = { to: `${base}/equipment`, label: 'Equipment', icon: Stethoscope };
  const tasks: NavItem = { to: `${base}/tasks`, label: 'Field tasks', icon: Wrench };
  const notifications: NavItem = { to: `${base}/notifications`, label: 'Notifications', icon: Bell };
  const audit: NavItem = { to: `${base}/audit-logs`, label: 'Audit log', icon: History };

  switch (role) {
    case 'admin':
      return [
        { title: 'Operations', items: [{ to: base, label: 'Dashboard', icon: LayoutDashboard, end: true }, requests, schedule, reviews, reports, certificates, tasks] },
        { title: 'Manage', items: [customers, equipment, notifications, audit] },
      ];
    case 'customer_service':
      return [
        { title: 'Operations', items: [requests, schedule, reports, certificates] },
        { title: 'Manage', items: [customers, equipment, notifications] },
      ];
    case 'technical_reviewer':
    case 'final_approver':
      return [
        { title: 'Review', items: [reviews, requests, reports, certificates] },
        { title: 'Reference', items: [equipment, notifications] },
      ];
    case 'field_engineer':
      return [
        { title: 'Field work', items: [{ to: base, label: 'Overview', icon: Gauge, end: true }, { to: `${base}/tasks`, label: 'My tasks', icon: Wrench }, { to: `${base}/equipment`, label: 'My equipment', icon: Stethoscope }, certificates, notifications] },
      ];
    default:
      return [{ items: [requests, notifications] }];
  }
}

function customerNav(base: '/app'): NavSection[] {
  return [
    {
      items: [
        { to: base, label: 'Overview', icon: LayoutDashboard, end: true },
        { to: `${base}/equipment`, label: 'My equipment', icon: Stethoscope },
        { to: `${base}/branches`, label: 'My branches', icon: Building2 },
        { to: `${base}/requests`, label: 'Calibration requests', icon: ClipboardList },
        { to: `${base}/certificates`, label: 'Certificates', icon: Award },
        { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
      ],
    },
  ];
}

function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export function AppLayout({ area }: { area: 'staff' | 'customer' }) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellTick, setBellTick] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  const base = area === 'staff' ? '/admin' : '/app';
  const sections = useMemo<NavSection[]>(() => {
    if (!user) return [];
    return area === 'staff' ? staffNav(user.role, '/admin') : customerNav('/app');
  }, [area, user]);

  const allItems = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const activeItem = useMemo(() => {
    const matches = allItems.filter((item) => isItemActive(item, location.pathname));
    matches.sort((a, b) => b.to.length - a.to.length);
    return matches[0];
  }, [allItems, location.pathname]);

  const notificationsPath = `${base}/notifications`;

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onChange = () => setBellTick((value) => value + 1);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    document.title = `${activeItem?.label ?? 'MedCalibrate'} · MedCalibrate`;
  }, [activeItem]);

  const unread = useQuery(
    user ? `unread:${user.id}:${bellTick}:${location.pathname}` : null,
    () => api.notifications.list({ per_page: 1, unread: true }),
  );
  const unreadCount = unread.data?.meta.unread_count ?? 0;

  if (!user) return null;

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      toast.info('You have been signed out.');
      navigate(area === 'staff' ? '/admin/login' : '/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar__brand">
          <Link to={base} className="brand brand--light">
            <span className="brand__mark" aria-hidden="true">
              <Activity size={20} />
            </span>
            <span className="brand__text">
              <span className="brand__name">MedCalibrate</span>
              <span className="brand__sub">{area === 'staff' ? 'Operations workspace' : 'Customer portal'}</span>
            </span>
          </Link>
          <button type="button" className="icon-btn icon-btn--dark sidebar__close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar__nav">
          {sections.map((section, index) => (
            <div key={section.title ?? index} className="nav-section">
              {section.title ? <div className="nav-section__title">{section.title}</div> : null}
              <ul className="nav-list">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}
                      >
                        <Icon size={17} aria-hidden="true" />
                        <span>{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="sidebar__foot">
          <div className="sidebar__mode">
            {DEMO_MODE ? <DemoModeBadge /> : <LiveModeBadge />}
            <span>{DEMO_MODE ? 'In-browser sample data — no API calls' : 'Connected to the Laravel API'}</span>
          </div>
          <div className="sidebar__org">
            <div className="sidebar__org-label">Signed in as</div>
            <div className="sidebar__org-name">{user.organization?.name ?? 'MedCalibrate platform'}</div>
            <div className="sidebar__org-role">{ROLE_LABELS[user.role]}</div>
          </div>
        </div>
      </aside>

      {sidebarOpen ? (
        <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
      ) : null}

      <div className="main">
        <header className="topbar">
          <div className="topbar__left">
            <button type="button" className="icon-btn topbar__menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={20} aria-hidden="true" />
            </button>
            <div>
              <div className="topbar__title">{activeItem?.label ?? 'MedCalibrate'}</div>
              <div className="topbar__sub">
                {area === 'staff' ? 'Calibration operations workspace' : user.organization?.name ?? 'Customer portal'}
              </div>
            </div>
          </div>

          <div className="topbar__right">
            <span className="topbar__mode" aria-hidden="true">
              <LiveModeBadge />
              <DemoModeBadge />
            </span>
            <Link
              to={notificationsPath}
              className="icon-btn topbar__bell"
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            >
              <Bell size={18} aria-hidden="true" />
              {unreadCount > 0 ? <span className="topbar__bell-count">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
            </Link>
            <div className="topbar__user">
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="topbar__user-text">
                <span className="topbar__user-name">{user.name}</span>
                <span className="topbar__user-role">{ROLE_LABELS[user.role]}</span>
              </span>
            </div>
            <button type="button" className="btn btn--ghost btn--sm topbar__logout" onClick={handleLogout} disabled={loggingOut}>
              <LogOut size={16} aria-hidden="true" />
              <span className="topbar__logout-label">{loggingOut ? 'Signing out…' : 'Sign out'}</span>
            </button>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
