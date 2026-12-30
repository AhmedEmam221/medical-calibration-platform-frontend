import type { Role } from '../types/api';

export function baseForRole(role: Role): '/admin' | '/app' {
  return role === 'customer' ? '/app' : '/admin';
}

export function requestLink(role: Role, id: number): string {
  return `${baseForRole(role)}/requests/${id}`;
}

export function equipmentLink(role: Role, id: number): string {
  return `${baseForRole(role)}/equipment/${id}`;
}

export function reportLink(role: Role, id: number): string {
  return `${baseForRole(role)}/reports/${id}`;
}

export function certificateLink(role: Role, id: number): string {
  return `${baseForRole(role)}/certificates/${id}`;
}

export function canCreateRequest(role: Role): boolean {
  return role === 'admin' || role === 'customer_service' || role === 'customer';
}

export function canManageRequests(role: Role): boolean {
  return role === 'admin' || role === 'customer_service';
}

export function canManageCatalog(role: Role): boolean {
  return role === 'admin' || role === 'customer_service';
}
