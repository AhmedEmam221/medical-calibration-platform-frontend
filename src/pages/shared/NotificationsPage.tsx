import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, CheckCheck, MailOpen } from 'lucide-react';
import { useAuth } from '../../app/auth';
import { useToast } from '../../app/toast';
import { api, getErrorMessage } from '../../services';
import { usePending, useQuery } from '../../hooks/useQuery';
import type { AppNotification, NotificationFilters } from '../../types/api';
import { formatDateTime } from '../../utils/format';
import { baseForRole, certificateLink, equipmentLink, reportLink, requestLink } from '../../utils/links';
import { notifyNotificationsChanged } from '../../utils/events';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  Tabs,
} from '../../components/ui';

function notificationLink(notification: AppNotification, role: Parameters<typeof baseForRole>[0]): { to: string; label: string } | null {
  const data = notification.data ?? {};
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  const reportId = number(data.calibration_report_id) ?? number(data.report_id);
  const certificateId = number(data.certificate_id);
  const requestId = number(data.calibration_request_id) ?? number(data.request_id);
  const equipmentId = number(data.equipment_id);

  if (certificateId) return { to: certificateLink(role, certificateId), label: 'View certificate' };
  if (reportId) return { to: reportLink(role, reportId), label: 'View report' };
  if (requestId) return { to: requestLink(role, requestId), label: 'View request' };
  if (equipmentId) return { to: equipmentLink(role, equipmentId), label: 'View equipment' };
  return null;
}

export function NotificationsPage() {
  const { user } = useAuth();
  const role = user!.role;
  const toast = useToast();
  const pending = usePending();
  const [searchParams, setSearchParams] = useSearchParams();
  const unreadOnly = searchParams.get('filter') === 'unread';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const filters = useMemo<NotificationFilters>(
    () => ({ unread: unreadOnly || undefined, page, per_page: 12 }),
    [unreadOnly, page],
  );

  const query = useQuery(
    `notifications:${user!.id}:${JSON.stringify(filters)}`,
    () => api.notifications.list(filters),
  );

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const unreadCount = query.data?.meta.unread_count ?? 0;

  const markRead = async (notification: AppNotification) => {
    if (notification.is_read) return;
    try {
      await pending.run(`read-${notification.id}`, () => api.notifications.markRead(notification.id));
      notifyNotificationsChanged();
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'The notification could not be marked as read.'));
    }
  };

  const markAll = async () => {
    try {
      const result = await pending.run('read-all', () => api.notifications.markAllRead());
      toast.success(
        result.updated > 0
          ? `${result.updated} notification${result.updated === 1 ? '' : 's'} marked as read.`
          : 'You have no unread notifications.',
      );
      notifyNotificationsChanged();
      query.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Notifications could not be updated.'));
    }
  };

  const pageAll = unreadOnly ? '/admin/notifications' : undefined;
  const base = baseForRole(role);

  return (
    <div className="page">
      <PageHeader
        title="Notifications"
        subtitle="Workflow updates for your account: assignments, scheduled visits, review decisions and issued certificates."
        actions={
          <Button
            variant="secondary"
            icon={<CheckCheck size={16} aria-hidden="true" />}
            disabled={unreadCount === 0}
            loading={pending.pending === 'read-all'}
            onClick={markAll}
          >
            Mark all as read
          </Button>
        }
      />

      <div className="toolbar-row">
        <Tabs
          label="Notification filter"
          value={unreadOnly ? 'unread' : 'all'}
          onChange={(value) => updateParams({ filter: value === 'unread' ? 'unread' : null })}
          items={[
            { key: 'all', label: 'All notifications' },
            { key: 'unread', label: 'Unread', count: unreadCount },
          ]}
        />
        <span className="muted">
          {unreadCount} unread · {query.data?.meta.total ?? 0} shown in this view
        </span>
      </div>

      <Card className="notifications-card">
        {query.loading && !query.data ? (
          <LoadingState label="Loading notifications…" />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={query.reload} title="Could not load notifications" />
        ) : query.data && query.data.data.length === 0 ? (
          <EmptyState
            icon={<Bell size={22} aria-hidden="true" />}
            title={unreadOnly ? 'You are all caught up' : 'No notifications yet'}
            description={
              unreadOnly
                ? 'There are no unread notifications for your account.'
                : 'Updates about your requests, reports and certificates will appear here.'
            }
            action={
              unreadOnly ? (
                <Button variant="secondary" onClick={() => updateParams({ filter: null })}>
                  Show all notifications
                </Button>
              ) : undefined
            }
          />
        ) : query.data ? (
          <>
            <ul className="notification-list" aria-busy={query.loading}>
              {query.data.data.map((notification) => {
                const link = notificationLink(notification, role);
                return (
                  <li key={notification.id} className={`notification ${notification.is_read ? '' : 'is-unread'}`}>
                    <span className="notification__dot" aria-hidden="true">
                      {notification.is_read ? <MailOpen size={16} /> : <Bell size={16} />}
                    </span>
                    <div className="notification__body">
                      <div className="notification__top">
                        <span className="notification__title">{notification.title}</span>
                        {!notification.is_read ? (
                          <span className="notification__new" aria-label="Unread">
                            New
                          </span>
                        ) : null}
                      </div>
                      <p className="notification__text">{notification.body}</p>
                      <div className="notification__meta">
                        <span>{formatDateTime(notification.created_at)}</span>
                        <span className="notification__actions">
                          {link ? (
                            <Link to={link.to} className="link-action">
                              {link.label}
                            </Link>
                          ) : null}
                          {!notification.is_read ? (
                            <button
                              type="button"
                              className="link-action link-action--button"
                              onClick={() => {
                                void markRead(notification);
                              }}
                              disabled={pending.pending === `read-${notification.id}`}
                            >
                              Mark as read
                            </button>
                          ) : null}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination
              meta={query.data.meta}
              disabled={query.loading}
              onPageChange={(nextPage) => updateParams({ page: nextPage > 1 ? String(nextPage) : null })}
            />
            {query.error ? <ErrorState error={query.error} onRetry={query.reload} title="Could not refresh notifications" /> : null}
          </>
        ) : null}
      </Card>
      {pageAll ? null : (
        <p className="muted page-note">
          Looking for a request? <Link to={`${base}/requests`}>Open your request list</Link>.
        </p>
      )}
    </div>
  );
}
