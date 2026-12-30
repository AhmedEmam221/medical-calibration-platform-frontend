import { describe, expect, it } from 'vitest';
import { allPages, shift, weekOf, deviceEntry, visit, matches } from './planner';
import type { Equipment, CalibrationRequest, PaginatedResult } from '../types/api';

describe('weekly planning', () => {
  it('keeps Monday through Sunday across years, leap days and DST', () => {
    expect(weekOf('2027-01-03')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(shift('2024-03-01', -1)).toBe('2024-02-29');
    expect(shift('2026-03-08', 1)).toBe('2026-03-09');
  });

  it('keeps earlier dates overdue and includes day 30 but not day 31', () => {
    const status = (date: string | null) =>
      deviceEntry({ next_calibration_due_date: date } as Equipment, '2026-12-31').status;
    expect([null, '2026-12-01', '2026-12-31', '2027-01-30', '2027-01-31'].map(status)).toEqual([
      'No due date',
      'Overdue',
      'Due in 30 days',
      'Due in 30 days',
      'Up to date',
    ]);
  });

  it('counts one visit for several devices, includes every serial and ignores cancellations', () => {
    const request = {
      appointment: { scheduled_date: '2026-12-31', status: 'SCHEDULED' },
      status: 'SCHEDULED',
      items_count: 2,
      items: [{ equipment: { name: 'Monitor' } }, { equipment: { serial_number: 'ECG-987' } }],
      reports: [],
    } as unknown as CalibrationRequest;
    const entry = visit(request)!;
    expect(entry.tags).toEqual(['Unassigned']);
    expect(matches(entry, ' ecg-987 ')).toBe(true);
    expect(visit({ ...request, status: 'CANCELLED' })).toBeNull();
    expect(visit({ ...request, appointment: null })).toBeNull();
    expect(visit({ ...request, appointment: { ...request.appointment!, status: 'CANCELLED' } })).toBeNull();
  });

  it('loads beyond page one and does not repeat records at a page boundary', async () => {
    const items = await allPages(
      async (page) =>
        ({
          data: [{ id: page }, { id: page + 1 }],
          meta: { last_page: 3 },
        }) as PaginatedResult<{ id: number }>,
    );
    expect(items.map((item) => item.id)).toEqual([1, 2, 3, 4]);
  });
});
