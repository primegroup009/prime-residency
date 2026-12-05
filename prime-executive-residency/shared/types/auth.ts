export type PermissionKey =
  | 'properties.view'
  | 'properties.manage'
  | 'bookings.view'
  | 'bookings.create'
  | 'bookings.approve'
  | 'bookings.verify_payment'
  | 'bookings.checkin_checkout'
  | 'customers.view'
  | 'customers.manage'
  | 'finance.view_ledger'
  | 'finance.record_receipt'
  | 'finance.record_expense'
  | 'finance.transfer_accounts'
  | 'finance.approve_refunds'
  | 'finance.approve_high_value'
  | 'users.manage'
  | 'roles.manage'
  | 'sessions.revoke'
  | 'audit.view'
  | 'cms.edit'
  | 'theme.manage'
  | 'cms.deploy'
  | 'cms.rollback'
  | 'backups.manage'
  | 'settings.manage'
  | 'inquiries.manage';

export interface RoleDefinition {
  id: number;
  slug: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

export interface StaffUser {
  id: number;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  passwordInitialized: boolean;
  roles: string[];
  directPermissions: PermissionKey[];
  effectivePermissions: PermissionKey[];
  lastLoginAt: string | null;
}

export interface SystemSettings {
  portalRouteSlug: string;
  sessionTtlMinutes: number;
  idleTimeoutMinutes?: number;
  maxFailedLoginAttempts: number;
  lockoutMinutes: number;
}

export interface AuthSessionInfo {
  sessionId: string;
  userId: number;
  email: string;
  deviceLabel: string;
  ipAddress: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
}

export interface AuditLogEntry {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityRef: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}
