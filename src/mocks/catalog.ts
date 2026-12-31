import { ApiError } from '../services/apiClient';
import type { AuditLogFilters, CategoryFilters } from '../services/gateway';
import type {
  Branch,
  BranchFilters,
  BranchPayload,
  EngineerFilters,
  Equipment,
  EquipmentCategory,
  EquipmentCategoryPayload,
  EquipmentDocument,
  EquipmentDocumentType,
  EquipmentFilters,
  EquipmentHistory,
  EquipmentPayload,
  Organization,
  OrganizationFilters,
  OrganizationPayload,
  OrganizationType,
  PaginatedResult,
  User,
} from '../types/api';
import { EQUIPMENT_DOCUMENT_TYPES, EQUIPMENT_STATUSES, PRIORITIES } from '../types/api';
import {
  forbidden,
  localTodayIso,
  notFound,
  nowIso,
  validationError,
  type BranchRow,
  type DocumentRow,
  type EquipmentRow,
  type MockStore,
  type OrganizationRow,
  type UserRow,
} from './store';
import {
  paginate,
  presentBranch,
  presentCategory,
  presentCertificate,
  presentDocument,
  presentEquipment,
  presentOrganization,
  presentReport,
  presentRequest,
  presentUser,
} from './presenters';

const ORG_TYPES: OrganizationType[] = ['calibration_company', 'customer'];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_FILE_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'];

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function canManageCatalog(actor: UserRow): boolean {
  return actor.role === 'admin' || actor.role === 'customer_service';
}

function isDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function engineerAssignedRequests(store: MockStore, engineerId: number) {
  return store.requests.filter((request) => request.active_assignment?.engineer_id === engineerId);
}

function engineerAssignedEquipmentIds(store: MockStore, engineerId: number): Set<number> {
  const ids = new Set<number>();
  for (const request of engineerAssignedRequests(store, engineerId)) {
    for (const item of request.items) ids.add(item.equipment_id);
  }
  return ids;
}

function engineerBranchIds(store: MockStore, engineerId: number): Set<number> {
  const ids = new Set<number>();
  for (const request of engineerAssignedRequests(store, engineerId)) ids.add(request.branch_id);
  return ids;
}

/* -------------------------------------------------------------------------- */
/* Engineer directory                                                          */
/* -------------------------------------------------------------------------- */

export function listEngineers(
  store: MockStore,
  actor: UserRow,
  filters: EngineerFilters = {},
): PaginatedResult<User> {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  if (filters.is_active !== undefined && typeof filters.is_active !== 'boolean') {
    validationError({ is_active: ['The is active field must be true or false.'] });
  }
  if (filters.search !== undefined) {
    if (typeof filters.search !== 'string') validationError({ search: ['The search field must be a string.'] });
    if (filters.search.length > 100) validationError({ search: ['The search may not be greater than 100 characters.'] });
  }
  let rows = store.users.filter((user) => user.role === 'field_engineer');
  if (filters.is_active === true || filters.is_active === false) {
    rows = rows.filter((user) => user.is_active === filters.is_active);
  }
  const search = filters.search?.trim().toLowerCase();
  if (search) {
    rows = rows.filter((user) =>
      [user.name, user.email, user.phone].some((value) => (value ?? '').toLowerCase().includes(search)),
    );
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  return paginate(rows.map((row) => presentUser(row)), filters.page, filters.per_page);
}

/* -------------------------------------------------------------------------- */
/* Organizations                                                               */
/* -------------------------------------------------------------------------- */

function validateOrganization(store: MockStore, body: Partial<OrganizationPayload>, existingId?: number): Record<string, unknown> {
  const errors: Record<string, string[]> = {};
  const creating = existingId === undefined;

  if (creating || body.name !== undefined) {
    const name = str(body.name);
    if (!name) errors.name = ['The name field is required.'];
    else if (name.length > 255) errors.name = ['The name may not be greater than 255 characters.'];
  }
  if (creating) {
    if (!body.type) errors.type = ['The type field is required.'];
    else if (!ORG_TYPES.includes(body.type)) errors.type = ['The selected type is invalid.'];
  }
  const code = str(body.code);
  if (code !== null) {
    if (code.length > 32) errors.code = ['The code may not be greater than 32 characters.'];
    else if (!/^[A-Za-z0-9_-]+$/.test(code)) errors.code = ['The code may only contain letters, numbers, dashes and underscores.'];
    else if (
      store.organizations.some(
        (org) => org.id !== existingId && (org.code ?? '').toLowerCase() === code.toLowerCase(),
      )
    ) {
      errors.code = ['The code has already been taken.'];
    }
  }
  const email = str(body.email);
  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = ['The email field must be a valid email address.'];
  }
  if (Object.keys(errors).length) validationError(errors);

  const payload: Record<string, unknown> = {};
  if (creating || body.name !== undefined) payload.name = str(body.name);
  if (creating) payload.type = body.type;
  for (const field of ['code', 'email', 'phone', 'address', 'city', 'country', 'contact_person'] as const) {
    if (body[field] !== undefined) payload[field] = str(body[field]);
  }
  if (body.is_active !== undefined) payload.is_active = Boolean(body.is_active);
  return payload;
}

export function listOrganizations(store: MockStore, actor: UserRow, filters: OrganizationFilters = {}): PaginatedResult<Organization> {
  if (actor.role === 'field_engineer') forbidden('This action is unauthorized.');
  let rows = [...store.organizations];
  if (actor.role === 'customer') rows = rows.filter((org) => actor.organization_ids.includes(org.id));
  if (filters.type) rows = rows.filter((org) => org.type === filters.type);
  if (filters.is_active === true || filters.is_active === false) {
    rows = rows.filter((org) => org.is_active === filters.is_active);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((org) =>
      [org.name, org.code, org.city].some((value) => (value ?? '').toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows.map((row) => presentOrganization(store, row)), filters.page, filters.per_page);
}

export function getOrganization(store: MockStore, actor: UserRow, id: number): Organization {
  if (actor.role === 'field_engineer') forbidden('This action is unauthorized.');
  const row = store.findOrganization(id);
  if (!row) notFound('No query results for model [Organization].');
  if (actor.role === 'customer' && !actor.organization_ids.includes(row.id)) forbidden('This action is unauthorized.');
  return presentOrganization(store, row, true);
}

export function createOrganization(store: MockStore, actor: UserRow, body: OrganizationPayload): Organization {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const data = validateOrganization(store, body);
  const timestamp = nowIso();
  const row: OrganizationRow = {
    id: store.nextId('organization'),
    name: data.name as string,
    type: data.type as OrganizationType,
    code: (data.code as string | null) ?? null,
    email: (data.email as string | null) ?? null,
    phone: (data.phone as string | null) ?? null,
    address: (data.address as string | null) ?? null,
    city: (data.city as string | null) ?? null,
    country: (data.country as string | null) ?? null,
    contact_person: (data.contact_person as string | null) ?? null,
    is_active: body.is_active ?? true,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.organizations.push(row);
  store.addAudit(actor, 'organization.created', `Organization ${row.name} created.`, null, null, null, {
    name: row.name,
    type: row.type,
    code: row.code,
  });
  return presentOrganization(store, row);
}

export function updateOrganization(store: MockStore, actor: UserRow, id: number, body: OrganizationPayload): Organization {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const row = store.findOrganization(id);
  if (!row) notFound('No query results for model [Organization].');
  const data = validateOrganization(store, body, id);
  Object.assign(row, data, { type: row.type });
  row.updated_at = nowIso();
  store.addAudit(actor, 'organization.updated', `Organization ${row.name} updated.`, 'Organization', row.id);
  return presentOrganization(store, row);
}

/* -------------------------------------------------------------------------- */
/* Branches                                                                    */
/* -------------------------------------------------------------------------- */

function validateBranch(store: MockStore, body: Partial<BranchPayload>, existing?: BranchRow): Record<string, unknown> {
  const errors: Record<string, string[]> = {};
  const creating = !existing;

  let organizationId: number | undefined = existing?.organization_id;
  if (creating) {
    organizationId = body.organization_id ? Number(body.organization_id) : undefined;
    if (!organizationId) errors.organization_id = ['The organization id field is required.'];
    else if (!store.findOrganization(organizationId)) errors.organization_id = ['The selected organization id is invalid.'];
  }

  if (creating || body.name !== undefined) {
    const name = str(body.name);
    if (!name) errors.name = ['The name field is required.'];
    else if (name.length > 255) errors.name = ['The name may not be greater than 255 characters.'];
  }
  const code = str(body.code);
  if (code !== null) {
    if (code.length > 32) errors.code = ['The code may not be greater than 32 characters.'];
    else if (!/^[A-Za-z0-9_-]+$/.test(code)) errors.code = ['The code may only contain letters, numbers, dashes and underscores.'];
    else if (
      store.branches.some(
        (branch) =>
          branch.id !== existing?.id &&
          branch.organization_id === organizationId &&
          (branch.code ?? '').toLowerCase() === code.toLowerCase(),
      )
    ) {
      errors.code = ['The code has already been taken for this organization.'];
    }
  }
  if (Object.keys(errors).length) validationError(errors);

  const payload: Record<string, unknown> = {};
  if (creating) payload.organization_id = organizationId;
  if (creating || body.name !== undefined) payload.name = str(body.name);
  for (const field of ['code', 'address', 'city', 'phone', 'contact_person'] as const) {
    if (body[field] !== undefined) payload[field] = str(body[field]);
  }
  if (body.is_active !== undefined) payload.is_active = Boolean(body.is_active);
  return payload;
}

export function listBranches(store: MockStore, actor: UserRow, filters: BranchFilters = {}): PaginatedResult<Branch> {
  let rows = [...store.branches];
  if (actor.role === 'customer') {
    rows = rows.filter((branch) => actor.organization_ids.includes(branch.organization_id));
  } else if (actor.role === 'field_engineer') {
    const ids = engineerBranchIds(store, actor.id);
    rows = rows.filter((branch) => ids.has(branch.id));
  }
  if (filters.organization_id) rows = rows.filter((branch) => branch.organization_id === Number(filters.organization_id));
  if (filters.is_active === true || filters.is_active === false) {
    rows = rows.filter((branch) => branch.is_active === filters.is_active);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((branch) =>
      [branch.name, branch.code, branch.city].some((value) => (value ?? '').toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows.map((row) => presentBranch(store, row)), filters.page, filters.per_page);
}

export function getBranch(store: MockStore, actor: UserRow, id: number): Branch {
  const row = store.findBranch(id);
  if (!row) notFound('No query results for model [Branch].');
  if (actor.role === 'customer' && !actor.organization_ids.includes(row.organization_id)) {
    forbidden('This action is unauthorized.');
  }
  if (actor.role === 'field_engineer' && !engineerBranchIds(store, actor.id).has(row.id)) {
    forbidden('This action is unauthorized.');
  }
  return presentBranch(store, row);
}

export function createBranch(store: MockStore, actor: UserRow, body: BranchPayload): Branch {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const data = validateBranch(store, body);
  const timestamp = nowIso();
  const row: BranchRow = {
    id: store.nextId('branch'),
    organization_id: data.organization_id as number,
    name: data.name as string,
    code: (data.code as string | null) ?? null,
    address: (data.address as string | null) ?? null,
    city: (data.city as string | null) ?? null,
    phone: (data.phone as string | null) ?? null,
    contact_person: (data.contact_person as string | null) ?? null,
    is_active: body.is_active ?? true,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.branches.push(row);
  store.addAudit(actor, 'branch.created', `Branch ${row.name} created.`, 'Branch', row.id);
  return presentBranch(store, row);
}

export function updateBranch(store: MockStore, actor: UserRow, id: number, body: BranchPayload): Branch {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const row = store.findBranch(id);
  if (!row) notFound('No query results for model [Branch].');
  const data = validateBranch(store, body, row);
  delete data.organization_id;
  Object.assign(row, data);
  row.updated_at = nowIso();
  store.addAudit(actor, 'branch.updated', `Branch ${row.name} updated.`, 'Branch', row.id);
  return presentBranch(store, row);
}

/* -------------------------------------------------------------------------- */
/* Equipment categories                                                        */
/* -------------------------------------------------------------------------- */

export function listCategories(store: MockStore, _actor: UserRow, filters: CategoryFilters = {}): PaginatedResult<EquipmentCategory> {
  let rows = [...store.categories];
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((category) =>
      [category.name, category.description].some((value) => (value ?? '').toLowerCase().includes(q)),
    );
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows.map((row) => presentCategory(store, row)), filters.page, filters.per_page);
}

export function createCategory(store: MockStore, actor: UserRow, body: EquipmentCategoryPayload): EquipmentCategory {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const errors: Record<string, string[]> = {};
  const name = str(body.name);
  if (!name) errors.name = ['The name field is required.'];
  else if (store.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) errors.name = ['The name has already been taken.'];
  if (Object.keys(errors).length) validationError(errors);
  const timestamp = nowIso();
  const row: EquipmentCategory = {
    id: store.nextId('category'),
    name: name as string,
    description: str(body.description),
    equipment_count: 0,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.categories.push(row);
  store.addAudit(actor, 'equipment_category.created', `Equipment category ${row.name} created.`, 'EquipmentCategory', row.id);
  return presentCategory(store, row);
}

export function updateCategory(store: MockStore, actor: UserRow, id: number, body: EquipmentCategoryPayload): EquipmentCategory {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const row = store.findCategory(id);
  if (!row) notFound('No query results for model [EquipmentCategory].');
  const errors: Record<string, string[]> = {};
  if (body.name !== undefined) {
    const name = str(body.name);
    if (!name) errors.name = ['The name field is required.'];
    else if (store.categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
      errors.name = ['The name has already been taken.'];
    }
  }
  if (Object.keys(errors).length) validationError(errors);
  if (body.name !== undefined) row.name = str(body.name) as string;
  if (body.description !== undefined) row.description = str(body.description);
  row.updated_at = nowIso();
  store.addAudit(actor, 'equipment_category.updated', `Equipment category ${row.name} updated.`, 'EquipmentCategory', row.id);
  return presentCategory(store, row);
}

/* -------------------------------------------------------------------------- */
/* Equipment                                                                   */
/* -------------------------------------------------------------------------- */

function equipmentScope(store: MockStore, actor: UserRow): EquipmentRow[] {
  if (actor.role === 'customer') {
    return store.equipment.filter((item) => actor.organization_ids.includes(item.organization_id));
  }
  if (actor.role === 'field_engineer') {
    const ids = engineerAssignedEquipmentIds(store, actor.id);
    return store.equipment.filter((item) => ids.has(item.id));
  }
  return [...store.equipment];
}

function findScopedEquipment(store: MockStore, actor: UserRow, id: number): EquipmentRow {
  const row = store.findEquipment(id);
  if (!row) notFound('No query results for model [Equipment].');
  if (actor.role === 'customer' && !actor.organization_ids.includes(row.organization_id)) {
    forbidden('This action is unauthorized.');
  }
  if (actor.role === 'field_engineer' && !engineerAssignedEquipmentIds(store, actor.id).has(row.id)) {
    forbidden('This action is unauthorized.');
  }
  return row;
}

export function listEquipment(store: MockStore, actor: UserRow, filters: EquipmentFilters = {}): PaginatedResult<Equipment> {
  let rows = equipmentScope(store, actor);
  if (filters.organization_id) rows = rows.filter((item) => item.organization_id === Number(filters.organization_id));
  if (filters.branch_id) rows = rows.filter((item) => item.branch_id === Number(filters.branch_id));
  if (filters.category_id) rows = rows.filter((item) => item.category_id === Number(filters.category_id));
  if (filters.equipment_operational_status) {
    rows = rows.filter((item) => item.equipment_operational_status === filters.equipment_operational_status);
  }
  const today = localTodayIso();
  if (filters.overdue === true) {
    rows = rows.filter(
      (item) =>
        item.next_calibration_due_date !== null &&
        item.next_calibration_due_date < today &&
        item.equipment_operational_status !== 'retired',
    );
  } else if (filters.overdue === false) {
    rows = rows.filter(
      (item) =>
        item.next_calibration_due_date === null ||
        item.next_calibration_due_date >= today ||
        item.equipment_operational_status === 'retired',
    );
  }
  if (filters.due_before) {
    rows = rows.filter(
      (item) => item.next_calibration_due_date !== null && item.next_calibration_due_date <= (filters.due_before as string),
    );
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((item) =>
      [item.name, item.manufacturer, item.model, item.serial_number, item.asset_tag].some((value) =>
        (value ?? '').toLowerCase().includes(q),
      ),
    );
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows.map((row) => presentEquipment(store, row)), filters.page, filters.per_page);
}

export function getEquipment(store: MockStore, actor: UserRow, id: number): Equipment {
  return presentEquipment(store, findScopedEquipment(store, actor, id), true);
}

function validateEquipment(store: MockStore, body: Partial<EquipmentPayload>, existing?: EquipmentRow): Record<string, unknown> {
  const errors: Record<string, string[]> = {};
  const creating = !existing;
  const organizationId = existing ? existing.organization_id : Number(body.organization_id ?? 0);

  if (creating) {
    if (!body.organization_id) errors.organization_id = ['The organization id field is required.'];
    else if (!store.findOrganization(organizationId)) errors.organization_id = ['The selected organization id is invalid.'];
  }
  if (creating || body.name !== undefined) {
    const name = str(body.name);
    if (!name) errors.name = ['The name field is required.'];
    else if (name.length > 255) errors.name = ['The name may not be greater than 255 characters.'];
  }
  const branchId = body.branch_id !== undefined ? Number(body.branch_id) : existing?.branch_id;
  if (creating || body.branch_id !== undefined) {
    const branch = store.findBranch(branchId);
    if (!branchId) errors.branch_id = ['The branch id field is required.'];
    else if (!branch) errors.branch_id = ['The selected branch id is invalid.'];
    else if (store.findOrganization(organizationId) && branch.organization_id !== organizationId) {
      errors.branch_id = ['The selected branch does not belong to the selected organization.'];
    }
  }
  const categoryId = body.category_id !== undefined ? Number(body.category_id) : existing?.category_id;
  if (creating || body.category_id !== undefined) {
    if (!categoryId) errors.category_id = ['The category id field is required.'];
    else if (!store.findCategory(categoryId)) errors.category_id = ['The selected category id is invalid.'];
  }

  const serial = body.serial_number !== undefined ? str(body.serial_number) : existing?.serial_number ?? null;
  if (creating || body.serial_number !== undefined) {
    if (!serial) errors.serial_number = ['The serial number field is required.'];
    else if (serial.length > 120) errors.serial_number = ['The serial number may not be greater than 120 characters.'];
    else if (
      store.equipment.some(
        (item) =>
          item.id !== existing?.id &&
          item.organization_id === organizationId &&
          item.serial_number.toLowerCase() === serial.toLowerCase(),
      )
    ) {
      errors.serial_number = ['The serial number has already been taken for this organization.'];
    }
  }

  const interval =
    body.calibration_interval_months !== undefined
      ? Number(body.calibration_interval_months)
      : existing?.calibration_interval_months ?? 12;
  if (body.calibration_interval_months !== undefined) {
    if (!Number.isInteger(interval) || interval < 1 || interval > 120) {
      errors.calibration_interval_months = ['The calibration interval must be between 1 and 120 months.'];
    }
  }

  const last =
    body.last_calibration_date !== undefined
      ? str(body.last_calibration_date)
      : existing?.last_calibration_date ?? null;
  const next =
    body.next_calibration_due_date !== undefined
      ? str(body.next_calibration_due_date)
      : existing?.next_calibration_due_date ?? null;
  const today = localTodayIso();
  if (last !== null) {
    if (!isDateString(last)) errors.last_calibration_date = ['The last calibration date must be a valid date.'];
    else if (last > today) errors.last_calibration_date = ['The last calibration date must be a date before or equal to today.'];
  }
  if (next !== null && !isDateString(next)) {
    errors.next_calibration_due_date = ['The next calibration due date must be a valid date.'];
  }
  if (last && next && isDateString(last) && isDateString(next) && next < last) {
    errors.next_calibration_due_date = ['The next calibration due date must be on or after the last calibration date.'];
  }
  if (body.equipment_operational_status !== undefined && !EQUIPMENT_STATUSES.includes(body.equipment_operational_status)) {
    errors.equipment_operational_status = ['The selected operational status is invalid.'];
  }
  if (Object.keys(errors).length) validationError(errors);

  const payload: Record<string, unknown> = {};
  if (creating) payload.organization_id = organizationId;
  if (creating || body.branch_id !== undefined) payload.branch_id = branchId;
  if (creating || body.category_id !== undefined) payload.category_id = categoryId;
  if (creating || body.name !== undefined) payload.name = str(body.name);
  for (const field of ['manufacturer', 'model', 'notes'] as const) {
    if (body[field] !== undefined) payload[field] = str(body[field]);
  }
  if (creating || body.serial_number !== undefined) payload.serial_number = serial;
  if (body.asset_tag !== undefined) payload.asset_tag = str(body.asset_tag);
  if (body.calibration_interval_months !== undefined) payload.calibration_interval_months = interval;
  if (body.last_calibration_date !== undefined) payload.last_calibration_date = last;
  if (body.next_calibration_due_date !== undefined) payload.next_calibration_due_date = next;
  if (body.equipment_operational_status !== undefined) payload.equipment_operational_status = body.equipment_operational_status;
  return payload;
}

export function createEquipment(store: MockStore, actor: UserRow, body: EquipmentPayload): Equipment {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const data = validateEquipment(store, body);
  const timestamp = nowIso();
  const row: EquipmentRow = {
    id: store.nextId('equipment'),
    organization_id: data.organization_id as number,
    branch_id: data.branch_id as number,
    category_id: data.category_id as number,
    name: data.name as string,
    manufacturer: (data.manufacturer as string | null) ?? null,
    model: (data.model as string | null) ?? null,
    serial_number: data.serial_number as string,
    asset_tag: (data.asset_tag as string | null) ?? null,
    calibration_interval_months: data.calibration_interval_months as number,
    last_calibration_date: (data.last_calibration_date as string | null) ?? null,
    next_calibration_due_date: (data.next_calibration_due_date as string | null) ?? null,
    equipment_operational_status: (data.equipment_operational_status as EquipmentRow['equipment_operational_status']) ?? 'operational',
    notes: (data.notes as string | null) ?? null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.equipment.push(row);
  store.addAudit(actor, 'equipment.created', `Equipment ${row.name} created.`, 'Equipment', row.id);
  return presentEquipment(store, row);
}

export function updateEquipment(store: MockStore, actor: UserRow, id: number, body: EquipmentPayload): Equipment {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const row = store.findEquipment(id);
  if (!row) notFound('No query results for model [Equipment].');
  const data = validateEquipment(store, body, row);
  delete data.organization_id;
  Object.assign(row, data);
  row.updated_at = nowIso();
  store.addAudit(actor, 'equipment.updated', `Equipment ${row.name} updated.`, 'Equipment', row.id);
  return presentEquipment(store, row);
}

export function getEquipmentHistory(store: MockStore, actor: UserRow, id: number): EquipmentHistory {
  const row = findScopedEquipment(store, actor, id);
  const requests = store.requests
    .filter((request) => request.items.some((item) => item.equipment_id === id))
    .filter((request) => {
      if (actor.role === 'customer') return actor.organization_ids.includes(request.organization_id);
      if (actor.role === 'field_engineer') return request.active_assignment?.engineer_id === actor.id;
      return true;
    })
    .sort((a, b) => b.id - a.id);
  const requestIds = new Set(requests.map((request) => request.id));
  const reports = store.reports
    .filter((report) => report.equipment_id === id)
    .filter((report) => {
      if (actor.role === 'field_engineer') return report.engineer_id === actor.id;
      if (actor.role === 'customer') {
        return (
          requestIds.has(report.calibration_request_id) &&
          ['SUBMITTED', 'UNDER_TECHNICAL_REVIEW', 'TECHNICALLY_APPROVED', 'FINAL_APPROVED', 'CERTIFICATE_ISSUED'].includes(report.status)
        );
      }
      return true;
    })
    .sort((a, b) => b.id - a.id);
  const certificates = store.certificates
    .filter((cert) => cert.equipment_id === id)
    .filter((cert) => {
      if (actor.role === 'customer') return actor.organization_ids.includes(cert.organization_id);
      if (actor.role === 'field_engineer') return requestIds.has(cert.calibration_request_id);
      return true;
    })
    .sort((a, b) => (b.issued_at ?? '').localeCompare(a.issued_at ?? ''));
  return {
    equipment: presentEquipment(store, row, true),
    requests: requests.map((request) => presentRequest(store, request, actor)),
    reports: reports.map((report) => presentReport(store, report, actor)),
    certificates: certificates.map((cert) => presentCertificate(store, cert)),
  };
}

export function listDocuments(store: MockStore, actor: UserRow, equipmentId: number): EquipmentDocument[] {
  findScopedEquipment(store, actor, equipmentId);
  return store.documents
    .filter((doc) => doc.equipment_id === equipmentId)
    .sort((a, b) => b.id - a.id)
    .map((doc) => presentDocument(store, doc));
}

function canUploadDocument(store: MockStore, actor: UserRow, equipmentId: number): boolean {
  if (canManageCatalog(actor)) return true;
  return actor.role === 'field_engineer' && engineerAssignedEquipmentIds(store, actor.id).has(equipmentId);
}

export function uploadDocument(
  store: MockStore,
  actor: UserRow,
  equipmentId: number,
  payload: { title: string; document_type?: string; file: File | null },
): EquipmentDocument {
  const equipment = store.findEquipment(equipmentId);
  if (!equipment) notFound('No query results for model [Equipment].');
  if (!canUploadDocument(store, actor, equipmentId)) forbidden('This action is unauthorized.');
  const errors: Record<string, string[]> = {};
  const title = str(payload.title);
  if (!title) errors.title = ['The title field is required.'];
  else if (title.length > 255) errors.title = ['The title may not be greater than 255 characters.'];
  const docType = (payload.document_type || 'other') as EquipmentDocumentType;
  if (!EQUIPMENT_DOCUMENT_TYPES.includes(docType)) errors.document_type = ['The selected document type is invalid.'];
  if (!payload.file) {
    errors.file = ['The file field is required.'];
  } else {
    const ext = payload.file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) {
      errors.file = ['The file must be a file of type: pdf, jpg, jpeg, png, doc, docx.'];
    } else if (payload.file.size > MAX_FILE_BYTES) {
      errors.file = ['The file may not be greater than 5120 kilobytes.'];
    }
  }
  if (Object.keys(errors).length) validationError(errors);

  const timestamp = nowIso();
  const row: DocumentRow = {
    id: store.nextId('document'),
    equipment_id: equipmentId,
    title: title as string,
    document_type: docType,
    original_name: (payload.file as File).name,
    mime_type: (payload.file as File).type || 'application/octet-stream',
    file_size: (payload.file as File).size,
    uploaded_by_id: actor.id,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.documents.push(row);
  store.addAudit(actor, 'equipment_document.uploaded', `Document ${row.title} uploaded for equipment ${equipment.name}.`, 'EquipmentDocument', row.id);
  return presentDocument(store, row);
}

export function deleteDocument(store: MockStore, actor: UserRow, documentId: number): void {
  if (!canManageCatalog(actor)) forbidden('This action is unauthorized.');
  const index = store.documents.findIndex((doc) => doc.id === documentId);
  if (index === -1) notFound('No query results for model [EquipmentDocument].');
  const [removed] = store.documents.splice(index, 1);
  store.addAudit(actor, 'equipment_document.deleted', `Document ${removed.title} deleted.`, 'EquipmentDocument', removed.id);
}

export function findDocumentForDownload(store: MockStore, actor: UserRow, documentId: number): EquipmentDocument {
  const row = store.documents.find((doc) => doc.id === documentId);
  if (!row) notFound('The document file is no longer available on the server.');
  findScopedEquipment(store, actor, row.equipment_id);
  return presentDocument(store, row);
}

/* -------------------------------------------------------------------------- */
/* Audit logs (admin only)                                                     */
/* -------------------------------------------------------------------------- */

export function listAuditLogs(store: MockStore, actor: UserRow, filters: AuditLogFilters = {}) {
  if (actor.role !== 'admin') forbidden('This action is unauthorized.');
  let rows = [...store.auditLogs];
  if (filters.action) {
    const action = filters.action;
    if (action.endsWith('*')) {
      const prefix = action.slice(0, -1);
      rows = rows.filter((row) => row.action.startsWith(prefix));
    } else {
      rows = rows.filter((row) => row.action === action);
    }
  }
  if (filters.user_id) rows = rows.filter((row) => row.user_id === Number(filters.user_id));
  if (filters.auditable_type) {
    rows = rows.filter((row) => (row.auditable_type ?? '').toLowerCase() === (filters.auditable_type as string).toLowerCase());
  }
  if (filters.auditable_id) rows = rows.filter((row) => row.auditable_id === Number(filters.auditable_id));
  if (filters.date_from) rows = rows.filter((row) => (row.created_at ?? '').slice(0, 10) >= (filters.date_from as string));
  if (filters.date_to) rows = rows.filter((row) => (row.created_at ?? '').slice(0, 10) <= (filters.date_to as string));
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((row) => (row.description ?? '').toLowerCase().includes(q));
  }
  rows.sort((a, b) => b.id - a.id);
  return paginate(rows, filters.page, filters.per_page ?? 20);
}

export function unsupportedMockAction(): never {
  throw new ApiError('This action is not available in demo mode.', 422, 'DEMO_UNSUPPORTED');
}

// Keep tree-shaking honest about imported enums used for validation elsewhere.
void PRIORITIES;
