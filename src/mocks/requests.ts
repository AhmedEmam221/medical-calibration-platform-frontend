import type { EngineerTaskFilters } from '../services/gateway';
import type {
  AssignEngineerPayload,
  CalibrationRequest,
  CalibrationRequestFilters,
  CalibrationRequestPayload,
  CalibrationStatus,
  PaginatedResult,
  Priority,
  SchedulePayload,
} from '../types/api';
import { CALIBRATION_STATUSES, PRIORITIES } from '../types/api';
import {
  conflict,
  forbidden,
  localTodayIso,
  notFound,
  nowIso,
  validationError,
  type MockStore,
  type RequestRow,
  type UserRow,
} from './store';
import { paginate, presentRequest } from './presenters';

const CUSTOMER_CANCELLABLE: CalibrationStatus[] = ['NEW', 'UNDER_REVIEW'];
const STAFF_CANCELLABLE: CalibrationStatus[] = ['NEW', 'UNDER_REVIEW', 'SCHEDULED'];
const SCHEDULABLE: CalibrationStatus[] = ['UNDER_REVIEW', 'SCHEDULED'];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function isOps(actor: UserRow): boolean {
  return actor.role === 'admin' || actor.role === 'customer_service';
}

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function canViewRequest(actor: UserRow, row: RequestRow): boolean {
  if (actor.role === 'customer') return actor.organization_ids.includes(row.organization_id);
  return true;
}

function notifyRequestCustomers(
  store: MockStore,
  row: RequestRow,
  actor: UserRow,
  type: string,
  title: string,
  body: string,
  data: Record<string, unknown> = {},
): void {
  const payload = { request_id: row.id, request_number: row.request_number, ...data };
  store.notifyOrganizationCustomers(row.organization_id, type, title, body, payload, actor.id);
  const requester = store.findUser(row.requested_by_id);
  if (requester && requester.role !== 'customer' && requester.id !== actor.id) {
    store.addNotification(requester.id, type, title, body, payload);
  }
}

export function listRequests(
  store: MockStore,
  actor: UserRow,
  filters: CalibrationRequestFilters = {},
): PaginatedResult<CalibrationRequest> {
  let rows = [...store.requests];
  if (actor.role === 'customer') {
    rows = rows.filter((row) => actor.organization_ids.includes(row.organization_id));
  } else if (actor.role === 'field_engineer') {
    rows = rows.filter((row) => row.active_assignment?.engineer_id === actor.id);
  }

  if (filters.status) {
    if (!CALIBRATION_STATUSES.includes(filters.status)) {
      validationError({ status: ['The selected status is invalid.'] });
    }
    rows = rows.filter((row) => row.status === filters.status);
  }
  if (filters.priority) {
    if (!PRIORITIES.includes(filters.priority)) {
      validationError({ priority: ['The selected priority is invalid.'] });
    }
    rows = rows.filter((row) => row.priority === filters.priority);
  }
  if (filters.organization_id) rows = rows.filter((row) => row.organization_id === Number(filters.organization_id));
  if (filters.branch_id) rows = rows.filter((row) => row.branch_id === Number(filters.branch_id));
  if (filters.scheduled_from) {
    rows = rows.filter((row) => row.scheduled_date !== null && row.scheduled_date >= (filters.scheduled_from as string));
  }
  if (filters.scheduled_to) {
    rows = rows.filter((row) => row.scheduled_date !== null && row.scheduled_date <= (filters.scheduled_to as string));
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((row) =>
      [row.request_number, row.description].some((value) => (value ?? '').toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => b.id - a.id);
  return paginate(
    rows.map((row) => presentRequest(store, row, actor)),
    filters.page,
    filters.per_page,
  );
}

export function getRequest(store: MockStore, actor: UserRow, id: number): CalibrationRequest {
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');
  if (!canViewRequest(actor, row)) forbidden('This action is unauthorized.');
  return presentRequest(store, row, actor);
}

export function createRequest(
  store: MockStore,
  actor: UserRow,
  body: CalibrationRequestPayload,
): CalibrationRequest {
  if (!['admin', 'customer_service', 'customer'].includes(actor.role)) {
    forbidden('This action is unauthorized.');
  }
  const errors: Record<string, string[]> = {};

  let organizationId: number | null = null;
  if (actor.role === 'customer') {
    const requested = body.organization_id !== undefined && body.organization_id !== null ? Number(body.organization_id) : null;
    if (requested !== null && !actor.organization_ids.includes(requested)) {
      forbidden('You may only create calibration requests for your own organization.');
    }
    organizationId = requested ?? actor.organization_id;
    if (!organizationId) errors.organization_id = ['Your user account is not linked to an organization.'];
  } else {
    const requested = body.organization_id !== undefined && body.organization_id !== null ? Number(body.organization_id) : null;
    if (!requested) errors.organization_id = ['The organization_id field is required.'];
    else if (!store.findOrganization(requested)) errors.organization_id = ['The selected organization does not exist.'];
    organizationId = requested;
  }

  const branchId = body.branch_id ? Number(body.branch_id) : null;
  const branch = store.findBranch(branchId);
  if (!branchId) errors.branch_id = ['The branch id field is required.'];
  else if (!branch) errors.branch_id = ['The selected branch does not exist.'];
  else if (organizationId && branch.organization_id !== organizationId) {
    errors.branch_id = ['The selected branch does not belong to the selected organization.'];
  }

  const description = str(body.description);
  if (description && description.length > 2000) {
    errors.description = ['The description may not be greater than 2000 characters.'];
  }

  const priority: Priority = body.priority ?? 'NORMAL';
  if (!PRIORITIES.includes(priority)) errors.priority = ['The selected priority is invalid.'];

  const equipmentIds = Array.isArray(body.equipment_ids)
    ? Array.from(new Set(body.equipment_ids.map((id) => Number(id))))
    : [];
  if (equipmentIds.length === 0) {
    errors.equipment_ids = ['At least one equipment item is required.'];
  } else if (equipmentIds.length > 50) {
    errors.equipment_ids = ['A calibration request may contain at most 50 equipment items.'];
  } else {
    for (const equipmentId of equipmentIds) {
      const item = store.findEquipment(equipmentId);
      if (!item || item.organization_id !== organizationId) {
        errors.equipment_ids = ['All selected equipment must belong to the request organization.'];
        break;
      }
      if (item.equipment_operational_status === 'retired') {
        errors.equipment_ids = [`Equipment #${item.id} (${item.name}) is retired and cannot be calibrated.`];
        break;
      }
    }
  }

  if (Object.keys(errors).length) validationError(errors);

  const year = new Date().getFullYear();
  const prefix = `CR-${year}-`;
  const sequence = store.requests.filter((r) => r.request_number.startsWith(prefix)).length + 1;
  const timestamp = nowIso();
  const row: RequestRow = {
    id: store.nextId('request'),
    request_number: `${prefix}${String(sequence).padStart(5, '0')}`,
    organization_id: organizationId as number,
    branch_id: branchId as number,
    requested_by_id: actor.id,
    description,
    priority,
    status: 'NEW',
    scheduled_date: null,
    appointment: null,
    acknowledged_at: null,
    acknowledged_by_id: null,
    work_started_at: null,
    cancellation_reason: null,
    cancelled_at: null,
    cancelled_by_id: null,
    active_assignment: null,
    items: equipmentIds.map((equipmentId) => ({
      id: store.nextId('request_item'),
      equipment_id: equipmentId,
      notes: null,
    })),
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.requests.push(row);
  store.addAudit(actor, 'calibration_request.created', `Calibration request ${row.request_number} created.`, 'CalibrationRequest', row.id, null, {
    request_number: row.request_number,
    organization_id: row.organization_id,
    branch_id: row.branch_id,
    equipment_ids: equipmentIds,
    priority: row.priority,
    status: row.status,
  });
  store.notifyRoles(
    ['admin', 'customer_service'],
    'request.created',
    'New calibration request',
    `Request ${row.request_number} was submitted and is waiting for review.`,
    { request_id: row.id, request_number: row.request_number },
    actor.id,
  );
  return presentRequest(store, row, actor);
}

export function acknowledgeRequest(store: MockStore, actor: UserRow, id: number): CalibrationRequest {
  if (!isOps(actor)) forbidden('This action is unauthorized.');
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');
  if (row.status !== 'NEW') {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Only requests in NEW status can be acknowledged (current status: ${row.status}).`,
      { entity: 'calibration_request', current_status: row.status, target_status: 'UNDER_REVIEW' },
    );
  }
  row.status = 'UNDER_REVIEW';
  row.acknowledged_at = nowIso();
  row.acknowledged_by_id = actor.id;
  row.updated_at = nowIso();
  store.addAudit(actor, 'calibration_request.acknowledged', `Calibration request ${row.request_number} acknowledged.`, 'CalibrationRequest', row.id, { status: 'NEW' }, { status: row.status });
  notifyRequestCustomers(
    store,
    row,
    actor,
    'request.under_review',
    'Calibration request under review',
    `Your calibration request ${row.request_number} is now under review.`,
  );
  return presentRequest(store, row, actor);
}

export function scheduleRequest(
  store: MockStore,
  actor: UserRow,
  id: number,
  body: SchedulePayload,
): CalibrationRequest {
  return scheduleRequestInternal(store, actor, id, body, { allowPastDate: false });
}

/**
 * Seeds historical demo visits (dates already in the past) through the same
 * scheduling logic without the "today or later" rule that applies to live users.
 */
export function seedScheduleRequest(
  store: MockStore,
  actor: UserRow,
  id: number,
  body: SchedulePayload,
): CalibrationRequest {
  return scheduleRequestInternal(store, actor, id, body, { allowPastDate: true });
}

function scheduleRequestInternal(
  store: MockStore,
  actor: UserRow,
  id: number,
  body: SchedulePayload,
  options: { allowPastDate: boolean },
): CalibrationRequest {
  if (!isOps(actor)) forbidden('This action is unauthorized.');
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');

  const errors: Record<string, string[]> = {};
  const scheduledDate = str(body.scheduled_date);
  if (!scheduledDate) errors.scheduled_date = ['The scheduled date field is required.'];
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) errors.scheduled_date = ['The scheduled date must be a valid date.'];
  else if (!options.allowPastDate && scheduledDate < localTodayIso()) errors.scheduled_date = ['The scheduled date must be a date after or equal to today.'];

  const startTime = str(body.start_time);
  const endTime = str(body.end_time);
  if (startTime && !TIME_PATTERN.test(startTime)) errors.start_time = ['The start time must match HH:MM.'];
  if (endTime && !TIME_PATTERN.test(endTime)) errors.end_time = ['The end time must match HH:MM.'];
  if (startTime && endTime && TIME_PATTERN.test(startTime) && TIME_PATTERN.test(endTime) && endTime <= startTime) {
    errors.end_time = ['The end time must be after the start time.'];
  }
  const location = str(body.location);
  if (location && location.length > 255) errors.location = ['The location may not be greater than 255 characters.'];
  const notes = str(body.notes);
  if (notes && notes.length > 1000) errors.notes = ['The notes may not be greater than 1000 characters.'];
  if (Object.keys(errors).length) validationError(errors);

  if (!SCHEDULABLE.includes(row.status)) {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Requests can only be scheduled from UNDER_REVIEW or SCHEDULED status (current status: ${row.status}).`,
      { entity: 'calibration_request', current_status: row.status, target_status: 'SCHEDULED' },
    );
  }

  const fromStatus = row.status;
  const timestamp = nowIso();
  row.appointment = {
    id: row.appointment ? store.nextId('appointment') : store.nextId('appointment'),
    scheduled_date: scheduledDate,
    start_time: startTime,
    end_time: endTime,
    location,
    status: 'SCHEDULED',
    notes,
  };
  row.status = 'SCHEDULED';
  row.scheduled_date = scheduledDate;
  row.updated_at = timestamp;
  store.addAudit(
    actor,
    'calibration_request.scheduled',
    `Calibration request ${row.request_number} scheduled for ${scheduledDate}.`,
    'CalibrationRequest',
    row.id,
    { status: fromStatus },
    { status: row.status, scheduled_date: scheduledDate, start_time: startTime, end_time: endTime, location },
  );
  notifyRequestCustomers(
    store,
    row,
    actor,
    'request.scheduled',
    'Calibration visit scheduled',
    `Calibration request ${row.request_number} is scheduled for ${scheduledDate}.`,
    { appointment_id: row.appointment.id, scheduled_date: scheduledDate },
  );
  return presentRequest(store, row, actor);
}

export function assignEngineer(
  store: MockStore,
  actor: UserRow,
  id: number,
  body: AssignEngineerPayload,
): CalibrationRequest {
  if (!isOps(actor)) forbidden('This action is unauthorized.');
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');

  const engineerId = body.engineer_id ? Number(body.engineer_id) : 0;
  const engineer = store.findUser(engineerId);
  if (!engineerId) {
    validationError({ engineer_id: ['The engineer id field is required.'] });
  } else if (!engineer || engineer.role !== 'field_engineer' || !engineer.is_active) {
    validationError({ engineer_id: ['The selected user is not an active field engineer.'] });
  }
  const notes = str(body.notes);
  if (notes && notes.length > 1000) validationError({ notes: ['The notes may not be greater than 1000 characters.'] });

  if (row.status !== 'SCHEDULED') {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Engineers can only be assigned while the request is SCHEDULED (current status: ${row.status}).`,
      { entity: 'calibration_request', current_status: row.status, allowed_current_statuses: ['SCHEDULED'] },
    );
  }
  const current = row.active_assignment;
  if (current && current.engineer_id === engineerId) {
    conflict('ENGINEER_ALREADY_ASSIGNED', 'This engineer is already actively assigned to the request.', {
      assignment_id: current.id,
      engineer_id: engineerId,
    });
  }

  const timestamp = nowIso();
  if (current) {
    const previousEngineer = store.findUser(current.engineer_id);
    if (previousEngineer) {
      store.addNotification(
        previousEngineer.id,
        'task.unassigned',
        'Task reassigned',
        `Calibration request ${row.request_number} has been reassigned to another engineer.`,
        { request_id: row.id, request_number: row.request_number },
      );
    }
  }
  const assignmentId = store.nextId('assignment');
  row.active_assignment = {
    id: assignmentId,
    engineer_id: engineerId,
    assigned_at: timestamp,
    notes,
  };
  row.updated_at = timestamp;
  store.addAudit(
    actor,
    'calibration_request.engineer_assigned',
    `Engineer ${engineer?.name} assigned to ${row.request_number}.`,
    'CalibrationRequest',
    row.id,
    current ? { assignment_id: current.id, engineer_id: current.engineer_id } : null,
    { assignment_id: assignmentId, engineer_id: engineerId, notes },
  );
  store.addNotification(
    engineerId,
    'task.assigned',
    'New calibration task assigned',
    `You have been assigned to calibration request ${row.request_number}.`,
    { request_id: row.id, request_number: row.request_number },
  );
  return presentRequest(store, row, actor);
}

export function cancelRequest(store: MockStore, actor: UserRow, id: number, reasonInput: string): CalibrationRequest {
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');
  if (isOps(actor)) {
    // allowed by policy
  } else if (actor.role === 'customer' && actor.organization_ids.includes(row.organization_id)) {
    // allowed by policy
  } else {
    forbidden('This action is unauthorized.');
  }

  const reason = String(reasonInput ?? '').trim();
  const errors: Record<string, string[]> = {};
  if (!reason) errors.cancellation_reason = ['The cancellation reason field is required.'];
  else if (reason.length < 3) errors.cancellation_reason = ['The cancellation reason must be at least 3 characters.'];
  else if (reason.length > 1000) errors.cancellation_reason = ['The cancellation reason may not be greater than 1000 characters.'];
  if (Object.keys(errors).length) validationError(errors);

  const allowed = actor.role === 'customer' ? CUSTOMER_CANCELLABLE : STAFF_CANCELLABLE;
  if (!allowed.includes(row.status)) {
    conflict('INVALID_STATE_TRANSITION', `Calibration requests in ${row.status} status cannot be cancelled.`, {
      entity: 'calibration_request',
      current_status: row.status,
      target_status: 'CANCELLED',
      allowed_transitions: allowed,
    });
  }

  const from = row.status;
  const timestamp = nowIso();
  row.status = 'CANCELLED';
  row.cancellation_reason = reason;
  row.cancelled_at = timestamp;
  row.cancelled_by_id = actor.id;
  row.updated_at = timestamp;
  if (row.appointment) row.appointment = { ...row.appointment, status: 'CANCELLED' };
  const assignedEngineerId = row.active_assignment?.engineer_id ?? null;
  row.active_assignment = null;
  if (assignedEngineerId) {
    store.addNotification(
      assignedEngineerId,
      'task.cancelled',
      'Task cancelled',
      `Calibration request ${row.request_number} has been cancelled: ${reason}`,
      { request_id: row.id, request_number: row.request_number },
    );
  }
  store.addAudit(actor, 'calibration_request.cancelled', `Calibration request ${row.request_number} cancelled.`, 'CalibrationRequest', row.id, { status: from }, { status: row.status, reason, cancelled_by_id: actor.id });
  notifyRequestCustomers(
    store,
    row,
    actor,
    'request.cancelled',
    'Calibration request cancelled',
    `Calibration request ${row.request_number} has been cancelled. Reason: ${reason}`,
    { reason },
  );
  return presentRequest(store, row, actor);
}

/* -------------------------------------------------------------------------- */
/* Engineer tasks                                                              */
/* -------------------------------------------------------------------------- */

export function listEngineerTasks(
  store: MockStore,
  actor: UserRow,
  filters: EngineerTaskFilters = {},
): PaginatedResult<CalibrationRequest> {
  if (actor.role !== 'field_engineer' && actor.role !== 'admin') forbidden('This action is unauthorized.');
  let rows = store.requests.filter((row) => row.active_assignment !== null);
  if (actor.role === 'field_engineer') {
    rows = rows.filter((row) => row.active_assignment?.engineer_id === actor.id);
  } else if (filters.engineer_id) {
    rows = rows.filter((row) => row.active_assignment?.engineer_id === Number(filters.engineer_id));
  }
  if (filters.status) {
    if (!CALIBRATION_STATUSES.includes(filters.status as CalibrationStatus)) {
      validationError({ status: ['The selected status is invalid.'] });
    }
    rows = rows.filter((row) => row.status === filters.status);
  }
  if (filters.scheduled_from) {
    rows = rows.filter((row) => row.scheduled_date !== null && row.scheduled_date >= (filters.scheduled_from as string));
  }
  if (filters.scheduled_to) {
    rows = rows.filter((row) => row.scheduled_date !== null && row.scheduled_date <= (filters.scheduled_to as string));
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((row) =>
      [row.request_number, row.description].some((value) => (value ?? '').toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => b.id - a.id);
  return paginate(rows.map((row) => presentRequest(store, row, actor)), filters.page, filters.per_page);
}

export function getEngineerTask(store: MockStore, actor: UserRow, id: number): CalibrationRequest {
  if (actor.role !== 'field_engineer' && actor.role !== 'admin') forbidden('This action is unauthorized.');
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');
  if (
    actor.role === 'field_engineer' &&
    row.active_assignment?.engineer_id !== actor.id
  ) {
    forbidden('This calibration task is not assigned to you.');
  }
  return presentRequest(store, row, actor);
}

export function startTask(store: MockStore, actor: UserRow, id: number): CalibrationRequest {
  const row = store.findRequest(id);
  if (!row) notFound('No query results for model [CalibrationRequest].');
  const isAssigned = row.active_assignment?.engineer_id === actor.id;
  if (actor.role !== 'admin' && !isAssigned) {
    forbidden('Only the assigned engineer can start this task.');
  }
  if (row.status !== 'SCHEDULED') {
    conflict(
      'INVALID_STATE_TRANSITION',
      `Tasks can only be started from SCHEDULED status (current status: ${row.status}).`,
      { entity: 'calibration_request', current_status: row.status, target_status: 'IN_PROGRESS' },
    );
  }
  const timestamp = nowIso();
  row.status = 'IN_PROGRESS';
  row.work_started_at = timestamp;
  row.updated_at = timestamp;
  store.addAudit(actor, 'calibration_request.work_started', `Work started on ${row.request_number}.`, 'CalibrationRequest', row.id, { status: 'SCHEDULED' }, { status: row.status, work_started_at: timestamp });
  store.notifyRoles(
    ['admin', 'customer_service'],
    'task.started',
    'Calibration work started',
    `Engineer ${actor.name} started work on ${row.request_number}.`,
    { request_id: row.id, request_number: row.request_number },
    actor.id,
  );
  return presentRequest(store, row, actor);
}
