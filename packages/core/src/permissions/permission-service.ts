/**
 * Permission evaluation service for role-based access control
 */

import { UserContext, /* Permission, */ PermissionError } from '../types/base';

export const VISIT_PERMISSIONS = {
  CREATE: 'visits:create',
  READ: 'visits:read',
  UPDATE: 'visits:update',
  COMPLETE: 'visits:complete',
  CANCEL: 'visits:cancel',
  DELETE: 'visits:delete',
} as const;

export interface PermissionRule {
  resource: string;
  action: 'create' | 'read' | 'update' | 'delete' | 'cancel' | 'complete';
  conditions?: PermissionCondition[];
}

 

export interface PermissionCondition {
  field: string;
  operator: 'equals' | 'in' | 'contains';
  value: unknown;
}

/**
 * Permission evaluation service
 */
export class PermissionService {
  private rolePermissions: Map<string, Set<string>>;

  constructor() {
    this.rolePermissions = new Map();
    this.initializeDefaultPermissions();
  }

  /**
   * Initialize default role-permission mappings
   */
  private initializeDefaultPermissions(): void {
    // Super Admin - full access
    this.rolePermissions.set('SUPER_ADMIN', new Set(['*:*']));

    // Org Admin - organization-wide access
    const orgAdminPermissions = new Set([
      'clients:*',
      'caregivers:*',
      'staff:*',
      'schedules:*',
      'visits:*',
      'visits:cancel',
      'visits:delete',
      'assignments:*',
      'care-plans:*',
      'tasks:*',
      'notes:*',
      'billing:*',
      'payroll:*',
      'reports:*',
      'settings:*',
      'compliance:read',
      'compliance:write',
      'audit-logs:read',
      'admin:access',
      'admin:state-config',
      'admin:data-access',
      'admin:compliance',
      'messages:*',
    ]);
    this.rolePermissions.set('ORG_ADMIN', orgAdminPermissions);

    // ADMIN - MVP canonical alias for organization-wide full access
    this.rolePermissions.set('ADMIN', new Set(orgAdminPermissions));

    // Branch Admin - branch-level access
    this.rolePermissions.set(
      'BRANCH_ADMIN',
      new Set([
        'clients:read',
        'clients:update',
        'clients:delete',
        'caregivers:*',
        'staff:read',
        'schedules:*',
        'visits:read',
        'visits:create',
        'visits:update',
        'visits:cancel',
        'visits:delete',
        'reports:read',
        'compliance:read',
        'messages:*',
      ])
    );

    // Coordinator - operational access (visits, assignments, caregiver management, client records)
    this.rolePermissions.set(
      'COORDINATOR',
      new Set([
        'clients:create',
        'clients:read',
        'clients:update',
        'clients:delete',
        'caregivers:create',
        'caregivers:read',
        'caregivers:update',
        'caregivers:delete',
        'assignments:*',
        'schedules:*',
        'visits:*',
        'visits:cancel',
        'visits:delete',
        'care-plans:*',
        'tasks:*',
        'compliance:read',
        'messages:*',
      ])
    );

    // Scheduler - scheduling focus
    this.rolePermissions.set(
      'SCHEDULER',
      new Set([
        'clients:read',
        'caregivers:read',
        'schedules:*',
        'visits:read',
        'messages:*',
      ])
    );

    // Caregiver - field staff access (assigned visits, complete visits, own profile)
    this.rolePermissions.set(
      'CAREGIVER',
      new Set([
        'clients:read',
        'schedules:read',
        'visits:read',
        'visits:update',
        'visits:complete',
        'caregivers:read-own',
        'profile:read',
        'care-plans:read',
        'tasks:read',
        'tasks:update',
        'tasks:complete',
        'notes:create',
        'notes:read',
        // Caregivers only see threads explicitly assigned to them (enforced in service)
        'messages:view',
        'messages:send',
        // Self-managed availability
        'availability:read-own',
        'availability:update-own',
      ])
    );

    // Family - limited client access + family portal features (linked client only)
    const familyPermissions = new Set([
      'clients:read',
      'care-plans:read',
      'notes:read',
      'visits:read',
      'family-portal:view',
      'activity-feed:view',
      'notifications:view',
      'notifications:send',
      'messages:view',
      'messages:send',
      'messages:create',
    ]);
    this.rolePermissions.set('FAMILY', familyPermissions);

    // FAMILY_MEMBER - MVP canonical alias for family portal access (linked client only)
    this.rolePermissions.set('FAMILY_MEMBER', new Set(familyPermissions));

    // CLIENT - direct client portal access (self-view only).
    // Least privilege / HIPAA minimum necessary: every endpoint granted here
    // enforces per-client scoping (client_id === context.directClientId) server-side.
    this.rolePermissions.set(
      'CLIENT',
      new Set([
        'clients:read',
        'client-portal:view',
        'family-portal:view',
        'care-plans:read',
        'visits:read',
        'notes:read',
        'notifications:view',
        'activity-feed:view',
        'messages:view',
        'messages:send',
        'messages:create',
      ])
    );

    // Billing - financial access
    this.rolePermissions.set(
      'BILLING',
      new Set([
        'clients:read',
        'visits:read',
        'billing:*',
        'invoices:*',
        'reports:read',
      ])
    );

    // HR - personnel access
    this.rolePermissions.set(
      'HR',
      new Set([
        'staff:*',
        'caregivers:*',
        'training:*',
        'certifications:*',
        'payroll:*',
      ])
    );

    // Auditor - read-only compliance access
    this.rolePermissions.set(
      'AUDITOR',
      new Set([
        'clients:read',
        'caregivers:read',
        'visits:read',
        'compliance:read',
        'audit-logs:read',
        'reports:read',
      ])
    );

    // Read-only - minimal access
    this.rolePermissions.set(
      'READ_ONLY',
      new Set(['clients:read', 'reports:read'])
    );

    // Nurse roles are read-only except clinical documentation (notes:create, incidents:create) and care-team messaging (messages:send), per wdvf3acujt.
    // Nurse - clinical care access
    this.rolePermissions.set(
      'NURSE',
      new Set([
        'clients:read',
        'care-plans:read',
        'visits:read',
        'tasks:read',
        'notes:create',
        'notes:read',
        'incidents:read',
        'incidents:create',
        'messages:view',
        'messages:send',
      ])
    );

    // Registered Nurse (RN) - same as NURSE
    this.rolePermissions.set(
      'NURSE_RN',
      new Set([
        'clients:read',
        'care-plans:read',
        'visits:read',
        'tasks:read',
        'notes:create',
        'notes:read',
        'incidents:read',
        'incidents:create',
        'messages:view',
        'messages:send',
      ])
    );

    // Licensed Practical Nurse (LPN) - same as NURSE
    this.rolePermissions.set(
      'NURSE_LPN',
      new Set([
        'clients:read',
        'care-plans:read',
        'visits:read',
        'tasks:read',
        'notes:create',
        'notes:read',
        'incidents:read',
        'incidents:create',
        'messages:view',
        'messages:send',
      ])
    );

    // Clinical staff - same as NURSE
    this.rolePermissions.set(
      'CLINICAL',
      new Set([
        'clients:read',
        'care-plans:read',
        'visits:read',
        'tasks:read',
        'notes:create',
        'notes:read',
        'incidents:read',
        'incidents:create',
        'messages:view',
        'messages:send',
      ])
    );
  }

  /**
   * Check if user has permission for a (resource, action) pair
   */
  check(context: UserContext, resource: string, action: string): boolean {
    return this.hasPermission(context, `${resource}:${action}`);
  }

  /**
   * Check if user has permission
   */
  hasPermission(context: UserContext, permission: string): boolean {
    // Check explicit permissions
    if (context.permissions.includes(permission) || context.permissions.includes('*:*')) {
      return true;
    }

    const [resource] = permission.split(':');
    if (context.permissions.includes(`${resource}:*`)) {
      return true;
    }

    // Check role-based permissions
    for (const role of context.roles) {
      const rolePerms = this.rolePermissions.get(role);
      if (rolePerms === undefined) continue;

      // Wildcard check
      if (rolePerms.has('*:*')) {
        return true;
      }

      // Exact match
      if (rolePerms.has(permission)) {
        return true;
      }

      // Resource wildcard (e.g., "clients:*" matches "clients:read")
      const [resource] = permission.split(':');
      if (rolePerms.has(`${resource}:*`)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Assert permission or throw error
   */
  requirePermission(context: UserContext | null, permission: string): void {
    if (context === null) {
      throw new PermissionError(
        `Invalid user context`,
        { permission }
      );
    }
    if (!this.hasPermission(context, permission)) {
      throw new PermissionError(
        `Permission denied: ${permission}`,
        { userId: context.userId, permission }
      );
    }
  }

  /**
   * Check multiple permissions (all required)
   */
  hasAllPermissions(context: UserContext, permissions: string[]): boolean {
    return permissions.every((p) => this.hasPermission(context, p));
  }

  /**
   * Check multiple permissions (any required)
   */
  hasAnyPermission(context: UserContext, permissions: string[]): boolean {
    return permissions.some((p) => this.hasPermission(context, p));
  }

  /**
   * Get all permissions for a set of roles
   * Merges permissions from multiple roles and returns as array
   */
  getPermissionsForRoles(roles: string[]): string[] {
    const allPermissions = new Set<string>();

    for (const role of roles) {
      const rolePerms = this.rolePermissions.get(role);
      if (rolePerms !== undefined) {
        for (const perm of rolePerms) {
          allPermissions.add(perm);
        }
      }
    }

    return Array.from(allPermissions);
  }

  /**
   * Filter entities based on organizational scope
   */
  filterByScope<T extends { organizationId?: string; branchId?: string }>(
    context: UserContext,
    entities: T[]
  ): T[] {
    // Super admins see everything
    if (context.roles.includes('SUPER_ADMIN')) {
      return entities;
    }

    // Filter by organization
    return entities.filter((entity) => {
      if (entity.organizationId !== context.organizationId) {
        return false;
      }

      // Branch-level filtering
      if (
        entity.branchId !== undefined &&
        entity.branchId.length > 0 &&
        context.branchIds.length > 0
      ) {
        return context.branchIds.includes(entity.branchId);
      }

      return true;
    });
  }
}

/**
 * Singleton instance
 */
let permissionServiceInstance: PermissionService | null = null;

export function getPermissionService(): PermissionService {
  permissionServiceInstance ??= new PermissionService();
  return permissionServiceInstance;
}
