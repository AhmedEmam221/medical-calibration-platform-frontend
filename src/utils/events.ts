/** Lightweight app-wide events used to keep independent UI pieces in sync. */
export const NOTIFICATIONS_CHANGED_EVENT = 'medcalibrate:notifications-changed';

export function notifyNotificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
