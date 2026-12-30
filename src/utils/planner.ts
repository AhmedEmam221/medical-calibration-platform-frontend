import type { CalibrationRequest, Equipment, PaginatedResult } from '../types/api';
import { CALIBRATION_STATUS_META } from './status';

export async function allPages<T extends { id: number }>(load: (page: number) => Promise<PaginatedResult<T>>) {
  const first = await load(1);
  const rows = new Map(first.data.map((item) => [item.id, item]));
  for (let page = 2; page <= first.meta.last_page; page++) {
    for (const item of (await load(page)).data) rows.set(item.id, item);
  }
  return [...rows.values()];
}

// Do calendar arithmetic and formatting in the same timezone for date-only fields.
export function shift(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function weekOf(date: string) {
  const offset = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => shift(date, i - offset));
}

export function shortDate(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

export interface Entry {
  id: number;
  date: string | null;
  time: string;
  title: string;
  subtitle: string;
  status: string;
  tags: string[];
  request?: CalibrationRequest;
  device?: Equipment;
}

export function visit(request: CalibrationRequest): Entry | null {
  const a = request.appointment;
  if (!a?.scheduled_date || a.status === 'CANCELLED' || request.status === 'CANCELLED') return null;
  const needs = !request.active_assignment && request.status === 'SCHEDULED' && a.status === 'SCHEDULED';
  const tags: string[] = [];
  if (needs) tags.push('Unassigned');
  if (
    request.reports.some((r) => ['SUBMITTED', 'UNDER_TECHNICAL_REVIEW'].includes(r.status)) ||
    ['REPORT_SUBMITTED', 'TECHNICAL_REVIEW'].includes(request.status)
  )
    tags.push('Technical review');
  if (
    request.reports.some((r) => r.status === 'TECHNICALLY_APPROVED') ||
    request.status === 'TECHNICALLY_APPROVED'
  )
    tags.push('Final approval');
  const title = request.items[0]?.equipment?.name || request.request_number;
  return {
    request,
    id: request.id,
    date: a.scheduled_date,
    time: a.start_time?.slice(0, 5) || '—',
    title: title + (request.items_count > 1 ? ' +' + (request.items_count - 1) : ''),
    subtitle: [request.request_number, request.organization?.name].filter(Boolean).join(' / '),
    status: needs ? 'Needs engineer' : CALIBRATION_STATUS_META[request.status].label,
    tags,
  };
}

export function deviceEntry(device: Equipment, today: string): Entry {
  const date = device.next_calibration_due_date;
  const status =
    device.equipment_operational_status === 'retired'
      ? 'Retired'
      : !date
        ? 'No due date'
        : date < today
          ? 'Overdue'
          : date <= shift(today, 30)
            ? 'Due in 30 days'
            : 'Up to date';
  return {
    device,
    id: device.id,
    date: status === 'Retired' ? null : date,
    time: '',
    title: device.name,
    subtitle: device.serial_number,
    status,
    tags: [status],
  };
}

export function matches(row: Entry, search: string) {
  const text = [
    row.title,
    row.subtitle,
    row.request?.priority,
    row.request?.branch?.name,
    ...(row.request?.items.flatMap((i) => [i.equipment?.name, i.equipment?.serial_number]) ?? []),
  ];
  return text.join(' ').toLowerCase().includes(search.trim().toLowerCase());
}
