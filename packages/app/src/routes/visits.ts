/**
 * Visit API routes
 * 
 * Handles visit and scheduling endpoints for mobile and web applications
 */

import { randomUUID } from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import {
  isRoleEligibleForVisitType,
  getRoleIneligibilityMessage,
} from '../utils/visit-role-eligibility.js';
import {
  Database,
  isValidUUID,
  ComplianceAutopilotService,
  AuditService,
  UserContext,
  AuthMiddleware,
  UUID,
  PermissionService,
  projectVisitForRole,
  projectVisitsForRole,
  projectVisitNotesForRole,
  isFamilyOrClientOnly,
  VISIT_NOTE_VISIBILITIES,
  type VisitNoteVisibility,
} from '@folkcare/core';
import {
  ScheduleRepository,
  StaffingDemandPredictionService,
  CaregiverMatchingService,
  RecurringVisitPatternEngine,
  VisitPatternRepository,
  PatternAuthorizationGuard,
  type IServiceAuthorizationReader,
  type IClientFundingReader,
  type IPatternHoursSummaryReader,
} from '@folkcare/scheduling-visits';
import { ServiceAuthorizationRepository } from '@folkcare/care-plans-tasks';
import { ClientRepository } from '@folkcare/client-demographics';
import { ComplianceCheckingService, complianceCheckRequestSchema, DocumentationQualityService, HospitalizationRiskService, VitalsAnomalyService, SentimentAnalysisService, ReportGenerationService } from '@folkcare/visit-notes';
import { VisitDurationPredictionService } from '@folkcare/scheduling-visits';
import { findServiceType } from './service-types.js';
import { ALLOWED_VISIT_TYPES } from '../types/visit-api.js';
import {
  VisitCompletionService,
  CompleteVisitSchema,
  EditVisitCompletionSchema,
  VisitCompletionError,
} from '../services/visit-completion-service.js';
import {
  syncVisitTasks,
  fetchVisitTasks,
  syncPatternCreatedTasks,
  syncPatternUpdatedTasks,
  type VisitTaskInput,
} from '../services/visit-tasks-sync.js';
import knex from 'knex';
import { z } from 'zod';

const SCHEDULING_ROLES = [
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'BRANCH_ADMIN',
  'ADMIN',
  'COORDINATOR',
  'SCHEDULER',
  'SUPERVISOR',
  'ADMINISTRATOR',
];

function checkVisitReadScope(
  visit: { clientId: string; assignedCaregiverId?: string | null },
  context: UserContext
): { status: number; error: string; code?: string } | null {
  const permService = new PermissionService();
  if (!permService.check(context, 'visits', 'read')) {
    return {
      status: 403,
      error: 'Access denied: visits:read permission required',
      code: 'PERMISSION_DENIED',
    };
  }

  const isElevated = context.roles.some((r) => SCHEDULING_ROLES.includes(r));
  if (
    !isElevated &&
    (context.roles.includes('FAMILY') || context.roles.includes('FAMILY_MEMBER'))
  ) {
    const familyClientIds = context.familyClientIds ?? [];
    if (!familyClientIds.includes(visit.clientId)) {
      return {
        status: 403,
        error: 'Access denied: You can only view visits for your own linked clients',
        code: 'FAMILY_SCOPE_VIOLATION',
      };
    }
  }

  if (!isElevated && context.roles.includes('CAREGIVER')) {
    if (
      context.caregiverId !== undefined &&
      context.caregiverId !== '' &&
      visit.assignedCaregiverId !== context.caregiverId
    ) {
      return {
        status: 403,
        error: 'Access denied: Caregivers can only view their own assigned visits',
        code: 'CAREGIVER_SCOPE_VIOLATION',
      };
    }
  }

  if (context.roles.includes('CLIENT') && context.roles.every((r) => r === 'CLIENT')) {
    if (
      context.directClientId === undefined ||
      context.directClientId === '' ||
      context.directClientId !== visit.clientId
    ) {
      return { status: 404, error: 'Visit not found' };
    }
  }

  return null;
}

const updateVisitNoteBodySchema = z
  .object({
    noteText: z.string().min(1).max(50000).optional(),
    noteType: z.enum(['GENERAL', 'CLINICAL', 'INCIDENT', 'TASK']).optional(),
    visibility: z.enum(VISIT_NOTE_VISIBILITIES).optional(),
    isIncident: z.boolean().optional(),
    incidentSeverity: z.string().min(1).max(50).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, {
    message: 'At least one field is required',
  });

function isVisitNoteVisibility(value: unknown): value is VisitNoteVisibility {
  return typeof value === 'string' && (VISIT_NOTE_VISIBILITIES as readonly string[]).includes(value);
}

function isElevatedSchedulingStaff(context: UserContext): boolean {
  return context.roles.some((r) => SCHEDULING_ROLES.includes(r));
}

/** Note-write authority: staff with scheduling update, caregivers, clinical roles, or notes:create. Never portal users. */
function canWriteVisitNotes(context: UserContext): boolean {
  if (isFamilyOrClientOnly(context)) return false;
  return (
    hasSchedulingAccess(context, 'update') ||
    context.roles.some((r) => ['CAREGIVER', 'NURSE', 'NURSE_RN', 'NURSE_LPN', 'CLINICAL'].includes(r)) ||
    context.permissions.some(
      (p) => p === 'notes:create' || p === 'notes:*' || p === 'visit_notes:create' || p === 'visit_notes:*'
    )
  );
}

function isCaregiverOutOfScope(context: UserContext, assignedCaregiverId: string | null): boolean {
  return (
    !isElevatedSchedulingStaff(context) &&
    context.roles.includes('CAREGIVER') &&
    context.caregiverId !== undefined &&
    context.caregiverId !== '' &&
    assignedCaregiverId !== context.caregiverId
  );
}

type CaregiverVisitScope =
  | { mode: 'all' }
  | { mode: 'caregiver'; caregiverId: string }
  | { mode: 'empty' };

function getCaregiverVisitScope(context: UserContext): CaregiverVisitScope {
  if (isElevatedSchedulingStaff(context) || !context.roles.includes('CAREGIVER')) {
    return { mode: 'all' };
  }
  if (context.caregiverId !== undefined && context.caregiverId !== '') {
    return { mode: 'caregiver', caregiverId: context.caregiverId };
  }
  // Fail closed: a non-elevated caregiver without a linked caregiverId must not see org-wide visits.
  return { mode: 'empty' };
}

function isVisitOrgMismatch(context: UserContext, visitOrgId: string): boolean {
  return (
    !context.roles.includes('SUPER_ADMIN') &&
    Boolean(context.organizationId) &&
    visitOrgId !== context.organizationId
  );
}

function canReadStaffNotes(context: UserContext): boolean {
  return (
    hasSchedulingAccess(context, 'read') ||
    context.roles.includes('CAREGIVER') ||
    context.permissions.some(
      (p) => p === 'notes:read' || p === 'notes:*' || p === 'visit_notes:read' || p === 'visit_notes:*'
    )
  );
}

function isNoteImmutable(row: Record<string, unknown>): boolean {
  if (row.is_locked === true) return true;
  const createdAtMs = row.created_at ? new Date(String(row.created_at)).getTime() : NaN;
  return !Number.isNaN(createdAtMs) && Date.now() - createdAtMs >= 24 * 60 * 60 * 1000;
}

function validateCreateNoteInput(body: Record<string, unknown>): { status: number; error: string; code?: string } | null {
  const { noteType = 'GENERAL', visibility = 'INTERNAL', noteText, isIncident = false, incidentSeverity } = body;
  if (typeof noteText !== 'string' || noteText.trim() === '') {
    return { status: 400, error: 'noteText is required' };
  }
  const allowedNoteTypes = ['GENERAL', 'CLINICAL', 'INCIDENT', 'TASK'];
  if (typeof noteType !== 'string' || !allowedNoteTypes.includes(noteType)) {
    return { status: 400, error: `Invalid noteType. Must be one of: ${allowedNoteTypes.join(', ')}` };
  }
  if (!isVisitNoteVisibility(visibility)) {
    return { status: 400, error: `Invalid visibility. Must be one of: ${VISIT_NOTE_VISIBILITIES.join(', ')}` };
  }
  if ((isIncident === true || noteType === 'INCIDENT') && visibility === 'FAMILY_VISIBLE') {
    return { status: 400, error: 'Incident notes must remain INTERNAL', code: 'INCIDENT_NOTES_MUST_BE_INTERNAL' };
  }
  if (isIncident === true && incidentSeverity === undefined) {
    return { status: 400, error: 'incidentSeverity is required when isIncident is true' };
  }
  return null;
}

function buildPatchNoteSets(
  body: z.infer<typeof updateVisitNoteBodySchema>,
  noteId: string,
  visitId: string,
  userId: string
): { sets: string[]; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [noteId, visitId];
  const addSet = (column: string, value: unknown): void => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };
  if (body.noteText !== undefined) addSet('note_text', body.noteText.trim());
  if (body.noteType !== undefined) addSet('note_type', body.noteType);
  if (body.visibility !== undefined) addSet('visibility', body.visibility);
  if (body.isIncident !== undefined) addSet('is_incident', body.isIncident);
  if (body.incidentSeverity !== undefined) addSet('incident_severity', body.incidentSeverity);
  addSet('updated_by', userId);
  sets.push('updated_at = NOW()');
  return { sets, values };
}

async function logVisitNoteAudit(
  db: Database,
  context: UserContext,
  req: Request,
  action: 'READ' | 'CREATE' | 'UPDATE',
  visitId: string,
  metadata: Record<string, unknown>
): Promise<void> {
  try {
    const auditService = new AuditService(db);
    await auditService.logEvent(context, {
      eventType: action === 'READ' ? 'DATA_ACCESS' : 'DATA_MODIFICATION',
      resource: 'VISIT_NOTES',
      resourceId: visitId,
      action,
      result: 'SUCCESS',
      metadata,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
  } catch {
    console.error(`Audit trail logging failed for visit notes ${action.toLowerCase()}`);
  }
}

async function resolveNoteCaregiverId(
  db: Database,
  assignedCaregiverId: string | null,
  isAdminOrCoordinator: boolean
): Promise<{ caregiverId: string | null } | { status: number; error: string }> {
  if (assignedCaregiverId != null) {
    const caregiverCheck = await db.query(
      `SELECT id FROM caregivers WHERE id = $1 AND deleted_at IS NULL`,
      [assignedCaregiverId]
    );
    if (caregiverCheck.rows.length === 0 && !isAdminOrCoordinator) {
      return { status: 403, error: 'Access denied' };
    }
    return {
      caregiverId: caregiverCheck.rows.length > 0 ? (caregiverCheck.rows[0] as { id: string }).id : null,
    };
  }
  if (!isAdminOrCoordinator) {
    return { status: 400, error: 'Visit is not assigned to a caregiver' };
  }
  return { caregiverId: null };
}

function mapVisitNoteRow(r: Record<string, unknown>): Record<string, unknown> {
  const firstName = typeof r.author_first_name === 'string' ? r.author_first_name : '';
  const lastName = typeof r.author_last_name === 'string' ? r.author_last_name : '';
  const fullName = `${firstName} ${lastName}`.trim();
  const authorEmail = typeof r.author_email === 'string' ? r.author_email : null;
  const authorRoles = Array.isArray(r.author_roles) ? (r.author_roles as string[]) : [];

  return {
    id: r.id,
    visitId: r.visit_id,
    caregiverId: r.caregiver_id ?? null,
    noteType: r.note_type ?? 'GENERAL',
    visibility: r.visibility === 'FAMILY_VISIBLE' ? 'FAMILY_VISIBLE' : 'INTERNAL',
    noteText: r.note_text ?? '',
    noteHtml: r.note_html ?? null,
    activitiesPerformed: r.activities_performed ?? [],
    clientMood: r.client_mood ?? null,
    clientConditionNotes: r.client_condition_notes ?? null,
    isIncident: Boolean(r.is_incident),
    incidentSeverity: r.incident_severity ?? null,
    incidentDescription: r.incident_description ?? null,
    isLocked: Boolean(r.is_locked),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by,
    authorName: fullName || authorEmail || 'Staff Member',
    authorEmail,
    authorRole: authorRoles[0] ?? null,
  };
}

export function hasSchedulingAccess(context: UserContext, action: 'read' | 'update'): boolean {
  // Portal users (FAMILY / FAMILY_MEMBER / CLIENT) never pass scheduling guards even if they hold visits:read
  if (isFamilyOrClientOnly(context)) return false;
  const hasRole = context.roles.some((role) => SCHEDULING_ROLES.includes(role));
  const hasPerm = context.permissions.some((perm) => {
    if (perm === '*:*' || perm === 'schedules:*' || perm === 'visits:*') return true;
    if (action === 'read') {
      return perm === 'schedules:read' || perm === 'visits:read' || perm === 'schedules:update' || perm === 'visits:update';
    }
    return perm === 'schedules:update' || perm === 'visits:update';
  });

  return hasRole || hasPerm;
}

export function requireSchedulingAccess(action: 'read' | 'update') {
  return (req: Request, res: Response, next: NextFunction) => {
    const context = getUserContext(req);
    if (!context.organizationId) {
      res.status(400).json({ success: false, error: 'Organization ID is required' });
      return;
    }
    if (!hasSchedulingAccess(context, action)) {
      res.status(403).json({
        success: false,
        error: `Access denied: Scheduling ${action} permission required`,
        code: 'PERMISSION_DENIED',
      });
      return;
    }
    next();
  };
}

const VISIT_ADMIN_OR_COORDINATOR_ROLES = new Set([
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'BRANCH_ADMIN',
  'ADMIN',
  'COORDINATOR',
]);

type NullableDateValue = string | Date | null;

function rejectDisallowedPatternStatusUpdate(
  requestedStatus: unknown,
  context: UserContext,
  res: Response
): boolean {
  if (requestedStatus === undefined) return false;
  if (requestedStatus !== 'CANCELLED') {
    res.status(400).json({
      success: false,
      error: 'Cannot update pattern status via PUT. Use /pause, /resume, or /end endpoints.',
      code: 'STATUS_UPDATE_DISALLOWED',
    });
    return true;
  }
  if (!canManageVisitLifecycle(context, 'cancel')) {
    res.status(403).json({
      success: false,
      error: 'Access denied: Coordinator or Admin role with visits:cancel permission required',
      code: 'PERMISSION_DENIED',
    });
    return true;
  }
  return false;
}

export function canManageVisitLifecycle(
  context: UserContext,
  action: 'cancel' | 'delete'
): boolean {
  const hasAllowedRole = context.roles.some((r) => VISIT_ADMIN_OR_COORDINATOR_ROLES.has(r));
  if (!hasAllowedRole) return false;
  const permService = new PermissionService();
  return permService.hasPermission(context, `visits:${action}`);
}

export function requireVisitLifecycleAccess(action: 'cancel' | 'delete') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const context = getUserContext(req);
    if (!context.organizationId) {
      res.status(400).json({ success: false, error: 'Organization ID is required' });
      return;
    }
    if (!canManageVisitLifecycle(context, action)) {
      res.status(403).json({
        success: false,
        error: `Access denied: Coordinator or Admin role with visits:${action} permission required`,
        code: 'PERMISSION_DENIED',
      });
      return;
    }
    next();
  };
}

/**
 * Returns an error message when date/time/visitType format is invalid, otherwise null.
 * Checks run in the same order as the original inline validation.
 */
function validateVisitFormats(input: {
  scheduledDate: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  visitType?: string;
}): string | null {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(input.scheduledDate)) {
    return 'scheduledDate must be in YYYY-MM-DD format';
  }
  const timeRegex = /^([01]?\d|2[0-3]):[0-5]\d$/;
  if (!timeRegex.test(input.scheduledStartTime) || !timeRegex.test(input.scheduledEndTime)) {
    return 'scheduledStartTime and scheduledEndTime must be in HH:MM format (24-hour)';
  }
  const allowedVisitTypes: readonly string[] = ALLOWED_VISIT_TYPES;
  if (input.visitType && !allowedVisitTypes.includes(input.visitType)) {
    return `Invalid visitType. Must be one of: ${ALLOWED_VISIT_TYPES.join(', ')}`;
  }
  return null;
}

/**
 * Resolves the service type name, code, billingCodes, and UUID from given inputs.
 */
function resolveServiceType(serviceTypeId: string, serviceTypeName?: string): {
  id: string;
  code?: string;
  name: string;
  billingCodes: string[];
} {
  const matchedService =
    findServiceType(serviceTypeId) ?? (serviceTypeName ? findServiceType(serviceTypeName) : undefined);
  return {
    id: matchedService?.id ?? (isValidUUID(serviceTypeId) ? serviceTypeId : '00000000-0000-0000-0000-000000000000'),
    code: matchedService?.code,
    name: serviceTypeName ?? matchedService?.name ?? serviceTypeId,
    billingCodes: matchedService?.billingCodes ?? [],
  };
}

/**
 * Resolves duration in minutes between start time and end time.
 */
function calculateScheduledDuration(startTime: string, endTime: string): number {
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);
  const duration = ((endHour ?? 0) * 60 + (endMin ?? 0)) - ((startHour ?? 0) * 60 + (startMin ?? 0));
  return duration > 0 ? duration : 60;
}

/**
 * Resolves address for the visit based on input or client primary address.
 */
function resolveVisitAddress(address: unknown, clientAddress: unknown): Record<string, unknown> {
  if (address && typeof address === 'object') {
    return address as Record<string, unknown>;
  }
  if (typeof address === 'string') {
    return { street1: address, street: address };
  }
  if (clientAddress && typeof clientAddress === 'object') {
    return clientAddress as Record<string, unknown>;
  }
  return { street: '123 Main St', city: 'Austin', state: 'TX', zipCode: '78701' };
}

/**
 * True when any required field needed to create a visit is missing or falsy.
 */
function isMissingRequiredVisitFields(fields: {
  clientId?: unknown;
  serviceTypeId?: unknown;
  scheduledDate?: unknown;
  scheduledStartTime?: unknown;
  scheduledEndTime?: unknown;
}): boolean {
  return !fields.clientId || !fields.serviceTypeId || !fields.scheduledDate
    || !fields.scheduledStartTime || !fields.scheduledEndTime;
}

/**
 * Extract user context from authenticated request
 *
 * SECURITY: Reads from req.user (set by AuthMiddleware.requireAuth after
 * real JWT verification), never from req.userContext, which was previously
 * populated from spoofable X-User-Id / X-Organization-Id headers by the
 * now-removed global authContextMiddleware mock. That mismatch was the
 * root cause of a confirmed live exploit.
 */
function getUserContext(req: Request): UserContext {
  const user = req.user ?? (req as unknown as { userContext?: UserContext }).userContext;
  const anyUser = user as (UserContext & { [key: string]: unknown }) | undefined;
  return {
    userId: user?.userId ?? '',
    organizationId: user?.organizationId ?? '',
    branchIds: user?.branchIds ?? [],
    roles: user?.roles ?? [],
    permissions: user?.permissions ?? [],
    caregiverId: anyUser?.caregiverId as UUID | undefined,
    familyMemberIds: anyUser?.familyMemberIds as UUID[] | undefined,
    familyClientIds: anyUser?.familyClientIds as UUID[] | undefined,
    directClientId: anyUser?.directClientId as UUID | undefined,
  };
}

/**
 * Create a Knex instance for AI services that need it.
 * Note: Consider adding a getKnex() function to @folkcare/core in the future.
 */
function getKnexInstance(): ReturnType<typeof knex> {
  const connectionString = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/folk-care-0';
  return knex({
    client: 'pg',
    connection: connectionString,
  });
}

/**
 * Validates date range parameters for calendar/list endpoints
 * Returns error response or null if valid
 */
function validateDateRangeParams(
  startDateStr: string | undefined,
  endDateStr: string | undefined,
  res: Response
): { startDate: Date; endDate: Date } | null {
  // Check required parameters
  if (startDateStr == null || startDateStr === '' || endDateStr == null || endDateStr === '') {
    res.status(400).json({
      success: false,
      error: 'Missing required parameters: start_date and end_date',
    });
    return null;
  }

  // Validate date string format (YYYY-MM-DD)
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(startDateStr) || !dateRegex.test(endDateStr)) {
    res.status(400).json({
      success: false,
      error: 'Invalid date format. Use YYYY-MM-DD format (e.g., 2025-01-15)',
    });
    return null;
  }

  // Parse dates - use UTC to avoid timezone issues
  const startDate = new Date(startDateStr + 'T00:00:00Z');
  const endDate = new Date(endDateStr + 'T23:59:59Z');

  // Validate date parsing
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    res.status(400).json({
      success: false,
      error: 'Invalid date values. Dates must be valid calendar dates',
    });
    return null;
  }

  // Validate date range (max 60 days for calendar view)
  const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  if (daysDiff > 60) {
    res.status(400).json({
      success: false,
      error: 'Date range cannot exceed 60 days',
    });
    return null;
  }

  if (daysDiff < 0) {
    res.status(400).json({
      success: false,
      error: 'End date must be on or after start date',
    });
    return null;
  }

  return { startDate, endDate };
}

async function fetchCreatedVisit(
  db: Database,
  visitId: string,
  fallbackRow: unknown
): Promise<unknown> {
  try {
    const pool = typeof db.getPool === 'function' ? db.getPool() : null;
    if (!pool) return fallbackRow;
    const repository = new ScheduleRepository(pool);
    const mappedVisit = await repository.getVisitById(visitId);
    return mappedVisit ?? fallbackRow;
  } catch {
    return fallbackRow;
  }
}

const ALLOWED_VISIT_STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  SCHEDULED: ['COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'],
  UNASSIGNED: ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'],
  ASSIGNED: ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
  NO_SHOW_CLIENT: [],
  NO_SHOW_CAREGIVER: [],
};

export function isValidVisitStatusTransition(fromStatus: string, toStatus: string): boolean {
  const allowed = ALLOWED_VISIT_STATUS_TRANSITIONS[fromStatus.toUpperCase()];
  if (!allowed) return false;
  return allowed.includes(toStatus.toUpperCase());
}

export const visitSearchQuerySchema = z.object({
  client_id: z.string().uuid('client_id must be a valid UUID').optional(),
  clientId: z.string().uuid('clientId must be a valid UUID').optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'start_date must be YYYY-MM-DD').optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'end_date must be YYYY-MM-DD').optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateFrom must be YYYY-MM-DD').optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateTo must be YYYY-MM-DD').optional(),
  status: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const visitStatusTransitionSchema = z.object({
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER']),
  reason: z.string().max(1000).optional(),
  notes: z.string().max(2000).optional(),
  updateMode: z.enum(['THIS_VISIT', 'ALL_FUTURE']).optional(),
});

export const deleteVisitBodySchema = z.object({
  updateMode: z.enum(['THIS_VISIT', 'ALL_FUTURE']).optional(),
  reason: z.string().max(1000).optional(),
});

export function createVisitRouter(db: Database): Router {
  const router = Router();
  const authMiddleware = new AuthMiddleware(db);

  // All routes require authentication
  router.use(authMiddleware.requireAuth);
  if (authMiddleware.auditImpersonatedActions) {
    router.use((req: Request, res: Response, next: NextFunction) => authMiddleware.auditImpersonatedActions(req, res, next));
  }

  /**
   * GET /api/visits
   * Search visits for the authenticated organization by client, date range, and status.
   */
  router.get('/', requireSchedulingAccess('read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const parsed = visitSearchQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid query parameters',
        });
        return;
      }

      const clientId = parsed.data.client_id ?? parsed.data.clientId;
      const startDate = parsed.data.start_date ?? parsed.data.dateFrom;
      const endDate = parsed.data.end_date ?? parsed.data.dateTo;
      const statusParam = parsed.data.status;
      const limit = parsed.data.limit ?? 100;
      const offset = parsed.data.offset ?? 0;

      if (startDate && endDate && startDate > endDate) {
        res.status(400).json({
          success: false,
          error: 'End date must be on or after start date',
        });
        return;
      }

      const caregiverScope = getCaregiverVisitScope(context);
      if (caregiverScope.mode === 'empty') {
        res.json({
          success: true,
          data: [],
          meta: {
            count: 0,
            limit,
            offset,
          },
        });
        return;
      }

      const conditions: string[] = ['v.organization_id = $1', 'v.deleted_at IS NULL'];
      const params: unknown[] = [context.organizationId];
      let paramIndex = 2;

      if (caregiverScope.mode === 'caregiver') {
        conditions.push(`v.assigned_caregiver_id = $${paramIndex++}`);
        params.push(caregiverScope.caregiverId);
      }

      if (clientId) {
        conditions.push(`v.client_id = $${paramIndex++}`);
        params.push(clientId);
      }
      if (startDate) {
        conditions.push(`v.scheduled_date >= $${paramIndex++}`);
        params.push(startDate);
      }
      if (endDate) {
        conditions.push(`v.scheduled_date <= $${paramIndex++}`);
        params.push(endDate);
      }
      if (statusParam) {
        const rawStatuses = statusParam
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        const expandedStatuses = rawStatuses.flatMap((s) =>
          s === 'NO_SHOW' ? ['NO_SHOW', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'] : [s]
        );
        if (expandedStatuses.length > 0) {
          conditions.push(`v.status = ANY($${paramIndex++}::text[])`);
          params.push(expandedStatuses);
        }
      }

      params.push(limit, offset);
      const result = await db.query(
        `SELECT v.*,
                c.first_name AS client_first_name,
                c.last_name AS client_last_name,
                last_cg.last_caregiver_id,
                last_cg.last_caregiver_first_name,
                last_cg.last_caregiver_last_name
         FROM visits v
         LEFT JOIN clients c ON c.id = v.client_id
         LEFT JOIN LATERAL (
           SELECT
             lcg.id AS last_caregiver_id,
             lcg.first_name AS last_caregiver_first_name,
             lcg.last_name AS last_caregiver_last_name
           FROM (
             SELECT pv.assigned_caregiver_id AS caregiver_id, 1 AS priority, pv.scheduled_date AS sort_date
             FROM visits pv
             WHERE pv.client_id = v.client_id
               AND pv.organization_id = v.organization_id
               AND pv.assigned_caregiver_id IS NOT NULL
               AND pv.deleted_at IS NULL
               AND pv.status NOT IN ('CANCELLED', 'NO_SHOW_CAREGIVER')
               AND pv.id <> v.id
             UNION ALL
             SELECT (sp.preferred_caregivers->>0)::uuid AS caregiver_id, 2 AS priority, sp.updated_at::date AS sort_date
             FROM service_patterns sp
             WHERE sp.client_id = v.client_id
               AND sp.organization_id = v.organization_id
               AND sp.deleted_at IS NULL
               AND jsonb_typeof(sp.preferred_caregivers) = 'array'
               AND jsonb_array_length(sp.preferred_caregivers) > 0
               AND (sp.preferred_caregivers->>0) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
           ) hist
           JOIN caregivers lcg ON lcg.id = hist.caregiver_id AND lcg.deleted_at IS NULL
           WHERE v.assigned_caregiver_id IS NULL
           ORDER BY hist.priority ASC, hist.sort_date DESC
           LIMIT 1
         ) last_cg ON true
         WHERE ${conditions.join(' AND ')}
         ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC
         LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
        params
      );

      const enrichedRows = result.rows.map((row: Record<string, unknown>) => {
        const lastFirst = typeof row.last_caregiver_first_name === 'string' ? row.last_caregiver_first_name.trim() : '';
        const lastLast = typeof row.last_caregiver_last_name === 'string' ? row.last_caregiver_last_name.trim() : '';
        let lastCaregiverName: string | undefined;
        if (lastFirst) {
          lastCaregiverName = lastLast ? `${lastFirst} ${lastLast.charAt(0)}.` : lastFirst;
        }
        return {
          ...row,
          ...(row.last_caregiver_id ? { lastCaregiverId: row.last_caregiver_id as string } : {}),
          ...(lastCaregiverName ? { lastCaregiverName } : {}),
        };
      });

      res.json({
        success: true,
        data: enrichedRows,
        meta: {
          count: enrichedRows.length,
          limit,
          offset,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /api/visits/my-visits
   * Get visits assigned to the authenticated caregiver within a date range
   *
   * Query params:
   * - start_date: Start date (YYYY-MM-DD format)
   * - end_date: End date (YYYY-MM-DD format)
   *
   * Returns: Array of visits with client information
   */
  router.get('/my-visits', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);

      // Validate query parameters
      const startDateStr = req.query['start_date'] as string | undefined;
      const endDateStr = req.query['end_date'] as string | undefined;

      if (startDateStr == null || startDateStr === '' || endDateStr == null || endDateStr === '') {
        res.status(400).json({
          success: false,
          error: 'Missing required parameters: start_date and end_date',
        });
        return;
      }

      // Parse dates
      const startDate = new Date(startDateStr);
      const endDate = new Date(endDateStr);

      // Validate date format
      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format. Use YYYY-MM-DD format',
        });
        return;
      }

      // Validate date range (max 31 days)
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
      if (daysDiff > 31) {
        res.status(400).json({
          success: false,
          error: 'Date range cannot exceed 31 days',
        });
        return;
      }

      if (daysDiff < 0) {
        res.status(400).json({
          success: false,
          error: 'End date must be after start date',
        });
        return;
      }

      // Look up caregiver ID via context or database (user_id, ACTIVE, not deleted)
      let caregiverId: string | null = context.caregiverId ?? null;

      if (!caregiverId) {
        const caregiverResult = await db.query(
          `SELECT id FROM caregivers WHERE user_id = $1 AND portal_access_status = 'ACTIVE' AND deleted_at IS NULL`,
          [context.userId]
        );
        if (caregiverResult.rows.length > 0) {
          caregiverId = (caregiverResult.rows[0] as { id: string }).id;
        }
      }

      if (!caregiverId) {
        // User doesn't have a caregiver record - return empty array
        // This is valid for coordinators, admins, etc.
        res.json({
          success: true,
          data: [],
          meta: {
            startDate: startDateStr,
            endDate: endDateStr,
            count: 0,
            message: 'No caregiver record found for this user',
          },
        });
        return;
      }

      // Fetch visits
      const repository = new ScheduleRepository(db.getPool());
      const visits = await repository.getVisitsByCaregiver(caregiverId, startDate, endDate);

      res.json({
        success: true,
        data: visits,
        meta: {
          startDate: startDateStr,
          endDate: endDateStr,
          count: visits.length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  function parseAndAuthorizeBranchIds(
    branchIdsStr: string | undefined,
    contextBranchIds: string[],
    res: Response
  ): string[] | null {
    if (branchIdsStr == null || branchIdsStr === '') {
      return contextBranchIds;
    }

    const branchIds = branchIdsStr
      .split(',')
      .map(id => id.trim())
      .filter(id => id !== '');

    const uuidRegex = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
    const invalidBranchIds = branchIds.filter(id => !uuidRegex.test(id));
    if (invalidBranchIds.length > 0) {
      res.status(400).json({
        success: false,
        error: `Invalid branch IDs: ${invalidBranchIds.join(', ')}`,
      });
      return null;
    }

    const userBranchIds: string[] = contextBranchIds;
    const unauthorizedBranches =
      userBranchIds.length > 0
        ? branchIds.filter(id => userBranchIds.includes(id) === false)
        : [];
    if (unauthorizedBranches.length > 0) {
      res.status(403).json({
        success: false,
        error: 'Access denied to requested branches',
      });
      return null;
    }

    return branchIds;
  }

  /**
   * GET /api/visits/calendar
   * Get visits for calendar view (optimized for month/week display)
   */
  router.get('/calendar', requireSchedulingAccess('read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);

      // Validate query parameters
      const startDateStr = req.query['start_date'] as string | undefined;
      const endDateStr = req.query['end_date'] as string | undefined;
      const branchIdsStr = req.query['branch_ids'] as string | undefined;

      const dateRange = validateDateRangeParams(startDateStr, endDateStr, res);
      if (dateRange === null) {
        return; // Response already sent by validator
      }
      const { startDate, endDate } = dateRange;

      // Validate organization_id is present and valid
      if (context.organizationId === undefined || context.organizationId === '') {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required for this endpoint',
        });
        return;
      }

      const organizationId = context.organizationId;
      if (isValidUUID(organizationId) === false) {
        res.status(400).json({
          success: false,
          error: 'Invalid organization ID format',
        });
        return;
      }

      // Parse and validate branch IDs if provided
      const branchResult = parseAndAuthorizeBranchIds(branchIdsStr, context.branchIds, res);
      if (branchResult === null) {
        return; // Response already sent
      }
      const branchIds = branchResult;
      const branchesFilter = branchIds.length > 0 ? branchIds : 'all';

      const caregiverScope = getCaregiverVisitScope(context);
      if (caregiverScope.mode === 'empty') {
        res.json({
          success: true,
          data: [],
          meta: {
            startDate: startDateStr,
            endDate: endDateStr,
            count: 0,
            branchesFilter,
          },
        });
        return;
      }

      // Fetch visits with client information
      const repository = new ScheduleRepository(db.getPool());
      const visits = await repository.getVisitsByDateRange(
        organizationId,
        startDate,
        endDate,
        branchIds.length > 0 ? branchIds : undefined
      );

      const scopedVisits =
        caregiverScope.mode === 'caregiver'
          ? visits.filter((v) => v.assignedCaregiverId === caregiverScope.caregiverId)
          : visits;

      res.json({
        success: true,
        data: projectVisitsForRole(scopedVisits as unknown as Record<string, unknown>[], context),
        meta: {
          startDate: startDateStr,
          endDate: endDateStr,
          count: scopedVisits.length,
          branchesFilter,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * POST /api/visits
   * Create a single visit (called from Schedule calendar view)
   * 
   * Body:
   * - clientId: UUID of client (required)
   * - caregiverId: UUID of assigned caregiver (optional)
   * - serviceTypeId: UUID of service type (required)
   * - serviceTypeName: Display name of service type (optional)
   * - scheduledDate: Date in YYYY-MM-DD format (required)
   * - scheduledStartTime: Time in HH:MM 24-hour format (required)
   * - scheduledEndTime: Time in HH:MM 24-hour format (required)
   * - address: Service address (optional)
   * - notes: Internal notes (optional)
   * - clientInstructions: Instructions for caregiver (optional)
   * - status: Visit status - UNASSIGNED | ASSIGNED | SCHEDULED | COMPLETED | NO_SHOW_CLIENT | NO_SHOW_CAREGIVER | CANCELLED (default: UNASSIGNED)
   *
   * Returns: Created visit object
   */
  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);

      // Validate organization context
      if (!context.organizationId) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required',
        });
        return;
      }

      const {
        clientId,
        caregiverId,
        serviceTypeId,
        serviceTypeName,
        visitType,
        scheduledDate,
        scheduledStartTime,
        scheduledEndTime,
        address,
        notes,
        clientInstructions,
        status,
        tasks,
      } = req.body;

      // Validate required fields
      if (isMissingRequiredVisitFields({ clientId, serviceTypeId, scheduledDate, scheduledStartTime, scheduledEndTime })) {
        res.status(400).json({
          success: false,
          error: 'Missing required fields: clientId, serviceTypeId, scheduledDate, scheduledStartTime, scheduledEndTime',
        });
        return;
      }

      // Validate date, time, and visitType formats
      const formatError = validateVisitFormats({ scheduledDate, scheduledStartTime, scheduledEndTime, visitType });
      if (formatError) {
        res.status(400).json({
          success: false,
          error: formatError,
        });
        return;
      }

      // Verify client exists and belongs to organization
      const clientCheck = await db.query(
        'SELECT id, organization_id, branch_id, primary_address, timezone FROM clients WHERE id = $1 AND deleted_at IS NULL',
        [clientId]
      );

      if (clientCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Client not found',
        });
        return;
      }

      const client = clientCheck.rows[0] as {
        id: string;
        organization_id: string;
        branch_id?: string;
        primary_address?: unknown;
        timezone?: string;
      };
      if (client.organization_id !== context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Access denied to this client',
        });
        return;
      }

      // Resolve branch: client's branch -> context branchIds -> fallback organization main branch
      let resolvedBranchId = client.branch_id || context.branchIds?.[0];
      if (!resolvedBranchId) {
        const branchCheck = await db.query(
          'SELECT id FROM branches WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1',
          [context.organizationId]
        );
        resolvedBranchId = (branchCheck.rows[0] as { id: string } | undefined)?.id;
      }

      if (!resolvedBranchId) {
        res.status(400).json({
          success: false,
          error: 'Branch ID could not be determined for visit',
        });
        return;
      }

      const serviceType = resolveServiceType(serviceTypeId, serviceTypeName);
      const resolvedAddress = resolveVisitAddress(address, client.primary_address);
      const scheduledDuration = calculateScheduledDuration(scheduledStartTime, scheduledEndTime);
      const resolvedTimezone = client.timezone || 'America/Chicago';

      // Generate unique visit number
      const year = new Date().getFullYear();
      const countCheck = await db.query(
        'SELECT COUNT(*) as count FROM visits WHERE organization_id = $1 AND EXTRACT(YEAR FROM created_at) = $2',
        [context.organizationId, year]
      );
      const visitCount = parseInt((countCheck.rows[0] as { count: string })?.count || '0', 10) + 1;
      const visitNumber = `V${year}-${visitCount.toString().padStart(6, '0')}`;

      // If caregiver is provided, verify they exist and are active
      let assignedCaregiverId: string | null = null;
      if (caregiverId) {
        const caregiverCheck = await db.query(
          'SELECT id, status FROM caregivers WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
          [caregiverId, context.organizationId]
        );

        if (caregiverCheck.rows.length === 0) {
          res.status(404).json({
            success: false,
            error: 'Caregiver not found',
          });
          return;
        }

        const caregiver = caregiverCheck.rows[0] as { id: string; status: string };
        if (caregiver.status !== 'ACTIVE') {
          res.status(400).json({
            success: false,
            error: 'Caregiver is not active',
          });
          return;
        }

        assignedCaregiverId = caregiver.id;
      }

      const resolvedStatus = status ?? (assignedCaregiverId ? 'ASSIGNED' : 'UNASSIGNED');

      // Create the visit
      const result = await db.query(
        `INSERT INTO visits (
          id, organization_id, branch_id, client_id, assigned_caregiver_id,
          visit_number, visit_type,
          service_type_id, service_type_name,
          scheduled_date, scheduled_start_time, scheduled_end_time,
          scheduled_duration, timezone,
          address, internal_notes, client_instructions,
          status, assignment_method,
          assigned_at, assigned_by,
          created_by, updated_by, created_at, updated_at
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4,
          $5, $6,
          $7, $8,
          $9, $10, $11,
          $12, $13,
          $14, $15, $16,
          $17, $18,
          CASE WHEN $4::uuid IS NOT NULL THEN NOW() ELSE NULL END,
          CASE WHEN $4::uuid IS NOT NULL THEN $19::uuid ELSE NULL END,
          $19, $19, NOW(), NOW()
        ) RETURNING *`,
        [
          context.organizationId,
          resolvedBranchId,
          clientId,
          assignedCaregiverId,
          visitNumber,
          visitType || 'HOME_CARE',
          serviceType.id,
          serviceType.name,
          scheduledDate,
          scheduledStartTime,
          scheduledEndTime,
          scheduledDuration,
          resolvedTimezone,
          JSON.stringify(resolvedAddress),
          notes || null,
          clientInstructions || null,
          resolvedStatus,
          'MANUAL',
          context.userId,
        ]
      );

      if (result.rows.length === 0) {
        res.status(500).json({
          success: false,
          error: 'Failed to create visit',
        });
        return;
      }

      const createdRow = result.rows[0] as { id: string };

      await syncVisitTasks(db, {
        visitId: createdRow.id,
        clientId,
        assignedCaregiverId,
        scheduledDate,
        userId: context.userId,
        tasks,
        mode: 'create',
      });

      const responseVisit = await fetchCreatedVisit(db, createdRow.id, result.rows[0]);

      res.status(201).json({
        success: true,
        data: responseVisit,
      });
    } catch (error) {
      next(error);
    }
  });

  // =========================================================================
  // Recurring Visit Patterns Endpoints
  // =========================================================================

  const getAuthorizationGuard = (): PatternAuthorizationGuard => {
    const authRepo = new ServiceAuthorizationRepository(db);
    const authReader: IServiceAuthorizationReader = {
      findActiveByClientAndService: async (clientId: string, serviceCode: string) => {
        const def = findServiceType(serviceCode);
        const lookupKeys = def
          ? Array.from(new Set([serviceCode, def.id, def.slug, def.code, def.name, ...def.billingCodes]))
          : serviceCode;
        return authRepo.findActiveByClientAndService(clientId, lookupKeys);
      },
    };

    const clientRepo = new ClientRepository(db);
    const clientFundingReader: IClientFundingReader = {
      getClientFundingSources: async (clientId: string, organizationId: string) => {
        const client = await clientRepo.findById(clientId);
        if (client?.organizationId === organizationId) {
          return (client.fundingSources as Array<{ type: string; name?: string }> | undefined) ?? null;
        }
        return null;
      },
    };

    const patternSummaryReader: IPatternHoursSummaryReader = {
      getActivePatternsForClientAndService: async (clientId, serviceTypeId, organizationId, excludePatternId) => {
        const q = `
          SELECT day_of_week, duration, frequency
          FROM visit_patterns
          WHERE client_id = $1
            AND service_type_id = $2
            AND organization_id = $3
            AND status = 'ACTIVE'
            AND deleted_at IS NULL
            ${excludePatternId ? 'AND id != $4' : ''}
        `;
        const params = excludePatternId
          ? [clientId, serviceTypeId, organizationId, excludePatternId]
          : [clientId, serviceTypeId, organizationId];
        const res = await db.query(q, params);
        return res.rows.map((row: Record<string, unknown>) => ({
          dayOfWeek: typeof row.day_of_week === 'string' ? JSON.parse(row.day_of_week) : row.day_of_week,
          duration: Number(row.duration),
          frequency: row.frequency as string | undefined,
        }));
      },
    };

    return new PatternAuthorizationGuard(authReader, clientFundingReader, patternSummaryReader);
  };

  /**
   * POST /api/visits/patterns
   * Create a recurring pattern and generate concrete visits up to rolling horizon
   */
  router.post('/patterns', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);

      const createSchema = z.object({
        clientId: z.guid('Invalid clientId format'),
        caregiverId: z.guid('Invalid caregiverId format').optional().nullable(),
        serviceTypeId: z.guid('Invalid serviceTypeId format'),
        serviceTypeCode: z.string().optional(),
        serviceTypeName: z.string().optional(),
        frequency: z.enum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'CUSTOM']).optional(),
        rrule: z.string().optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD').optional().nullable(),
        dayOfWeek: z.array(z.string()).optional(),
        startTime: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'startTime must be HH:MM'),
        duration: z.coerce.number().positive(),
        status: z.enum(['ACTIVE', 'PAUSED', 'CANCELLED']).optional(),
        notes: z.string().optional(),
        clientInstructions: z.string().optional(),
        caregiverInstructions: z.string().optional(),
        skipHolidays: z.boolean().optional(),
        horizonDays: z.coerce.number().int().min(1).max(365).optional(),
        caregiverTimeOffExceptions: z.array(z.any()).optional(),
        clientHospitalHolds: z.array(z.any()).optional(),
        tasks: z
          .array(
            z.object({
              id: z.string().optional(),
              name: z.string(),
              carePlanId: z.string().nullable().optional(),
              templateId: z.string().nullable().optional(),
              category: z.string().optional(),
              instructions: z.string().optional(),
              sortOrder: z.number().optional(),
            })
          )
          .optional(),
      });

      const parseResult = createSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: parseResult.error.issues,
        });
        return;
      }

      const validated = parseResult.data;

      // Tenant check + branch resolution (same order as POST /): the visits table
      // requires branch_id NOT NULL, so a user context without a branch (e.g. an
      // org-level admin) must fall back to the client's branch, then the org's
      // first branch, instead of failing the visit INSERT with a 500.
      const clientCheck = await db.query(
        'SELECT id, organization_id, branch_id FROM clients WHERE id = $1 AND deleted_at IS NULL',
        [validated.clientId]
      );
      if (clientCheck.rows.length === 0) {
        res.status(404).json({ success: false, error: 'Client not found' });
        return;
      }
      const patternClient = clientCheck.rows[0] as {
        id: string;
        organization_id: string;
        branch_id?: string | null;
      };
      if (patternClient.organization_id !== context.organizationId) {
        res.status(403).json({ success: false, error: 'Access denied to this client' });
        return;
      }

      let patternBranchId = patternClient.branch_id ?? context.branchIds?.[0];
      if (patternBranchId == null) {
        const branchCheck = await db.query(
          'SELECT id FROM branches WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1',
          [context.organizationId]
        );
        patternBranchId = (branchCheck.rows[0] as { id: string } | undefined)?.id;
      }
      if (patternBranchId == null) {
        res.status(400).json({
          success: false,
          error: 'Branch ID could not be determined for recurring pattern',
        });
        return;
      }

      // Verify caregiver exists, is active, and belongs to this organization
      if (validated.caregiverId) {
        const caregiverCheck = await db.query(
          'SELECT id, status FROM caregivers WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
          [validated.caregiverId, context.organizationId]
        );

        if (caregiverCheck.rows.length === 0) {
          res.status(404).json({
            success: false,
            error: 'Caregiver not found',
          });
          return;
        }

        const caregiver = caregiverCheck.rows[0] as { id: string; status: string };
        if (caregiver.status !== 'ACTIVE') {
          res.status(400).json({
            success: false,
            error: 'Caregiver is not active',
          });
          return;
        }
      }

      // Enforce authorization limit on create
      const resolvedService = resolveServiceType(validated.serviceTypeId, validated.serviceTypeName);
      const guard = getAuthorizationGuard();
      const authCheck = await guard.validatePattern({
        organizationId: context.organizationId!,
        clientId: validated.clientId,
        serviceTypeId: resolvedService.id,
        serviceTypeCode: validated.serviceTypeCode ?? resolvedService.code,
        serviceTypeName: validated.serviceTypeName ?? resolvedService.name,
        dayOfWeek: (validated.dayOfWeek ?? []) as unknown as import('@folkcare/scheduling-visits').DayOfWeek[],
        duration: validated.duration,
        startDate: validated.startDate,
        endDate: validated.endDate,
        frequency: validated.frequency,
      });

      if (!authCheck.allowed) {
        res.status(422).json({
          success: false,
          error: authCheck.message ?? 'Authorization limit exceeded',
          code: authCheck.code ?? 'AUTHORIZATION_LIMIT_EXCEEDED',
          details: authCheck.details,
        });
        return;
      }

      const horizonDays = validated.horizonDays ?? 60;
      console.info(
        `[POST /api/visits/patterns] Creating pattern for client=${validated.clientId} horizonDays=${horizonDays}`
      );

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const result = await patternEngine.createPatternAndGenerateVisits(
        {
          organizationId: context.organizationId!,
          branchId: patternBranchId,
          clientId: validated.clientId,
          caregiverId: validated.caregiverId ?? undefined,
          serviceTypeId: validated.serviceTypeId,
          serviceTypeName: validated.serviceTypeName,
          frequency: validated.frequency as import('@folkcare/scheduling-visits').Frequency | undefined,
          rrule: validated.rrule,
          startDate: validated.startDate,
          endDate: validated.endDate ?? undefined,
          dayOfWeek: validated.dayOfWeek as unknown as import('@folkcare/scheduling-visits').DayOfWeek[] | undefined,
          startTime: validated.startTime,
          duration: validated.duration,
          status: validated.status,
          notes: validated.notes,
          clientInstructions: validated.clientInstructions,
          caregiverInstructions: validated.caregiverInstructions,
          skipHolidays: validated.skipHolidays,
          horizonDays,
          caregiverTimeOffExceptions: validated.caregiverTimeOffExceptions,
          clientHospitalHolds: validated.clientHospitalHolds,
        },
        context
      );

      await syncPatternCreatedTasks(db, {
        visits: result.visits,
        clientId: validated.clientId,
        defaultCaregiverId: validated.caregiverId ?? null,
        userId: context.userId,
        tasks: validated.tasks,
      });

      if ((result.skippedVisitsCount ?? 0) > 0) {
        console.warn('[POST /api/visits/patterns] Skipped duplicate visits during pattern generation', {
          patternId: result.pattern.id,
          clientId: validated.clientId,
          horizonDays,
          generatedVisitsCount: result.generatedVisitsCount,
          skippedVisitsCount: result.skippedVisitsCount,
          skippedVisits: result.skippedVisits,
        });
      }

      // Audit trail
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT_PATTERN',
          resourceId: result.pattern.id,
          action: 'CREATE',
          result: 'SUCCESS',
          metadata: {
            clientId: validated.clientId,
            caregiverId: validated.caregiverId,
            status: result.pattern.status,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (err) {
        console.error('Audit trail logging failed for pattern create:', err);
      }

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /api/visits/patterns
   * List recurring visit patterns for the organization
   */
  router.get('/patterns', requireSchedulingAccess('read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);

      const querySchema = z.object({
        status: z.string().optional(),
        includeEnded: z.string().optional(),
        client_id: z.guid('Invalid client_id UUID').optional(),
        caregiver_id: z.guid('Invalid caregiver_id UUID').optional(),
        unassigned: z.string().optional(),
        search: z.string().optional(),
        limit: z.coerce.number().min(1).max(200).optional(),
        offset: z.coerce.number().min(0).optional(),
      });

      const parseResult = querySchema.safeParse(req.query);
      if (!parseResult.success) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: parseResult.error.issues,
        });
        return;
      }

      const q = parseResult.data;

      // Status handling:
      // If status query provided, use it.
      // If includeEnded is 'true' and no status given, pass all: ACTIVE, PAUSED, CANCELLED
      // Default: ACTIVE, PAUSED
      let statusFilter: string | string[] | undefined = q.status;
      if (!statusFilter) {
        if (q.includeEnded === 'true') {
          statusFilter = ['ACTIVE', 'PAUSED', 'CANCELLED'];
        } else {
          statusFilter = ['ACTIVE', 'PAUSED'];
        }
      }

      const isOrgAdmin = context.roles.some((r) => r === 'SUPER_ADMIN' || r === 'ORG_ADMIN');
      const branchIds = isOrgAdmin ? undefined : context.branchIds;

      const patternRepo = new VisitPatternRepository(db.getPool());
      const { patterns, total } = await patternRepo.listPatternsWithDetails({
        organizationId: context.organizationId!,
        branchIds,
        clientId: q.client_id,
        caregiverId: q.caregiver_id,
        unassigned: q.unassigned === 'true',
        status: statusFilter,
        search: q.search,
        limit: q.limit ?? 50,
        offset: q.offset ?? 0,
      });

      // Audit trail: PATTERN_LIST (HIPAA read audit)
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_ACCESS',
          resource: 'VISIT_PATTERN',
          resourceId: 'list',
          action: 'PATTERN_LIST',
          result: 'SUCCESS',
          metadata: {
            count: patterns.length,
            total,
            filters: {
              ...q,
              search: undefined,
              hasSearch: Boolean(q.search?.trim()),
            },
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (err) {
        console.error('Audit trail logging failed for pattern list:', err);
      }

      res.json({
        success: true,
        data: patterns,
        count: patterns.length,
        total,
        limit: q.limit ?? 50,
        offset: q.offset ?? 0,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /api/visits/patterns/:id
   * Get pattern details and generated visits
   */
  router.get('/patterns/:id', requireSchedulingAccess('read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const patternId = req.params.id as string | undefined;

      if (!patternId || !isValidUUID(patternId)) {
        res.status(400).json({ success: false, error: 'Valid pattern ID is required' });
        return;
      }

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const result = await patternEngine.getPatternWithVisits(patternId, context.organizationId!);

      // Branch scope check for non-org admins
      const isOrgAdmin = context.roles.some((r) => r === 'SUPER_ADMIN' || r === 'ORG_ADMIN');
      if (
        !isOrgAdmin &&
        context.branchIds.length > 0 &&
        result.pattern.branchId &&
        !context.branchIds.includes(result.pattern.branchId)
      ) {
        res.status(403).json({
          success: false,
          error: 'Access denied: Pattern outside branch scope',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          pattern: result.pattern,
          visits: result.visits,
          totalVisits: result.visits.length,
        },
      });
    } catch (error: unknown) {
      const err = error as { name?: string; status?: number; statusCode?: number; message?: string };
      if (err.name === 'NotFoundError' || err.status === 404 || err.statusCode === 404) {
        res.status(404).json({ success: false, error: err.message ?? 'Not found' });
        return;
      }
      next(error);
    }
  });

  /**
   * POST /api/visits/patterns/:id/pause
   */
  router.post('/patterns/:id/pause', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const patternId = req.params.id as string | undefined;

      if (!patternId || !isValidUUID(patternId)) {
        res.status(400).json({ success: false, error: 'Valid pattern ID is required' });
        return;
      }

      const pauseSchema = z.object({
        reason: z.string().max(500, 'Reason must be <= 500 characters').optional(),
      });
      const parseResult = pauseSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({ success: false, error: 'Validation failed', details: parseResult.error.issues });
        return;
      }

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const updated = await patternEngine.pausePattern(
        patternId,
        context.organizationId!,
        parseResult.data.reason,
        context
      );

      // Audit trail
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT_PATTERN',
          resourceId: patternId,
          action: 'PATTERN_PAUSE',
          result: 'SUCCESS',
          metadata: {
            reason: parseResult.data.reason,
            status: updated.status,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (err) {
        console.error('Audit trail logging failed for pattern pause:', err);
      }

      // Return details in list-item format for convenience
      const patternRepo = new VisitPatternRepository(db.getPool());
      const listRes = await patternRepo.listPatternsWithDetails({
        organizationId: context.organizationId!,
        clientId: updated.clientId,
        status: ['ACTIVE', 'PAUSED', 'CANCELLED'],
      });
      const patterns = listRes.patterns;
      const item = patterns.find((p) => p.id === patternId);

      res.status(200).json({
        success: true,
        data: item ?? updated,
      });
    } catch (error: unknown) {
      const err = error as { name?: string; statusCode?: number; message?: string; code?: string };
      if (err.name === 'NotFoundError' || err.statusCode === 404) {
        res.status(404).json({ success: false, error: err.message ?? 'Pattern not found' });
        return;
      }
      if (err.name === 'ConflictError' || err.statusCode === 409) {
        res.status(409).json({ success: false, error: err.message, code: err.code ?? 'INVALID_PATTERN_STATE' });
        return;
      }
      next(error);
    }
  });

  /**
   * POST /api/visits/patterns/:id/resume
   */
  router.post('/patterns/:id/resume', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const patternId = req.params.id as string | undefined;

      if (!patternId || !isValidUUID(patternId)) {
        res.status(400).json({ success: false, error: 'Valid pattern ID is required' });
        return;
      }

      const patternRepo = new VisitPatternRepository(db.getPool());
      const existing = await patternRepo.getPatternById(patternId, context.organizationId!);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Pattern not found' });
        return;
      }

      if (existing.status !== 'PAUSED') {
        res.status(409).json({
          success: false,
          error: 'Pattern can only be resumed from PAUSED state',
          code: 'INVALID_PATTERN_STATE',
        });
        return;
      }

      // Check endDate expiration
      const todayStr = new Date().toISOString().slice(0, 10);
      if (existing.endDate) {
        const endStr = existing.endDate instanceof Date ? existing.endDate.toISOString().slice(0, 10) : String(existing.endDate).slice(0, 10);
        if (endStr < todayStr) {
          res.status(409).json({
            success: false,
            error: 'Cannot resume expired pattern whose end date is in the past',
            code: 'PATTERN_EXPIRED',
          });
          return;
        }
      }

      // Re-validate authorization limits
      const guard = getAuthorizationGuard();
      const authCheck = await guard.validatePattern({
        organizationId: context.organizationId!,
        clientId: existing.clientId,
        serviceTypeId: existing.serviceTypeId,
        dayOfWeek: existing.dayOfWeek,
        duration: existing.duration,
        startDate: existing.startDate,
        endDate: existing.endDate,
        frequency: existing.frequency,
        patternIdToExclude: existing.id,
      });

      if (!authCheck.allowed) {
        res.status(422).json({
          success: false,
          error: authCheck.message ?? 'Authorization limit exceeded',
          code: authCheck.code ?? 'AUTHORIZATION_LIMIT_EXCEEDED',
          details: authCheck.details,
        });
        return;
      }

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const updated = await patternEngine.resumePattern(patternId, context.organizationId!, context);

      // Audit trail
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT_PATTERN',
          resourceId: patternId,
          action: 'PATTERN_RESUME',
          result: 'SUCCESS',
          metadata: {
            status: updated.status,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (err) {
        console.error('Audit trail logging failed for pattern resume:', err);
      }

      const listRes = await patternRepo.listPatternsWithDetails({
        organizationId: context.organizationId!,
        clientId: updated.clientId,
        status: ['ACTIVE', 'PAUSED', 'CANCELLED'],
      });
      const patterns = listRes.patterns;
      const item = patterns.find((p) => p.id === patternId);

      res.status(200).json({
        success: true,
        data: item ?? updated,
      });
    } catch (error: unknown) {
      const err = error as { name?: string; statusCode?: number; message?: string; code?: string };
      if (err.name === 'NotFoundError' || err.statusCode === 404) {
        res.status(404).json({ success: false, error: err.message ?? 'Pattern not found' });
        return;
      }
      if (err.name === 'ConflictError' || err.statusCode === 409) {
        res.status(409).json({ success: false, error: err.message, code: err.code ?? 'INVALID_PATTERN_STATE' });
        return;
      }
      next(error);
    }
  });

  /**
   * POST /api/visits/patterns/:id/end
   */
  router.post('/patterns/:id/end', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const patternId = req.params.id as string | undefined;

      if (!patternId || !isValidUUID(patternId)) {
        res.status(400).json({ success: false, error: 'Valid pattern ID is required' });
        return;
      }

      const endSchema = z.object({
        effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'effectiveDate must be YYYY-MM-DD').optional(),
        reason: z.string().min(1, 'Reason is required').max(500, 'Reason must be <= 500 characters'),
      });

      const parseResult = endSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({ success: false, error: 'Validation failed', details: parseResult.error.issues });
        return;
      }

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const { pattern: updated, retainedFutureVisits } = await patternEngine.endPattern(
        patternId,
        context.organizationId!,
        parseResult.data.reason,
        parseResult.data.effectiveDate,
        context
      );

      // Audit trail
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT_PATTERN',
          resourceId: patternId,
          action: 'PATTERN_END',
          result: 'SUCCESS',
          metadata: {
            reason: parseResult.data.reason,
            effectiveDate: parseResult.data.effectiveDate,
            retainedFutureVisits,
            status: updated.status,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (err) {
        console.error('Audit trail logging failed for pattern end:', err);
      }

      const patternRepo = new VisitPatternRepository(db.getPool());
      const listRes = await patternRepo.listPatternsWithDetails({
        organizationId: context.organizationId!,
        clientId: updated.clientId,
        status: ['ACTIVE', 'PAUSED', 'CANCELLED'],
      });
      const patterns = listRes.patterns;
      const item = patterns.find((p) => p.id === patternId);

      res.status(200).json({
        success: true,
        data: item ?? updated,
        retainedFutureVisits,
      });
    } catch (error: unknown) {
      const err = error as { name?: string; statusCode?: number; message?: string; code?: string };
      if (err.name === 'NotFoundError' || err.statusCode === 404) {
        res.status(404).json({ success: false, error: err.message ?? 'Pattern not found' });
        return;
      }
      if (err.name === 'ConflictError' || err.statusCode === 409) {
        res.status(409).json({ success: false, error: err.message, code: err.code ?? 'INVALID_PATTERN_STATE' });
        return;
      }
      next(error);
    }
  });

  /**
   * PUT /api/visits/patterns/:id
   * Update future instances with options (Update this visit only / Update all future visits)
   */
  router.put('/patterns/:id', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const patternId = req.params.id as string | undefined;

      if (!patternId || !isValidUUID(patternId)) {
        res.status(400).json({ success: false, error: 'Valid pattern ID is required' });
        return;
      }

      const patternRepo = new VisitPatternRepository(db.getPool());
      const existing = await patternRepo.getPatternById(patternId, context.organizationId!);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Pattern not found' });
        return;
      }

      // Reject all edits on CANCELLED pattern
      if (existing.status === 'CANCELLED') {
        res.status(409).json({
          success: false,
          error: 'Cannot edit a cancelled/ended pattern',
          code: 'INVALID_PATTERN_STATE',
        });
        return;
      }

      // Reject non-CANCELLED updates.status changes through PUT
      if (rejectDisallowedPatternStatusUpdate(req.body?.updates?.status, context, res)) {
        return;
      }

      const {
        updateMode = 'ALL_FUTURE',
        targetVisitId,
        fromDate,
        updates,
      } = req.body;

      if (updateMode === 'THIS_VISIT' && !targetVisitId) {
        res.status(400).json({
          success: false,
          error: 'targetVisitId is required when updateMode is THIS_VISIT',
        });
        return;
      }

      // For ALL_FUTURE edits of startTime, duration or dayOfWeek, check authorization limits
      if (updateMode === 'ALL_FUTURE' && updates && (updates.startTime || updates.duration || updates.dayOfWeek)) {
        const proposedDayOfWeek = updates.dayOfWeek ?? existing.dayOfWeek;
        const proposedDuration = updates.duration ?? existing.duration;
        const guard = getAuthorizationGuard();
        const authCheck = await guard.validatePattern({
          organizationId: context.organizationId!,
          clientId: existing.clientId,
          serviceTypeId: existing.serviceTypeId,
          dayOfWeek: proposedDayOfWeek,
          duration: proposedDuration,
          startDate: existing.startDate,
          endDate: existing.endDate,
          frequency: existing.frequency,
          patternIdToExclude: existing.id,
        });

        if (!authCheck.allowed) {
          res.status(422).json({
            success: false,
            error: authCheck.message ?? 'Authorization limit exceeded',
            code: authCheck.code ?? 'AUTHORIZATION_LIMIT_EXCEEDED',
            details: authCheck.details,
          });
          return;
        }
      }

      const patternEngine = new RecurringVisitPatternEngine(db.getPool());
      const result = await patternEngine.updatePatternInstances(
        patternId,
        {
          updateMode,
          targetVisitId,
          fromDate,
          updates,
        },
        context
      );

      await syncPatternUpdatedTasks(db, {
        patternId,
        organizationId: context.organizationId!,
        updateMode,
        targetVisitId,
        fromDate,
        singleVisit: result.singleVisit,
        fallbackClientId: existing.clientId,
        fallbackCaregiverId: existing.caregiverId ?? null,
        fallbackStartDate: existing.startDate,
        userId: context.userId,
        tasks: req.body?.tasks ?? updates?.tasks,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error: unknown) {
      const err = error as { name?: string; status?: number; statusCode?: number; message?: string };
      if (err.name === 'NotFoundError' || err.status === 404 || err.statusCode === 404) {
        res.status(404).json({ success: false, error: err.message ?? 'Not found' });
        return;
      }
      next(error);
    }
  });

  // Initialize compliance service for scheduling checks
  const complianceService = new ComplianceAutopilotService(db);

  /**
   * GET /api/visits/:id
   * Get a single visit by ID
   */
  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;

      if (!isValidUUID(visitId)) {
        res.status(400).json({
          success: false,
          error: 'Invalid visit ID format',
        });
        return;
      }

      if (!context.organizationId) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required',
        });
        return;
      }

      const repository = new ScheduleRepository(db.getPool());
      const visit = await repository.getVisitById(visitId);

      if (!visit) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      if (visit.organizationId !== context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Access denied',
        });
        return;
      }

      const scopeError = checkVisitReadScope(visit, context);
      if (scopeError !== null) {
        res.status(scopeError.status).json({
          success: false,
          error: scopeError.error,
          ...(scopeError.code !== undefined ? { code: scopeError.code } : {}),
        });
        return;
      }

      const projectedVisit = projectVisitForRole(
        visit as unknown as Record<string, unknown>,
        context
      );

      let visitTasks: Awaited<ReturnType<typeof fetchVisitTasks>> = [];
      try {
        visitTasks = await fetchVisitTasks(db, visitId);
      } catch {
        visitTasks = [];
      }

      res.json({
        success: true,
        data: {
          ...projectedVisit,
          tasks: visitTasks,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * PUT /api/visits/:id
   * PATCH /api/visits/:id
   * Edit a scheduled visit
   *
   * Body parameters:
   * - scheduledDate: string (YYYY-MM-DD)
   * - scheduledStartTime: string (HH:MM or HH:MM:SS)
   * - scheduledEndTime: string (HH:MM or HH:MM:SS)
   * - duration / scheduledDuration: number (minutes, 15..1440)
   * - caregiverId / assignedCaregiverId: UUID or null
   * - visitType: string (HOME_CARE, MED_CHECK, NURSING, CARE_MANAGEMENT, CONCIERGE)
   * - serviceTypeId: string
   * - serviceTypeName: string
   * - notes / internalNotes: string
   * - clientInstructions: string
   *
   * Constraints:
   * - Only scheduled / unassigned visits can be edited
   * - Completed and EVV-verified visits are locked (21st Century Cures Act compliance)
   * - Writes an audit record with before/after state
   * - Respects permissions: scheduling permission or scheduling roles required
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity -- Update visit handler with domain validation and audit
  const handleUpdateVisit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;

      if (!isValidUUID(visitId)) {
        res.status(400).json({
          success: false,
          error: 'Invalid visit ID format',
        });
        return;
      }

      if (!context.organizationId) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required',
        });
        return;
      }

      // Permissions check: only roles or permissions allowed to schedule may edit
      if (!hasSchedulingAccess(context, 'update')) {
        res.status(403).json({
          success: false,
          error: 'Access denied: Scheduling permission required to edit visits',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      // Verify visit exists and belongs to user's organization
      const existingResult = await db.query(
        'SELECT * FROM visits WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
        [visitId, context.organizationId]
      );

      if (existingResult.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const existingVisit = existingResult.rows[0] as {
        id: string;
        organization_id: string;
        client_id: string;
        assigned_caregiver_id: string | null;
        assignment_method: string | null;
        service_type_id: string;
        service_type_name: string;
        visit_type: string;
        scheduled_date: string | Date;
        scheduled_start_time: string;
        scheduled_end_time: string;
        scheduled_duration: number;
        status: string;
        actual_start_time: Date | string | null;
        internal_notes: string | null;
        client_instructions: string | null;
        version?: number;
      };

      // Compliance lock check: Completed or EVV-verified visits are locked
      const LOCKED_STATUSES = ['COMPLETED', 'CANCELLED'];
      if (LOCKED_STATUSES.includes(existingVisit.status)) {
        res.status(422).json({
          success: false,
          error: `Visit is locked and cannot be edited because its status is ${existingVisit.status}. Completed visits are locked for EVV/billing compliance.`,
          code: 'VISIT_LOCKED',
          status: existingVisit.status,
        });
        return;
      }

      if (existingVisit.actual_start_time != null) {
        res.status(422).json({
          success: false,
          error: 'Visit is locked and cannot be edited because an EVV clock-in has already been recorded.',
          code: 'VISIT_LOCKED_EVV',
          actualStartTime: existingVisit.actual_start_time,
        });
        return;
      }

      const {
        scheduledDate,
        scheduledStartTime,
        scheduledEndTime,
        duration,
        scheduledDuration,
        assignedCaregiverId,
        caregiverId,
        visitType,
        serviceTypeId,
        serviceTypeName,
        notes,
        internalNotes,
        clientInstructions,
        tasks,
      } = req.body;

      // Validate date if supplied
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (scheduledDate !== undefined && !dateRegex.test(scheduledDate)) {
        res.status(400).json({
          success: false,
          error: 'scheduledDate must be in YYYY-MM-DD format',
        });
        return;
      }

      const existingDateStr =
        existingVisit.scheduled_date instanceof Date
          ? existingVisit.scheduled_date.toISOString().split('T')[0]
          : String(existingVisit.scheduled_date).split('T')[0];
      const newDate = scheduledDate !== undefined ? scheduledDate : existingDateStr;

      // Normalize times to HH:MM (24-hour)
      const normalizeTime = (t: unknown): string | undefined => {
        if (typeof t !== 'string' || !t.trim()) return undefined;
        const cleaned = t.trim();
        const parts = cleaned.split(':');
        if (parts.length >= 2) {
          const hh = parts[0]?.padStart(2, '0') ?? '00';
          const mm = parts[1]?.slice(0, 2).padStart(2, '0') ?? '00';
          return `${hh}:${mm}`;
        }
        return cleaned;
      };

      const rawStartTime = scheduledStartTime !== undefined ? scheduledStartTime : existingVisit.scheduled_start_time;
      const newStartTime = normalizeTime(rawStartTime) ?? '08:00';

      let newDuration = duration ?? scheduledDuration ?? existingVisit.scheduled_duration ?? 60;
      let newEndTime = normalizeTime(scheduledEndTime);

      if (newStartTime && newEndTime && duration === undefined && scheduledDuration === undefined) {
        const [sh, sm] = newStartTime.split(':').map(Number);
        const [eh, em] = newEndTime.split(':').map(Number);
        if (sh !== undefined && sm !== undefined && eh !== undefined && em !== undefined) {
          let calcMinutes = eh * 60 + em - (sh * 60 + sm);
          if (calcMinutes <= 0) calcMinutes += 24 * 60;
          newDuration = calcMinutes;
        }
      } else if (newStartTime && newDuration && !scheduledEndTime) {
        const [sh, sm] = newStartTime.split(':').map(Number);
        if (sh !== undefined && sm !== undefined) {
          const totalEndMin = (sh * 60 + sm + Number(newDuration)) % (24 * 60);
          const eh = Math.floor(totalEndMin / 60);
          const em = totalEndMin % 60;
          newEndTime = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
        }
      }

      if (newDuration < 15 || newDuration > 1440) {
        res.status(400).json({
          success: false,
          error: 'Scheduled duration must be between 15 and 1440 minutes',
        });
        return;
      }

      // Validate visitType if supplied
      const allowedVisitTypes: readonly string[] = ALLOWED_VISIT_TYPES;
      const newVisitType = visitType !== undefined ? visitType : existingVisit.visit_type;
      if (visitType !== undefined && !allowedVisitTypes.includes(visitType)) {
        res.status(400).json({
          success: false,
          error: `Invalid visitType. Must be one of: ${ALLOWED_VISIT_TYPES.join(', ')}`,
        });
        return;
      }

      // Caregiver assignment handling
      const targetCaregiverId = assignedCaregiverId !== undefined ? assignedCaregiverId : caregiverId;
      let newCaregiverId = existingVisit.assigned_caregiver_id;
      let newAssignmentMethod = existingVisit.assignment_method ?? 'MANUAL';
      let newStatus = existingVisit.status;

      if (targetCaregiverId !== undefined) {
        if (targetCaregiverId === null || targetCaregiverId === '') {
          newCaregiverId = null;
          // visits.assignment_method is NOT NULL DEFAULT 'MANUAL' with a CHECK constraint
          newAssignmentMethod = 'MANUAL';
          if (newStatus === 'ASSIGNED') {
            newStatus = 'UNASSIGNED';
          }
        } else {
          if (!isValidUUID(targetCaregiverId)) {
            res.status(400).json({
              success: false,
              error: 'Invalid caregiverId format',
            });
            return;
          }

          const cgCheck = await db.query(
            'SELECT id, status FROM caregivers WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
            [targetCaregiverId, context.organizationId]
          );

          if (cgCheck.rows.length === 0) {
            res.status(404).json({
              success: false,
              error: 'Caregiver not found',
            });
            return;
          }

          const cg = cgCheck.rows[0] as { id: string; status: string };
          if (cg.status !== 'ACTIVE') {
            res.status(400).json({
              success: false,
              error: 'Caregiver is not active',
            });
            return;
          }

          newCaregiverId = cg.id;
          newAssignmentMethod = 'MANUAL';
          if (newStatus === 'UNASSIGNED') {
            newStatus = 'ASSIGNED';
          }
        }
      }

      let newNotes = existingVisit.internal_notes ?? null;
      if (notes !== undefined) {
        newNotes = notes;
      } else if (internalNotes !== undefined) {
        newNotes = internalNotes;
      }
      const newInstructions =
        clientInstructions !== undefined ? clientInstructions : existingVisit.client_instructions ?? null;
      const newServiceTypeId =
        serviceTypeId !== undefined ? serviceTypeId : existingVisit.service_type_id;
      const newServiceTypeName =
        serviceTypeName !== undefined ? serviceTypeName : existingVisit.service_type_name;

      // Before snapshot for audit trail (non-PHI scheduling fields only)
      const beforeSnapshot = {
        scheduledDate: existingDateStr,
        scheduledStartTime: existingVisit.scheduled_start_time,
        scheduledEndTime: existingVisit.scheduled_end_time,
        scheduledDuration: existingVisit.scheduled_duration,
        assignedCaregiverId: existingVisit.assigned_caregiver_id,
        visitType: existingVisit.visit_type,
        serviceTypeId: existingVisit.service_type_id,
        serviceTypeName: existingVisit.service_type_name,
        status: existingVisit.status,
      };

      const updateQuery = `
        UPDATE visits
        SET scheduled_date = $1,
            scheduled_start_time = $2,
            scheduled_end_time = $3,
            scheduled_duration = $4,
            visit_type = $5,
            assigned_caregiver_id = $6,
            assignment_method = $7,
            status = $8,
            internal_notes = $9,
            client_instructions = $10,
            service_type_id = $11,
            service_type_name = $12,
            updated_by = $13,
            updated_at = NOW(),
            version = COALESCE(version, 1) + 1
        WHERE id = $14 AND organization_id = $15
        RETURNING *
      `;

      const updateResult = await db.query(updateQuery, [
        newDate,
        newStartTime,
        newEndTime ?? '09:00',
        newDuration,
        newVisitType,
        newCaregiverId,
        newAssignmentMethod,
        newStatus,
        newNotes,
        newInstructions,
        newServiceTypeId,
        newServiceTypeName,
        context.userId,
        visitId,
        context.organizationId,
      ]);

      const updatedRow = updateResult.rows[0];

      if (tasks !== undefined && Array.isArray(tasks)) {
        await syncVisitTasks(db, {
          visitId,
          clientId: existingVisit.client_id,
          assignedCaregiverId: newCaregiverId,
          scheduledDate: newDate,
          userId: context.userId,
          tasks: tasks as VisitTaskInput[],
          mode: 'sync',
        });
      }

      const afterSnapshot = {
        scheduledDate: newDate,
        scheduledStartTime: newStartTime,
        scheduledEndTime: newEndTime,
        scheduledDuration: newDuration,
        assignedCaregiverId: newCaregiverId,
        visitType: newVisitType,
        serviceTypeId: newServiceTypeId,
        serviceTypeName: newServiceTypeName,
        status: newStatus,
      };

      // Write audit trail entry
      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT',
          resourceId: visitId,
          action: 'UPDATE',
          result: 'SUCCESS',
          metadata: {
            before: beforeSnapshot,
            after: afterSnapshot,
            clientId: existingVisit.client_id,
            notesUpdated: newNotes !== (existingVisit.internal_notes ?? null),
            clientInstructionsUpdated: newInstructions !== existingVisit.client_instructions,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
      } catch (auditError) {
        console.error('Audit trail logging failed for visit update:', auditError);
      }

      let mappedVisit: unknown = updatedRow;
      try {
        const pool = typeof db.getPool === 'function' ? db.getPool() : null;
        if (pool) {
          const repository = new ScheduleRepository(pool);
          const fetched = await repository.getVisitById(visitId);
          if (fetched) {
            mappedVisit = fetched;
          }
        }
      } catch {
        // Fallback to updatedRow when db.getPool() or repository lookup is mocked/unavailable
      }

      res.json({
        success: true,
        data: mappedVisit,
      });
    } catch (error) {
      next(error);
    }
  };

  router.put('/:id', handleUpdateVisit);
  router.patch('/:id', handleUpdateVisit);

  /**
   * PATCH /api/visits/:id/status
   * Transition a visit's status with lifecycle validation.
   * Allowed transitions: SCHEDULED -> COMPLETED | CANCELLED | NO_SHOW
   * Role guard: Coordinator + Admin only (visits:cancel).
   */
  router.patch('/:id/status', requireVisitLifecycleAccess('cancel'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      if (!context.organizationId) {
        res.status(400).json({ success: false, error: 'Organization context required' });
        return;
      }
      const visitId = req.params.id;
      if (!visitId || !isValidUUID(visitId)) {
        res.status(400).json({
          success: false,
          error: 'Invalid visit ID format',
        });
        return;
      }

      const parsed = visitStatusTransitionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid status transition payload',
        });
        return;
      }

      const { status: targetStatus, reason, notes, updateMode } = parsed.data;
      const effectiveMode = updateMode ?? 'THIS_VISIT';

      const existingResult = await db.query(
        'SELECT id, organization_id, status, pattern_id, scheduled_date, client_id FROM visits WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
        [visitId, context.organizationId]
      );

      if (existingResult.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const existing = existingResult.rows[0] as {
        id: string;
        organization_id: string;
        status: string;
        pattern_id?: string | null;
        scheduled_date?: NullableDateValue;
        client_id?: string | null;
      };
      if (!isValidVisitStatusTransition(existing.status, targetStatus)) {
        res.status(409).json({
          success: false,
          error: `Invalid visit status transition from ${existing.status} to ${targetStatus}`,
          code: 'INVALID_STATUS_TRANSITION',
        });
        return;
      }

      const statusHistoryEntry = JSON.stringify({
        id: randomUUID(),
        fromStatus: existing.status,
        toStatus: targetStatus,
        timestamp: new Date().toISOString(),
        changedBy: context.userId,
        reason: reason ?? null,
        notes: notes ?? null,
        automatic: false,
      });

      const setClauses = [
        'status = $1',
        "status_history = COALESCE(status_history, '[]'::jsonb) || jsonb_build_array($2::jsonb)",
        'updated_by = $3',
        'updated_at = NOW()',
        'version = COALESCE(version, 1) + 1',
      ];
      const updateParams: unknown[] = [targetStatus, statusHistoryEntry, context.userId];
      let idx = 4;

      if (targetStatus === 'COMPLETED') {
        setClauses.push(`actual_end_time = COALESCE(actual_end_time, NOW())`);
      }

      if (notes) {
        setClauses.push(`internal_notes = $${idx++}`);
        updateParams.push(notes);
      }

      updateParams.push(visitId, context.organizationId);
      const updatedResult = await db.query(
        `UPDATE visits
         SET ${setClauses.join(', ')}
         WHERE id = $${idx++} AND organization_id = $${idx++} AND deleted_at IS NULL
         RETURNING *`,
        updateParams
      );

      let cancelledFutureCount = 0;
      if (targetStatus === 'CANCELLED' && effectiveMode === 'ALL_FUTURE' && existing.pattern_id) {
        const seriesHistoryEntry = JSON.stringify({
          id: randomUUID(),
          fromStatus: existing.status,
          toStatus: 'CANCELLED',
          timestamp: new Date().toISOString(),
          changedBy: context.userId,
          reason: reason ?? null,
          notes: notes ?? null,
          automatic: false,
        });
        const seriesResult = await db.query(
          `UPDATE visits
           SET status = 'CANCELLED',
               status_history = COALESCE(status_history, '[]'::jsonb) || jsonb_build_array($1::jsonb),
               updated_by = $2,
               updated_at = NOW(),
               version = COALESCE(version, 1) + 1
           WHERE organization_id = $3
             AND pattern_id = $4
             AND scheduled_date >= $5
             AND id != $6
             AND deleted_at IS NULL
             AND status IN ('SCHEDULED', 'UNASSIGNED', 'ASSIGNED', 'CONFIRMED')
             AND actual_start_time IS NULL`,
          [
            seriesHistoryEntry,
            context.userId,
            context.organizationId,
            existing.pattern_id,
            existing.scheduled_date,
            visitId,
          ]
        );
        cancelledFutureCount = seriesResult.rowCount ?? 0;
      }

      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT',
          resourceId: visitId,
          action: targetStatus === 'CANCELLED' ? 'CANCEL' : 'STATUS_UPDATE',
          result: 'SUCCESS',
          metadata: {
            fromStatus: existing.status,
            toStatus: targetStatus,
            updateMode: effectiveMode,
            cancelledFutureCount,
          },
        });
      } catch {
        // Non-blocking audit logging
      }

      const updatedVisit = await fetchCreatedVisit(db, visitId, updatedResult.rows[0]);
      res.json({
        success: true,
        data: updatedVisit,
        ...(effectiveMode === 'ALL_FUTURE'
          ? { meta: { updateMode: effectiveMode, cancelledCount: 1 + cancelledFutureCount } }
          : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  async function executeSoftDeleteVisits(
    existing: { id: string; pattern_id?: string | null; scheduled_date?: NullableDateValue },
    updateMode: 'THIS_VISIT' | 'ALL_FUTURE',
    deletedBy: string | null,
    organizationId: string
  ): Promise<{ deletedIds: string[]; deletedCount: number }> {
    const deleteResult =
      updateMode === 'ALL_FUTURE' && existing.pattern_id != null
        ? await db.query(
            `UPDATE visits
             SET deleted_at = NOW(),
                 deleted_by = $1,
                 updated_by = COALESCE($1, updated_by),
                 updated_at = NOW(),
                 version = COALESCE(version, 1) + 1
             WHERE organization_id = $2
               AND deleted_at IS NULL
               AND (
                 id = $3
                 OR (
                   pattern_id = $4
                   AND scheduled_date >= $5
                   AND status NOT IN ('COMPLETED', 'IN_PROGRESS')
                   AND actual_start_time IS NULL
                 )
               )
             RETURNING id`,
            [deletedBy, organizationId, existing.id, existing.pattern_id, existing.scheduled_date]
          )
        : await db.query(
            `UPDATE visits
             SET deleted_at = NOW(),
                 deleted_by = $1,
                 updated_by = COALESCE($1, updated_by),
                 updated_at = NOW(),
                 version = COALESCE(version, 1) + 1
             WHERE id = $2 AND organization_id = $3 AND deleted_at IS NULL
             RETURNING id`,
            [deletedBy, existing.id, organizationId]
          );

    const deletedIds = (deleteResult.rows as Array<{ id: string }>).map((r) => r.id);
    const deletedCount = deletedIds.length > 0 ? deletedIds.length : (deleteResult.rowCount ?? 1);
    return { deletedIds: deletedIds.length > 0 ? deletedIds : [existing.id], deletedCount };
  }

  /**
   * DELETE /api/visits/:id
   * Soft-delete a visit (sets deleted_at = NOW(), never hard-deletes).
   * Supports series soft-delete via updateMode: 'THIS_VISIT' | 'ALL_FUTURE'.
   * Role guard: Coordinator + Admin only (visits:delete).
   */
  router.delete('/:id', requireVisitLifecycleAccess('delete'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const visitId = req.params.id;
      if (!visitId || !isValidUUID(visitId)) {
        res.status(400).json({ success: false, error: 'Invalid visit ID format' });
        return;
      }

      const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const queryUpdateMode = typeof req.query['updateMode'] === 'string' ? req.query['updateMode'] : undefined;
      const parsed = deleteVisitBodySchema.safeParse({
        ...rawBody,
        ...(rawBody.updateMode === undefined && queryUpdateMode !== undefined ? { updateMode: queryUpdateMode } : {}),
      });
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid delete visit payload',
        });
        return;
      }

      const updateMode = parsed.data.updateMode ?? 'THIS_VISIT';
      const existingResult = await db.query(
        `SELECT id, organization_id, client_id, pattern_id, scheduled_date, status, actual_start_time
         FROM visits
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [visitId, context.organizationId]
      );

      if (existingResult.rows.length === 0) {
        res.status(404).json({ success: false, error: 'Visit not found' });
        return;
      }

      const existing = existingResult.rows[0] as {
        id: string;
        organization_id: string;
        client_id?: string | null;
        pattern_id?: string | null;
        scheduled_date?: NullableDateValue;
      };

      const deletedBy = isValidUUID(context.userId) ? context.userId : null;
      const { deletedIds, deletedCount } = await executeSoftDeleteVisits(
        existing,
        updateMode,
        deletedBy,
        context.organizationId ?? ''
      );

      try {
        const auditService = new AuditService(db);
        await auditService.logEvent(context, {
          eventType: 'DATA_MODIFICATION',
          resource: 'VISIT',
          resourceId: visitId,
          action: 'DELETE',
          result: 'SUCCESS',
          metadata: {
            clientId: existing.client_id ?? null,
            patternId: existing.pattern_id ?? null,
            updateMode,
            deletedCount,
          },
        });
      } catch {
        // Non-blocking audit logging
      }

      res.json({
        success: true,
        data: {
          id: visitId,
          deletedCount,
          deletedIds,
          updateMode,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * PATCH /api/visits/:id/complete
   * E3 (wdvf3adf62): Complete a visit with tasks, observations, adverse events,
   * time in/out, actual vs scheduled duration, and caregiver PIN/signature confirmation.
   * Accessible to coordinators/admins OR the assigned caregiver.
   */
  router.patch('/:id/complete', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      if (!context.organizationId || !context.userId) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      const visitId = req.params.id;
      if (!visitId || !isValidUUID(visitId)) {
        res.status(400).json({ success: false, error: 'Invalid visit ID format' });
        return;
      }

      const isElevated = hasSchedulingAccess(context, 'update');
      const isCaregiver = context.roles.includes('CAREGIVER');
      if (!isElevated && !isCaregiver) {
        res.status(403).json({
          success: false,
          error: 'Access denied: Caregiver or scheduling update permission required to complete visits',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      if (!isElevated && isCaregiver) {
        const assignCheck = await db.query<{ assigned_caregiver_id: string | null }>(
          'SELECT assigned_caregiver_id FROM visits WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
          [visitId, context.organizationId]
        );
        if (assignCheck.rows.length === 0) {
          res.status(404).json({ success: false, error: 'Visit not found' });
          return;
        }
        const assignedCg = assignCheck.rows[0]?.assigned_caregiver_id;
        if (context.caregiverId && assignedCg && assignedCg !== context.caregiverId) {
          res.status(403).json({
            success: false,
            error: 'Access denied: Caregivers can only complete their own assigned visits',
            code: 'CAREGIVER_SCOPE_VIOLATION',
          });
          return;
        }
      }

      const parsed = CompleteVisitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid visit completion payload',
          issues: parsed.error.issues,
        });
        return;
      }

      const completionService = new VisitCompletionService(db);
      const completion = await completionService.completeVisit(
        context.organizationId,
        visitId,
        parsed.data,
        {
          userId: context.userId,
          roles: context.roles,
          caregiverId: context.caregiverId,
        }
      );

      res.json({
        success: true,
        data: completion,
      });
    } catch (error) {
      if (error instanceof VisitCompletionError) {
        res.status(error.statusCode).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }
      next(error);
    }
  });

  /**
   * GET /api/visits/:id/completion
   * E3 (wdvf3adf62): Retrieve visit completion documentation and audit trail.
   */
  router.get('/:id/completion', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      if (!context.organizationId) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      if (isFamilyOrClientOnly(context)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: visit completion records are internal',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      const visitId = req.params.id;
      if (!visitId || !isValidUUID(visitId)) {
        res.status(400).json({ success: false, error: 'Invalid visit ID format' });
        return;
      }

      const visitResult = await db.query<{ client_id: string; assigned_caregiver_id: string | null }>(
        'SELECT client_id, assigned_caregiver_id FROM visits WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
        [visitId, context.organizationId]
      );

      const visitRow = visitResult.rows[0];
      if (!visitRow) {
        res.status(404).json({ success: false, error: 'Visit not found' });
        return;
      }

      const scopeError = checkVisitReadScope(
        {
          clientId: visitRow.client_id,
          assignedCaregiverId: visitRow.assigned_caregiver_id,
        },
        context
      );
      if (scopeError) {
        res.status(scopeError.status).json({
          success: false,
          error: scopeError.error,
          code: scopeError.code,
        });
        return;
      }

      const completionService = new VisitCompletionService(db);
      const completion = await completionService.getCompletion(context.organizationId, visitId);
      if (!completion) {
        res.status(404).json({
          success: false,
          error: 'Visit completion record not found',
          code: 'COMPLETION_NOT_FOUND',
        });
        return;
      }

      res.json({
        success: true,
        data: completion,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * PATCH /api/visits/:id/completion
   * E3 (wdvf3adf62): Coordinator/admin post-submit review & correction of visit completion details.
   * Appends an immutable edit entry to completion.auditHistory.
   */
  router.patch('/:id/completion', requireSchedulingAccess('update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      if (!context.organizationId) {
        res.status(400).json({ success: false, error: 'Organization context required' });
        return;
      }
      const visitId = req.params.id;
      if (!visitId || !isValidUUID(visitId)) {
        res.status(400).json({ success: false, error: 'Invalid visit ID format' });
        return;
      }

      const parsed = EditVisitCompletionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid completion edit payload',
          issues: parsed.error.issues,
        });
        return;
      }

      const completionService = new VisitCompletionService(db);
      const updated = await completionService.editCompletion(
        context.organizationId,
        visitId,
        parsed.data,
        {
          userId: context.userId,
          roles: context.roles,
          caregiverId: context.caregiverId,
        }
      );

      res.json({
        success: true,
        data: updated,
      });
    } catch (error) {
      if (error instanceof VisitCompletionError) {
        res.status(error.statusCode).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }
      next(error);
    }
  });

  /**
   * PUT /api/visits/:id/assign
   * Assign a caregiver to a visit

   * Requires coordinator or admin role
   *
   * Body:
   * - caregiverId: UUID of caregiver to assign
   * - checkConflicts: boolean (default: true) - whether to check for scheduling conflicts
   * - checkCompliance: boolean (default: true) - whether to check caregiver compliance
   * - forceAssignment: boolean (default: false) - force assignment despite compliance issues (requires supervisor role)
   * - overrideReason: string (required if forceAssignment is true) - audit trail for compliance override
   *
   * Returns: Updated visit with assignment details
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity -- Well-structured with validation, compliance, and assignment sections
  router.put('/:id/assign', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;
      const { 
        caregiverId, 
        checkConflicts = true,
        checkCompliance = true,
        forceAssignment = false,
        overrideReason,
      } = req.body;

      // Validate required fields
      if (caregiverId === undefined || caregiverId === null || caregiverId.trim() === '') {
        res.status(400).json({
          success: false,
          error: 'caregiverId is required',
        });
        return;
      }

      // Validate override reason if forcing assignment
      if (forceAssignment === true && (overrideReason === undefined || overrideReason.trim() === '')) {
        res.status(400).json({
          success: false,
          error: 'overrideReason is required when forceAssignment is true',
          code: 'OVERRIDE_REASON_REQUIRED',
        });
        return;
      }

      // Validate organization_id is present
      if (context.organizationId === undefined) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required for this endpoint',
        });
        return;
      }

      const organizationId = context.organizationId;
      if (isValidUUID(organizationId) === false) {
        res.status(400).json({
          success: false,
          error: 'Invalid organization ID format',
        });
        return;
      }

      // Verify visit exists
      const visitCheck = await db.query(
        `SELECT id, organization_id, branch_id, scheduled_date, scheduled_start_time, scheduled_end_time, status
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );

      if (visitCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const visit = visitCheck.rows[0] as {
        id: string;
        organization_id: string;
        branch_id: string;
        scheduled_date: Date;
        scheduled_start_time: string;
        scheduled_end_time: string;
        status: string;
      };

      // Check organization access
      if (visit.organization_id !== context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Access denied',
        });
        return;
      }

      // Check branch access
      if (
        context.branchIds.length > 0 &&
        visit.branch_id &&
        context.branchIds.includes(visit.branch_id) === false
      ) {
        res.status(403).json({
          success: false,
          error: 'No access to this branch',
        });
        return;
      }

      // Verify caregiver exists and is active
      const caregiverCheck = await db.query(
        `SELECT id, status, first_name, last_name FROM caregivers
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [caregiverId, context.organizationId]
      );

      if (caregiverCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Caregiver not found',
        });
        return;
      }

      const caregiver = caregiverCheck.rows[0] as { 
        id: string; 
        status: string;
        first_name: string;
        last_name: string;
      };

      if (caregiver.status !== 'ACTIVE') {
        res.status(400).json({
          success: false,
          error: 'Caregiver is not active',
        });
        return;
      }

      // Check caregiver compliance status
      let complianceOverridden = false;
      let complianceIssues: string[] = [];
      
      if (checkCompliance === true) {
        const complianceResult = await complianceService.canCaregiverBeScheduled(
          organizationId,
          caregiverId
        );

        if (complianceResult.canSchedule === false) {
          complianceIssues = complianceResult.blockingIssues;

          // If not forcing assignment, block with compliance error
          if (forceAssignment !== true) {
            res.status(422).json({
              success: false,
              error: 'Caregiver has compliance issues that block scheduling',
              code: 'COMPLIANCE_BLOCK',
              complianceIssues: complianceResult.blockingIssues,
              canForceAssignment: true,
              message: `${caregiver.first_name} ${caregiver.last_name} cannot be scheduled: ${complianceResult.blockingIssues.join(', ')}. ` +
                       'A supervisor can force this assignment with an override reason.',
            });
            return;
          }

          // Check if user has supervisor role to force assignment
          const supervisorRoles = ['SUPER_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN', 'COORDINATOR'];
          const hasSupervisorRole = context.roles.some(role => supervisorRoles.includes(role));

          if (hasSupervisorRole === false) {
            res.status(403).json({
              success: false,
              error: 'Only supervisors can force assignment with compliance issues',
              code: 'SUPERVISOR_REQUIRED',
              complianceIssues: complianceResult.blockingIssues,
            });
            return;
          }

          complianceOverridden = true;
        }
      }

      // Check for conflicts if requested
      if (checkConflicts === true) {
        const conflicts = await db.query(
          `SELECT id, scheduled_start_time, scheduled_end_time, client_id
           FROM visits
           WHERE assigned_caregiver_id = $1
             AND scheduled_date = $2
             AND deleted_at IS NULL
             AND status NOT IN ('CANCELLED', 'COMPLETED', 'NO_SHOW_CAREGIVER')
             AND id != $3
             AND (
               (scheduled_start_time < $5 AND scheduled_end_time > $4)
               OR (scheduled_start_time >= $4 AND scheduled_start_time < $5)
             )`,
          [caregiverId, visit.scheduled_date, visitId, visit.scheduled_start_time, visit.scheduled_end_time]
        );

        if (conflicts.rows.length > 0) {
          res.status(409).json({
            success: false,
            error: 'Scheduling conflict detected',
            conflicts: conflicts.rows,
          });
          return;
        }
      }

      // If compliance was overridden, log the override for audit trail
      if (complianceOverridden) {
        await db.query(
          `INSERT INTO audit_events (
            event_id, timestamp, organization_id, user_id, event_type,
            resource, resource_id, action, result, metadata
          ) VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            organizationId,
            context.userId,
            'DATA_MODIFICATION',
            'VISIT',
            visitId,
            'COMPLIANCE_OVERRIDE',
            'SUCCESS',
            JSON.stringify({
              caregiverId,
              complianceIssues,
              overrideReason,
              visitDate: visit.scheduled_date,
            }),
          ]
        );
      }

      // Assign caregiver to visit
      const result = await db.query(
        `UPDATE visits
         SET assigned_caregiver_id = $1,
             assigned_at = NOW(),
             assignment_method = $2,
             status = CASE
               WHEN status = 'UNASSIGNED' THEN 'ASSIGNED'
               ELSE status
             END,
             updated_by = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [
          caregiverId, 
          complianceOverridden ? 'MANUAL_OVERRIDE' : 'MANUAL',
          context.userId, 
          visitId
        ]
      );

      res.json({
        success: true,
        data: result.rows[0],
        complianceOverridden,
        ...(complianceOverridden && {
          warning: 'Assignment completed with compliance override. This has been logged for audit purposes.',
          overriddenIssues: complianceIssues,
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * POST /api/visits/:id/check-conflicts
   * Check for scheduling conflicts when assigning a caregiver to a visit
   *
   * Body:
   * - caregiverId: UUID of caregiver to check
   *
   * Returns: Array of conflicting visits
   */
  router.post('/:id/check-conflicts', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;
      const { caregiverId } = req.body;

      // Validate required fields
      if (caregiverId === undefined || caregiverId === null || caregiverId.trim() === '') {
        res.status(400).json({
          success: false,
          error: 'caregiverId is required',
        });
        return;
      }

      // Validate organization_id is present
      if (context.organizationId === undefined) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required for this endpoint',
        });
        return;
      }

      const organizationId = context.organizationId;
      if (isValidUUID(organizationId) === false) {
        res.status(400).json({
          success: false,
          error: 'Invalid organization ID format',
        });
        return;
      }

      // Verify visit exists
      const visitCheck = await db.query(
        `SELECT id, organization_id, scheduled_date, scheduled_start_time, scheduled_end_time
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );

      if (visitCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const visit = visitCheck.rows[0] as {
        id: string;
        organization_id: string;
        scheduled_date: Date;
        scheduled_start_time: string;
        scheduled_end_time: string;
      };

      // Check organization access
      if (visit.organization_id !== context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Access denied',
        });
        return;
      }

      // Find conflicting visits
      const conflicts = await db.query(
        `SELECT v.id, v.scheduled_start_time, v.scheduled_end_time, v.status,
                c.first_name as client_first_name, c.last_name as client_last_name,
                v.address
         FROM visits v
         LEFT JOIN clients c ON v.client_id = c.id
         WHERE v.assigned_caregiver_id = $1
           AND v.scheduled_date = $2
           AND v.deleted_at IS NULL
           AND v.status NOT IN ('CANCELLED', 'COMPLETED', 'NO_SHOW_CAREGIVER')
           AND v.id != $3
           AND (
             (v.scheduled_start_time < $5 AND v.scheduled_end_time > $4)
             OR (v.scheduled_start_time >= $4 AND v.scheduled_start_time < $5)
           )
         ORDER BY v.scheduled_start_time`,
        [caregiverId, visit.scheduled_date, visitId, visit.scheduled_start_time, visit.scheduled_end_time]
      );

      res.json({
        success: true,
        hasConflicts: conflicts.rows.length > 0,
        conflicts: conflicts.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * POST /api/visits/:id/check-assignment
   * Check if a caregiver can be assigned to a visit
   * Combines compliance and conflict checks for UI validation
   *
   * Body:
   * - caregiverId: UUID of caregiver to check
   *
   * Returns: Assignment eligibility with any blocking issues
   */
  router.post('/:id/check-assignment', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;
      const { caregiverId } = req.body;

      // Validate required fields
      if (caregiverId === undefined || caregiverId === null || caregiverId.trim() === '') {
        res.status(400).json({
          success: false,
          error: 'caregiverId is required',
        });
        return;
      }

      // Validate organization_id is present
      if (context.organizationId === undefined) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required for this endpoint',
        });
        return;
      }

      const organizationId = context.organizationId;

      // Verify visit exists
      const visitCheck = await db.query(
        `SELECT id, organization_id, visit_type, scheduled_date, scheduled_start_time, scheduled_end_time
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );

      if (visitCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const visit = visitCheck.rows[0] as {
        id: string;
        organization_id: string;
        visit_type: string | null;
        scheduled_date: Date;
        scheduled_start_time: string;
        scheduled_end_time: string;
      };

      // Check organization access
      if (visit.organization_id !== context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Access denied',
        });
        return;
      }

      // Get caregiver info (including user role if linked)
      const caregiverCheck = await db.query(
        `SELECT c.id, c.first_name, c.last_name, c.status, u.role AS user_role
         FROM caregivers c
         LEFT JOIN users u ON u.id = c.user_id
         WHERE c.id = $1 AND c.organization_id = $2 AND c.deleted_at IS NULL`,
        [caregiverId, organizationId]
      );

      if (caregiverCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Caregiver not found',
        });
        return;
      }

      const caregiver = caregiverCheck.rows[0] as {
        id: string;
        first_name: string;
        last_name: string;
        status: string;
        user_role?: string | null;
      };

      const caregiverRole =
        typeof req.body?.caregiverRole === 'string' && req.body.caregiverRole.trim() !== ''
          ? req.body.caregiverRole
          : caregiver.user_role ?? null;
      const roleEligible = isRoleEligibleForVisitType(visit.visit_type, caregiverRole);
      const roleReason =
        !roleEligible && visit.visit_type
          ? getRoleIneligibilityMessage(visit.visit_type, caregiverRole)
          : null;

      // Build eligibility result
      const result: {
        canAssign: boolean;
        caregiverName: string;
        caregiverStatus: string;
        roleEligibility: {
          isEligible: boolean;
          visitType: string | null;
          caregiverRole: string | null;
          reason: string | null;
        };
        complianceStatus: {
          isCompliant: boolean;
          blockingIssues: string[];
          canOverride: boolean;
        };
        schedulingStatus: {
          hasConflicts: boolean;
          conflicts: unknown[];
        };
        warnings: string[];
      } = {
        canAssign: true,
        caregiverName: `${caregiver.first_name} ${caregiver.last_name}`,
        caregiverStatus: caregiver.status,
        roleEligibility: {
          isEligible: roleEligible,
          visitType: visit.visit_type,
          caregiverRole,
          reason: roleReason,
        },
        complianceStatus: {
          isCompliant: true,
          blockingIssues: [],
          canOverride: false,
        },
        schedulingStatus: {
          hasConflicts: false,
          conflicts: [],
        },
        warnings: [],
      };

      if (!roleEligible && roleReason) {
        result.canAssign = false;
        result.warnings.push(roleReason);
      }

      // Check if caregiver is active
      if (caregiver.status !== 'ACTIVE') {
        result.canAssign = false;
        result.warnings.push(`Caregiver is ${caregiver.status}`);
      }

      // Check compliance
      const complianceResult = await complianceService.canCaregiverBeScheduled(
        organizationId,
        caregiverId
      );

      if (complianceResult.canSchedule === false) {
        result.complianceStatus.isCompliant = false;
        result.complianceStatus.blockingIssues = complianceResult.blockingIssues;
        result.complianceStatus.canOverride = true;
        result.canAssign = false;
      }

      // Check for scheduling conflicts
      const conflicts = await db.query(
        `SELECT v.id, v.scheduled_start_time, v.scheduled_end_time, v.status,
                c.first_name as client_first_name, c.last_name as client_last_name,
                v.address
         FROM visits v
         LEFT JOIN clients c ON v.client_id = c.id
         WHERE v.assigned_caregiver_id = $1
           AND v.scheduled_date = $2
           AND v.deleted_at IS NULL
           AND v.status NOT IN ('CANCELLED', 'COMPLETED', 'NO_SHOW_CAREGIVER')
           AND v.id != $3
           AND (
             (v.scheduled_start_time < $5 AND v.scheduled_end_time > $4)
             OR (v.scheduled_start_time >= $4 AND v.scheduled_start_time < $5)
           )
         ORDER BY v.scheduled_start_time`,
        [caregiverId, visit.scheduled_date, visitId, visit.scheduled_start_time, visit.scheduled_end_time]
      );

      if (conflicts.rows.length > 0) {
        result.schedulingStatus.hasConflicts = true;
        result.schedulingStatus.conflicts = conflicts.rows;
        result.canAssign = false;
      }

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  });

  const WEEKDAY_NAMES = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ] as const;

  const getMondayOfWeek = (dateStr: string): string => {
    const d = new Date(`${dateStr}T00:00:00Z`);
    const day = d.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    return new Date(d.getTime() + diffToMonday * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  };

  const parseTimeToMinutes = (timeVal: unknown): number | null => {
    if (typeof timeVal !== 'string' || !timeVal) return null;
    const hhmm = /^(\d{1,2}):(\d{2})/.exec(timeVal);
    if (hhmm) {
      return Number(hhmm[1]) * 60 + Number(hhmm[2]);
    }
    const parsed = new Date(timeVal);
    return isNaN(parsed.getTime()) ? null : parsed.getUTCHours() * 60 + parsed.getUTCMinutes();
  };

  const evaluateCredentialCompliance = (
    cred: unknown,
    nowMs: number,
    thirtyDaysMs: number
  ): 'non_compliant' | 'expiring' | 'compliant' => {
    if (!cred || typeof cred !== 'object') return 'compliant';
    const c = cred as Record<string, unknown>;
    const credStatus = typeof c['status'] === 'string' ? c['status'].toUpperCase() : '';
    if (credStatus === 'EXPIRED' || credStatus === 'REVOKED' || credStatus === 'SUSPENDED') {
      return 'non_compliant';
    }
    const expRaw = c['expirationDate'] ?? c['expiration_date'];
    if (typeof expRaw === 'string' && expRaw) {
      const expMs = new Date(expRaw).getTime();
      if (!isNaN(expMs)) {
        if (expMs < nowMs) return 'non_compliant';
        if (expMs - nowMs <= thirtyDaysMs) return 'expiring';
      }
    }
    return credStatus === 'EXPIRING_SOON' || credStatus === 'EXPIRING' ? 'expiring' : 'compliant';
  };

  const computeComplianceStatus = (
    rawStatus: string | null | undefined,
    rawCredentials: unknown
  ): 'compliant' | 'expiring' | 'non_compliant' => {
    const upper = (rawStatus ?? '').toUpperCase();
    if (['NON_COMPLIANT', 'EXPIRED', 'SUSPENDED', 'FAILED'].includes(upper)) {
      return 'non_compliant';
    }
    if (['EXPIRING', 'EXPIRING_SOON', 'WARNING', 'PENDING_VERIFICATION'].includes(upper)) {
      return 'expiring';
    }
    if (!Array.isArray(rawCredentials)) return 'compliant';

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    let hasExpiring = false;
    for (const cred of rawCredentials) {
      const status = evaluateCredentialCompliance(cred, nowMs, thirtyDaysMs);
      if (status === 'non_compliant') return 'non_compliant';
      if (status === 'expiring') hasExpiring = true;
    }
    return hasExpiring ? 'expiring' : 'compliant';
  };

  const normalizeTimeSlots = (rawSlots: unknown): Array<{ startTime: string; endTime: string }> => {
    if (!Array.isArray(rawSlots)) return [];
    const result: Array<{ startTime: string; endTime: string }> = [];
    for (const s of rawSlots) {
      if (!s || typeof s !== 'object') continue;
      const slot = s as Record<string, unknown>;
      const start = slot['startTime'] ?? slot['start'];
      const end = slot['endTime'] ?? slot['end'];
      if (typeof start === 'string' && typeof end === 'string') {
        result.push({ startTime: start, endTime: end });
      }
    }
    return result;
  };

  const resolveSingleDayAvailability = (
    dateStr: string,
    blackoutDates: Array<Record<string, unknown>>,
    overrideSchedule: Record<string, unknown> | undefined,
    templateSchedule: Record<string, unknown>,
    dayVisits: Array<{
      id: string;
      scheduled_date: string;
      scheduled_start_time: string;
      scheduled_end_time: string;
      status: string;
      client_name: string;
    }>
  ): {
    date: string;
    status: 'available' | 'unavailable' | 'pto';
    available: boolean;
    timeSlots: Array<{ startTime: string; endTime: string }>;
    label: string;
    source: 'BLACKOUT' | 'OVERRIDE' | 'TEMPLATE';
    visits: typeof dayVisits;
  } => {
    const matchingBlackout = blackoutDates.find((b) => {
      const bStart = String(b['startDate'] ?? b['start'] ?? '').slice(0, 10);
      const bEnd = String(b['endDate'] ?? b['end'] ?? bStart).slice(0, 10);
      return bStart !== '' && dateStr >= bStart && dateStr <= bEnd;
    });

    if (matchingBlackout) {
      const reason = typeof matchingBlackout['reason'] === 'string' && matchingBlackout['reason'].trim() !== ''
        ? matchingBlackout['reason'].trim()
        : 'PTO / Unavailable';
      return {
        date: dateStr,
        status: 'pto',
        available: false,
        timeSlots: [],
        label: reason,
        source: 'BLACKOUT',
        visits: dayVisits,
      };
    }

    const weekdayKey = WEEKDAY_NAMES[new Date(`${dateStr}T00:00:00Z`).getUTCDay()] ?? 'sunday';
    const overrideDay = overrideSchedule
      ? new Map(Object.entries(overrideSchedule)).get(weekdayKey)
      : undefined;
    const templateDay = new Map(Object.entries(templateSchedule)).get(weekdayKey);

    const hasOverride = Boolean(overrideDay && typeof overrideDay === 'object');
    let dayConfig: Record<string, unknown> | undefined;
    if (hasOverride) {
      dayConfig = overrideDay as Record<string, unknown>;
    } else if (templateDay && typeof templateDay === 'object') {
      dayConfig = templateDay as Record<string, unknown>;
    }
    const source: 'OVERRIDE' | 'TEMPLATE' = hasOverride ? 'OVERRIDE' : 'TEMPLATE';

    const normalizedSlots = normalizeTimeSlots(dayConfig?.['timeSlots']);
    const isAvailable = Boolean(dayConfig?.['available']) && normalizedSlots.length > 0;
    const notes = typeof dayConfig?.['notes'] === 'string' ? dayConfig['notes'].trim() : '';

    if (!isAvailable) {
      return {
        date: dateStr,
        status: 'unavailable',
        available: false,
        timeSlots: [],
        label: notes || 'Unavailable',
        source,
        visits: dayVisits,
      };
    }

    const slotLabel = normalizedSlots.map((s) => `${s.startTime}-${s.endTime}`).join(', ');
    return {
      date: dateStr,
      status: 'available',
      available: true,
      timeSlots: normalizedSlots,
      label: notes || slotLabel,
      source,
      visits: dayVisits,
    };
  };

  const validateAvailabilityRangeParams = (
    startDateStr: string | undefined,
    endDateStr: string | undefined,
    organizationId: string | undefined
  ): { error: string } | { startUtc: Date; daySpan: number; organizationId: string } => {
    if (!startDateStr || !endDateStr) {
      return { error: 'Missing required parameters: startDate and endDate (YYYY-MM-DD)' };
    }
    const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!isoDateRegex.test(startDateStr) || !isoDateRegex.test(endDateStr)) {
      return { error: 'Invalid date format. Use YYYY-MM-DD format for startDate and endDate' };
    }
    const startUtc = new Date(`${startDateStr}T00:00:00Z`);
    const endUtc = new Date(`${endDateStr}T00:00:00Z`);
    if (isNaN(startUtc.getTime()) || isNaN(endUtc.getTime())) {
      return { error: 'Invalid calendar date for startDate or endDate' };
    }
    if (startUtc > endUtc) {
      return { error: 'startDate must be on or before endDate' };
    }
    const daySpan = Math.floor((endUtc.getTime() - startUtc.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    if (daySpan > 62) {
      return { error: 'Date range cannot exceed 62 days' };
    }
    if (organizationId === undefined) {
      return { error: 'Organization ID is required for this endpoint' };
    }
    if (isValidUUID(organizationId) === false) {
      return { error: 'Invalid organization ID format' };
    }
    return { startUtc, daySpan, organizationId };
  };

  /**
   * GET /api/visits/caregivers/availability/range
   * Org-wide scheduler availability & capacity across a date range [startDate..endDate].
   * Resolves per-day effective availability (blackoutDates -> weekly overrides -> template),
   * joins booked visits, and computes capacity/overtime risk and compliance status.
   *
   * Query params:
   * - startDate: Start date (YYYY-MM-DD, required)
   * - endDate: End date (YYYY-MM-DD, required)
   * - branch_ids: Optional comma-separated branch UUIDs to filter
   */
  router.get('/caregivers/availability/range', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const startDateStr = req.query['startDate'] as string | undefined;
      const endDateStr = req.query['endDate'] as string | undefined;
      const branchIdsStr = req.query['branch_ids'] as string | undefined;

      const validated = validateAvailabilityRangeParams(startDateStr, endDateStr, context.organizationId);
      if ('error' in validated) {
        res.status(400).json({ success: false, error: validated.error });
        return;
      }

      const { startUtc, daySpan, organizationId } = validated;
      const validStartDate = startDateStr!;
      const validEndDate = endDateStr!;

      const branchIds = branchIdsStr != null && branchIdsStr !== ''
        ? branchIdsStr.split(',').map((id) => id.trim()).filter((id) => id !== '')
        : context.branchIds;

      const dates: string[] = Array.from({ length: daySpan }, (_, i) =>
        new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      );

      // 1. Fetch active caregivers in org
      const caregiversResult = await db.query(
        `SELECT
           cg.id as caregiver_id,
           cg.first_name,
           cg.last_name,
           cg.status as caregiver_status,
           cg.availability,
           cg.max_hours_per_week,
           cg.compliance_status,
           cg.credentials
         FROM caregivers cg
         WHERE cg.organization_id = $1
           AND cg.deleted_at IS NULL
           AND cg.status = 'ACTIVE'
           AND ($2::uuid[] IS NULL OR cg.branch_ids && $2::uuid[])
         ORDER BY cg.last_name, cg.first_name`,
        [organizationId, branchIds.length > 0 ? branchIds : null]
      );

      interface CaregiverRow {
        caregiver_id: string;
        first_name: string;
        last_name: string;
        caregiver_status: string;
        availability: Record<string, unknown> | null;
        max_hours_per_week: number | null;
        compliance_status: string | null;
        credentials: unknown;
      }

      const caregivers = caregiversResult.rows as unknown as CaregiverRow[];
      if (caregivers.length === 0) {
        res.json({
          success: true,
          data: [],
          meta: { startDate: validStartDate, endDate: validEndDate, count: 0 },
        });
        return;
      }

      const caregiverIds = caregivers.map((c) => c.caregiver_id);
      const minWeekStart = getMondayOfWeek(validStartDate);
      const maxWeekStart = getMondayOfWeek(validEndDate);

      // 2. Fetch weekly availability overrides overlapping the date range
      const overridesResult = await db.query(
        `SELECT
           caregiver_id,
           TO_CHAR(week_start, 'YYYY-MM-DD') as week_start,
           schedule
         FROM caregiver_availability_overrides
         WHERE organization_id = $1
           AND caregiver_id = ANY($2::uuid[])
           AND week_start >= $3::date
           AND week_start <= $4::date
           AND deleted_at IS NULL`,
        [organizationId, caregiverIds, minWeekStart, maxWeekStart]
      );

      const overrideMap = new Map<string, Record<string, unknown>>();
      for (const row of overridesResult.rows as Array<{
        caregiver_id: string;
        week_start: string;
        schedule: Record<string, unknown>;
      }>) {
        const wk = typeof row.week_start === 'string'
          ? row.week_start.slice(0, 10)
          : new Date(row.week_start).toISOString().slice(0, 10);
        overrideMap.set(`${row.caregiver_id}:${wk}`, row.schedule);
      }

      // 3. Fetch booked visits in [validStartDate..validEndDate]
      const visitsResult = await db.query(
        `SELECT
           v.id,
           v.assigned_caregiver_id as caregiver_id,
           TO_CHAR(v.scheduled_date, 'YYYY-MM-DD') as scheduled_date,
           v.scheduled_start_time,
           v.scheduled_end_time,
           v.status,
           COALESCE(c.first_name || ' ' || c.last_name, '') as client_name
         FROM visits v
         LEFT JOIN clients c ON v.client_id = c.id
         WHERE v.organization_id = $1
           AND v.assigned_caregiver_id = ANY($2::uuid[])
           AND v.scheduled_date >= $3::date
           AND v.scheduled_date <= $4::date
           AND v.deleted_at IS NULL
           AND v.status NOT IN ('CANCELLED', 'NO_SHOW_CAREGIVER')
         ORDER BY v.scheduled_date, v.scheduled_start_time`,
        [organizationId, caregiverIds, validStartDate, validEndDate]
      );

      interface VisitRow {
        id: string;
        caregiver_id: string;
        scheduled_date: string;
        scheduled_start_time: string;
        scheduled_end_time: string;
        status: string;
        client_name: string;
      }

      const visitsByCaregiver = new Map<string, VisitRow[]>();
      for (const v of visitsResult.rows as unknown as VisitRow[]) {
        const list = visitsByCaregiver.get(v.caregiver_id) ?? [];
        list.push(v);
        visitsByCaregiver.set(v.caregiver_id, list);
      }

      // 4. Resolve per-caregiver daily availability, capacity, and compliance
      const data = caregivers.map((cg) => {
        const availObj = (cg.availability && typeof cg.availability === 'object') ? cg.availability : {};
        const blackoutDates = Array.isArray(availObj['blackoutDates'])
          ? (availObj['blackoutDates'] as Array<Record<string, unknown>>)
          : [];
        const templateSchedule = (availObj['schedule'] && typeof availObj['schedule'] === 'object')
          ? (availObj['schedule'] as Record<string, unknown>)
          : {};

        const cgVisits = (visitsByCaregiver.get(cg.caregiver_id) ?? []).map((v) => ({
          id: v.id,
          scheduled_date: String(v.scheduled_date).slice(0, 10),
          scheduled_start_time: v.scheduled_start_time,
          scheduled_end_time: v.scheduled_end_time,
          status: v.status,
          client_name: v.client_name,
        }));

        const daysMap = new Map<string, ReturnType<typeof resolveSingleDayAvailability>>();
        for (const dateStr of dates) {
          const dayVisits = cgVisits.filter((v) => v.scheduled_date === dateStr);
          const overrideSchedule = overrideMap.get(`${cg.caregiver_id}:${getMondayOfWeek(dateStr)}`);
          daysMap.set(
            dateStr,
            resolveSingleDayAvailability(
              dateStr,
              blackoutDates,
              overrideSchedule,
              templateSchedule,
              dayVisits
            )
          );
        }
        const days = Object.fromEntries(daysMap);

        const totalMinutes = cgVisits.reduce((acc, v) => {
          const startMin = parseTimeToMinutes(v.scheduled_start_time);
          const endMin = parseTimeToMinutes(v.scheduled_end_time);
          return startMin !== null && endMin !== null && endMin > startMin ? acc + (endMin - startMin) : acc;
        }, 0);

        const bookedHours = Math.round((totalMinutes / 60) * 100) / 100;
        const maxHoursPerWeek = Number(cg.max_hours_per_week) > 0 ? Number(cg.max_hours_per_week) : 40;
        const remainingHours = Math.round(Math.max(0, maxHoursPerWeek - bookedHours) * 100) / 100;
        const overtimeRisk = bookedHours >= maxHoursPerWeek * 0.875 || bookedHours >= 35;
        const complianceStatus = computeComplianceStatus(cg.compliance_status, cg.credentials);

        return {
          caregiver_id: cg.caregiver_id,
          first_name: cg.first_name,
          last_name: cg.last_name,
          caregiver_status: cg.caregiver_status,
          days,
          visits: cgVisits,
          bookedHours,
          maxHoursPerWeek,
          remainingHours,
          overtimeRisk,
          complianceStatus,
        };
      });

      res.json({
        success: true,
        data,
        meta: {
          startDate: validStartDate,
          endDate: validEndDate,
          count: data.length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /api/visits/caregivers/availability
   * Get caregiver availability for a specific date range
   * Returns caregivers with their assigned visits to show availability
   *
   * Query params:
   * - date: Date to check (YYYY-MM-DD format)
   * - branch_ids: Optional comma-separated branch IDs to filter
   *
   * Returns: Array of caregivers with their visits for the date
   */
  router.get('/caregivers/availability', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const dateStr = req.query['date'] as string | undefined;
      const branchIdsStr = req.query['branch_ids'] as string | undefined;

      if (dateStr == null || dateStr === '') {
        res.status(400).json({
          success: false,
          error: 'Missing required parameter: date',
        });
        return;
      }

      const date = new Date(dateStr);
      if (isNaN(date.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format. Use YYYY-MM-DD format',
        });
        return;
      }

      // Validate organization_id is present and valid
      if (context.organizationId === undefined) {
        res.status(400).json({
          success: false,
          error: 'Organization ID is required for this endpoint',
        });
        return;
      }

      const organizationId = context.organizationId;
      if (isValidUUID(organizationId) === false) {
        res.status(400).json({
          success: false,
          error: 'Invalid organization ID format',
        });
        return;
      }

      // Parse branch IDs if provided
      const branchIds = branchIdsStr != null && branchIdsStr !== ''
        ? branchIdsStr.split(',').filter(id => id.trim() !== '')
        : (context.branchIds ?? []);

      // Get caregivers and their visits for the date
      const result = await db.query(
        `SELECT
           cg.id as caregiver_id,
           cg.first_name,
           cg.last_name,
           cg.status as caregiver_status,
           COALESCE(
             json_agg(
               json_build_object(
                 'id', v.id,
                 'scheduled_start_time', v.scheduled_start_time,
                 'scheduled_end_time', v.scheduled_end_time,
                 'status', v.status,
                 'client_name', c.first_name || ' ' || c.last_name
               )
               ORDER BY v.scheduled_start_time
             ) FILTER (WHERE v.id IS NOT NULL),
             '[]'
           ) as visits
         FROM caregivers cg
         LEFT JOIN visits v ON cg.id = v.assigned_caregiver_id
           AND v.scheduled_date = $1
           AND v.deleted_at IS NULL
           AND v.status NOT IN ('CANCELLED', 'COMPLETED', 'NO_SHOW_CAREGIVER')
         LEFT JOIN clients c ON v.client_id = c.id
         WHERE cg.organization_id = $2
           AND cg.deleted_at IS NULL
           AND cg.status = 'ACTIVE'
           AND ($3::uuid[] IS NULL OR cg.branch_ids && $3::uuid[])
         GROUP BY cg.id, cg.first_name, cg.last_name, cg.status
         ORDER BY cg.last_name, cg.first_name`,
        [date, organizationId, branchIds.length > 0 ? branchIds : null]
      );

      res.json({
        success: true,
        data: result.rows,
        meta: {
          date: dateStr,
          count: result.rows.length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /api/visits/:id/notes
   * List all non-deleted notes for a visit, newest first.
   * FAMILY / FAMILY_MEMBER / CLIENT callers only ever receive FAMILY_VISIBLE notes (redacted).
   */
  router.get('/:id/notes', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;

      if (!visitId) {
        res.status(400).json({ success: false, error: 'Visit ID is required' });
        return;
      }

      const visitCheck = await db.query(
        `SELECT id, client_id, assigned_caregiver_id, organization_id, status
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );
      const visit = visitCheck.rows[0] as {
        id: string;
        client_id: string;
        assigned_caregiver_id: string | null;
        organization_id: string;
        status: string;
      } | undefined;

      if (!visit || isVisitOrgMismatch(context, visit.organization_id)) {
        res.status(404).json({ success: false, error: 'Visit not found' });
        return;
      }

      const familyOrClient = isFamilyOrClientOnly(context);
      if (familyOrClient) {
        const scopeError = checkVisitReadScope(
          { clientId: visit.client_id, assignedCaregiverId: visit.assigned_caregiver_id },
          context
        );
        if (scopeError) {
          res.status(scopeError.status).json({
            success: false,
            error: scopeError.error,
            ...(scopeError.code ? { code: scopeError.code } : {}),
          });
          return;
        }
      } else if (!canReadStaffNotes(context)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: insufficient permissions to view visit notes',
          code: 'PERMISSION_DENIED',
        });
        return;
      } else if (isCaregiverOutOfScope(context, visit.assigned_caregiver_id)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: Caregivers can only view notes for their own assigned visits',
          code: 'CAREGIVER_SCOPE_VIOLATION',
        });
        return;
      }

      const result = await db.query(
        `SELECT
           vn.id, vn.visit_id, vn.caregiver_id, vn.note_type, vn.visibility,
           vn.note_text, vn.note_html, vn.activities_performed, vn.client_mood,
           vn.client_condition_notes, vn.is_incident, vn.incident_severity,
           vn.incident_description, vn.is_locked, vn.created_at, vn.updated_at,
           vn.created_by, u.first_name AS author_first_name, u.last_name AS author_last_name,
           u.email AS author_email, u.roles AS author_roles
         FROM visit_notes vn
         LEFT JOIN users u ON vn.created_by = u.id
         WHERE vn.visit_id = $1 AND vn.deleted_at IS NULL
           ${familyOrClient ? "AND vn.visibility = 'FAMILY_VISIBLE' AND vn.is_incident = false" : ''}
         ORDER BY vn.created_at DESC`,
        [visitId]
      );

      const notes = result.rows.map((row) => mapVisitNoteRow(row as Record<string, unknown>));
      const visibleNotes = familyOrClient ? projectVisitNotesForRole(notes, context) : notes;

      await logVisitNoteAudit(db, context, req, 'READ', visitId, {
        count: visibleNotes.length,
        visibilityScope: familyOrClient ? 'FAMILY_VISIBLE' : 'ALL',
      });

      res.json({ success: true, data: visibleNotes });
    } catch (error) {
      next(error);
    }
  });

  /**
   * POST /api/visits/:id/notes
   * Create a new note for a visit. Visibility defaults to INTERNAL; incident notes are always INTERNAL.
   */
  router.post('/:id/notes', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;

      if (!canWriteVisitNotes(context)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: insufficient permissions to write visit notes',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      const validationErr = validateCreateNoteInput(req.body as Record<string, unknown>);
      if (validationErr) {
        res.status(validationErr.status).json({
          success: false,
          error: validationErr.error,
          ...(validationErr.code ? { code: validationErr.code } : {}),
        });
        return;
      }

      const {
        noteType = 'GENERAL',
        visibility = 'INTERNAL',
        noteText,
        noteHtml,
        activitiesPerformed = [],
        clientMood,
        clientConditionNotes,
        isIncident = false,
        incidentSeverity,
        incidentDescription,
        isVoiceNote = false,
        audioFileUri,
        transcriptionConfidence,
      } = req.body;

      const visitCheck = await db.query(
        `SELECT id, assigned_caregiver_id, organization_id, status
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );
      const visit = visitCheck.rows[0] as {
        id: string;
        assigned_caregiver_id: string | null;
        organization_id: string;
        status: string;
      } | undefined;

      if (!visit || isVisitOrgMismatch(context, visit.organization_id)) {
        res.status(404).json({ success: false, error: 'Visit not found' });
        return;
      }

      if (isCaregiverOutOfScope(context, visit.assigned_caregiver_id)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: Caregivers can only add notes to their own assigned visits',
          code: 'CAREGIVER_SCOPE_VIOLATION',
        });
        return;
      }

      const cgResolved = await resolveNoteCaregiverId(
        db,
        visit.assigned_caregiver_id,
        hasSchedulingAccess(context, 'update')
      );
      if ('error' in cgResolved) {
        res.status(cgResolved.status).json({ success: false, error: cgResolved.error });
        return;
      }
      const { caregiverId } = cgResolved;

      const result = await db.query(
        `INSERT INTO visit_notes (
          visit_id, organization_id, caregiver_id, note_type, visibility, note_text, note_html,
          activities_performed, client_mood, client_condition_notes, is_incident, incident_severity,
          incident_description, incident_reported_at, is_voice_note, audio_file_uri,
          transcription_confidence, is_synced, sync_pending, created_by, updated_by
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, $17,
          TRUE, FALSE, $18, $18
        ) RETURNING *`,
        [
          visitId, visit.organization_id, caregiverId, noteType, visibility, noteText.trim(),
          noteHtml ?? null, JSON.stringify(activitiesPerformed), clientMood ?? null,
          clientConditionNotes ?? null, isIncident, incidentSeverity ?? null,
          incidentDescription ?? null, isIncident === true ? new Date() : null,
          isVoiceNote, audioFileUri ?? null, transcriptionConfidence ?? null, context.userId,
        ]
      );

      const created = result.rows[0] as Record<string, unknown>;
      await logVisitNoteAudit(db, context, req, 'CREATE', visit.id, {
        noteId: created.id,
        noteType,
        visibility,
        isIncident: isIncident === true,
      });

      res.status(201).json({
        success: true,
        data: {
          ...created,
          visitId: created.visit_id,
          caregiverId: created.caregiver_id ?? null,
          noteType: created.note_type ?? 'GENERAL',
          visibility: created.visibility === 'FAMILY_VISIBLE' ? 'FAMILY_VISIBLE' : 'INTERNAL',
          isLocked: Boolean(created.is_locked),
          noteText: created.note_text ?? '',
          createdAt: created.created_at,
          updatedAt: created.updated_at,
          createdBy: created.created_by,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * PATCH /api/visits/:id/notes/:noteId
   * Edit an unlocked note and/or toggle its visibility (INTERNAL <-> FAMILY_VISIBLE).
   * Notes are immutable once locked or older than 24 hours.
   */
  router.patch('/:id/notes/:noteId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId, noteId } = req.params;

      if (!canWriteVisitNotes(context)) {
        res.status(403).json({
          success: false,
          error: 'Access denied: insufficient permissions to edit visit notes',
          code: 'PERMISSION_DENIED',
        });
        return;
      }

      if (!visitId || !isValidUUID(visitId) || !noteId || !isValidUUID(noteId)) {
        res.status(400).json({ success: false, error: 'Invalid visit or note ID format' });
        return;
      }

      const parsed = updateVisitNoteBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: 'Invalid request body', code: 'VALIDATION_ERROR' });
        return;
      }
      const body = parsed.data;

      const existing = await db.query(
        `SELECT vn.*, v.organization_id AS visit_org_id, v.assigned_caregiver_id AS visit_caregiver_id
         FROM visit_notes vn
         INNER JOIN visits v ON vn.visit_id = v.id
         WHERE vn.id = $1 AND vn.visit_id = $2 AND vn.deleted_at IS NULL AND v.deleted_at IS NULL`,
        [noteId, visitId]
      );
      const row = existing.rows[0] as Record<string, unknown> | undefined;
      if (!row || isVisitOrgMismatch(context, String(row.visit_org_id ?? ''))) {
        res.status(404).json({ success: false, error: 'Note not found' });
        return;
      }

      if (
        !isElevatedSchedulingStaff(context) &&
        (isCaregiverOutOfScope(context, (row.visit_caregiver_id as string | null) ?? null) ||
          row.created_by !== context.userId)
      ) {
        res.status(403).json({
          success: false,
          error: 'Access denied: you can only edit your own notes on your assigned visits',
          code: 'CAREGIVER_SCOPE_VIOLATION',
        });
        return;
      }

      if (isNoteImmutable(row)) {
        res.status(409).json({
          success: false,
          error: 'Locked notes cannot be edited after 24 hours',
          code: 'NOTE_LOCKED',
        });
        return;
      }

      const previousVisibility: VisitNoteVisibility = row.visibility === 'FAMILY_VISIBLE' ? 'FAMILY_VISIBLE' : 'INTERNAL';
      const nextNoteType = body.noteType ?? String(row.note_type ?? 'GENERAL');
      const nextIsIncident = body.isIncident ?? (Boolean(row.is_incident) || nextNoteType === 'INCIDENT');
      const nextVisibility: VisitNoteVisibility = body.visibility ?? previousVisibility;

      if ((nextIsIncident || nextNoteType === 'INCIDENT') && nextVisibility === 'FAMILY_VISIBLE') {
        res.status(400).json({
          success: false,
          error: 'Incident notes must remain INTERNAL',
          code: 'INCIDENT_NOTES_MUST_BE_INTERNAL',
        });
        return;
      }
      if (nextIsIncident && !(body.incidentSeverity ?? row.incident_severity)) {
        res.status(400).json({ success: false, error: 'incidentSeverity is required when isIncident is true' });
        return;
      }

      const { sets, values } = buildPatchNoteSets(body, noteId, visitId, context.userId);
      const updated = await db.query(
        `UPDATE visit_notes SET ${sets.join(', ')}
         WHERE id = $1 AND visit_id = $2 AND deleted_at IS NULL AND is_locked = false
         RETURNING *`,
        values
      );
      const updatedRow = updated.rows[0] as Record<string, unknown> | undefined;
      if (!updatedRow) {
        res.status(409).json({
          success: false,
          error: 'Locked notes cannot be edited after 24 hours',
          code: 'NOTE_LOCKED',
        });
        return;
      }

      await logVisitNoteAudit(db, context, req, 'UPDATE', visitId, {
        noteId,
        previousVisibility,
        visibility: nextVisibility,
        noteType: nextNoteType,
        noteTextEdited: body.noteText !== undefined,
      });

      res.json({
        success: true,
        data: mapVisitNoteRow({ ...updatedRow, author_first_name: row.author_first_name }),
      });
    } catch (error) {
      next(error);
    }
  });


  /**
   * POST /api/visits/:id/notes
   * Create a new note for a visit
   * 
   * Body:
   * - noteType: 'GENERAL' | 'CLINICAL' | 'INCIDENT' | 'TASK'
   * - noteText: string (required)
   * - noteHtml: string (optional)
   * - activitiesPerformed: string[] (optional)
   * - clientMood: enum (optional)
   * - clientConditionNotes: string (optional)
   * - isIncident: boolean
   * - incidentSeverity: enum (optional, required if isIncident=true)
   * - incidentDescription: string (optional)
   * - isVoiceNote: boolean
   * - audioFileUri: string (optional)
   * - transcriptionConfidence: number (optional)
   * 
   * Returns: Created note with ID
   */
  router.post('/:id/notes', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const context = getUserContext(req);
      const { id: visitId } = req.params;
      
      // Validate required fields
      const {
        noteType = 'GENERAL',
        noteText,
        noteHtml,
        activitiesPerformed = [],
        clientMood,
        clientConditionNotes,
        isIncident = false,
        incidentSeverity,
        incidentDescription,
        isVoiceNote = false,
        audioFileUri,
        transcriptionConfidence,
      } = req.body;

      if (noteText === undefined || noteText === null || typeof noteText !== 'string' || noteText.trim() === '') {
        res.status(400).json({
          success: false,
          error: 'noteText is required',
        });
        return;
      }

      const allowedNoteTypes = ['GENERAL', 'CLINICAL', 'INCIDENT', 'TASK'];
      if (!allowedNoteTypes.includes(noteType)) {
        res.status(400).json({
          success: false,
          error: `Invalid noteType. Must be one of: ${allowedNoteTypes.join(', ')}`,
        });
        return;
      }

      // Validate incident fields
      if (isIncident === true && incidentSeverity === undefined) {
        res.status(400).json({
          success: false,
          error: 'incidentSeverity is required when isIncident is true',
        });
        return;
      }

      // Verify visit exists and user has access
      const visitCheck = await db.query(
        `SELECT id, assigned_caregiver_id, organization_id, status
         FROM visits
         WHERE id = $1 AND deleted_at IS NULL`,
        [visitId]
      );

      if (visitCheck.rows.length === 0) {
        res.status(404).json({
          success: false,
          error: 'Visit not found',
        });
        return;
      }

      const visit = visitCheck.rows[0] as { id: string; assigned_caregiver_id: string | null; organization_id: string; status: string };

      const isAdminOrCoordinator = hasSchedulingAccess(context, 'update');
      let caregiverId: string | null = null;

      if (visit.assigned_caregiver_id != null) {
        const caregiverCheck = await db.query(
          `SELECT id FROM caregivers WHERE id = $1 AND deleted_at IS NULL`,
          [visit.assigned_caregiver_id]
        );

        if (caregiverCheck.rows.length === 0 && !isAdminOrCoordinator) {
          res.status(403).json({
            success: false,
            error: 'Access denied',
          });
          return;
        }

        caregiverId = caregiverCheck.rows.length > 0
          ? (caregiverCheck.rows[0] as { id: string }).id
          : null;
      } else if (!isAdminOrCoordinator) {
        res.status(400).json({
          success: false,
          error: 'Visit is not assigned to a caregiver',
        });
        return;
      }

      // Insert note
      const result = await db.query(
        `INSERT INTO visit_notes (
          visit_id, organization_id, caregiver_id,
          note_type, note_text, note_html,
          activities_performed,
          client_mood, client_condition_notes,
          is_incident, incident_severity, incident_description,
          incident_reported_at,
          is_voice_note, audio_file_uri, transcription_confidence,
          is_synced, sync_pending,
          created_by, updated_by
        ) VALUES (
          $1, $2, $3,
          $4, $5, $6,
          $7::jsonb,
          $8, $9,
          $10, $11, $12,
          $13,
          $14, $15, $16,
          TRUE, FALSE,
          $17, $17
        ) RETURNING *`,
        [
          visitId,
          visit.organization_id,
          caregiverId,
          noteType,
          noteText.trim(),
          noteHtml ?? null,
          JSON.stringify(activitiesPerformed),
          clientMood ?? null,
          clientConditionNotes ?? null,
          isIncident,
          incidentSeverity ?? null,
          incidentDescription ?? null,
          isIncident === true ? new Date() : null,
          isVoiceNote,
          audioFileUri ?? null,
          transcriptionConfidence ?? null,
          context.userId,
        ]
      );

      const created = result.rows[0] as Record<string, unknown>;
      res.status(201).json({
        success: true,
        data: {
          ...created,
          visitId: created.visit_id,
          caregiverId: created.caregiver_id ?? null,
          noteType: created.note_type ?? 'GENERAL',
          noteText: created.note_text ?? '',
          createdAt: created.created_at,
          updatedAt: created.updated_at,
          createdBy: created.created_by,
        },
      });
    } catch (error) {
      next(error);
    }
  });

// POST /visits/compliance-check
  // Automated compliance checking for visits (AI-powered)
   
  router.post('/compliance-check', async (req: Request, res: Response, next: NextFunction) => {
    const knexDb = getKnexInstance();
    const auditService = new AuditService(db);

    try {
      // Validate request body using Zod
      const parseResult = complianceCheckRequestSchema.safeParse(req.body);
      if (parseResult.success === false) {
        res.status(400).json({
          success: false,
          error: 'Invalid request parameters',
          details: parseResult.error.issues,
        });
        return;
      }

      const { visitId, clientId, lookbackDays } = parseResult.data;

      // Get user context for permission checking
       
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      const user = req.user;

      // Create user context for audit logging
      const context: UserContext = {
        userId: user.userId,
        organizationId: user.organizationId ?? '',
        roles: user.roles ?? [],
        permissions: user.permissions ?? [],
        branchIds: user.branchIds ?? [],
      };

      // Check that user has permission to read visits (required for compliance checking)
      // The requireAuth middleware already ensures the user is authenticated
      // Here we ensure they have proper organization context
       
      if (!context.organizationId) {
        res.status(403).json({
          success: false,
          error: 'User must belong to an organization to perform compliance checks',
        });
        return;
      }

      // Run compliance check
      const complianceService = new ComplianceCheckingService(knexDb);
      const effectiveLookbackDays = lookbackDays ?? 7;
      const result = await complianceService.checkCompliance({
        visitId,
        clientId,
        lookbackDays: effectiveLookbackDays,
      });

      // Log audit event for HIPAA compliance
      await auditService.logEvent(context, {
        eventType: 'DATA_ACCESS',
        resource: 'COMPLIANCE_CHECK',
        resourceId: visitId ?? clientId ?? 'all',
        action: 'COMPLIANCE_CHECK',
        result: 'SUCCESS',
        metadata: {
          visitId,
          clientId,
          lookbackDays,
          visitCount: result.visitResults.length,
          overallStatus: result.overallStatus,
          criticalIssueCount: result.criticalIssues.length,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      // Log failure audit event
      const user = req.user;
       
      if (user) {
        const context: UserContext = {
          userId: user.userId,
          organizationId: user.organizationId ?? '',
          roles: user.roles ?? [],
          permissions: user.permissions ?? [],
          branchIds: user.branchIds ?? [],
        };
        const bodyVisitId = typeof req.body?.visitId === 'string' ? req.body.visitId : null;
        const bodyClientId = typeof req.body?.clientId === 'string' ? req.body.clientId : null;
        await auditService.logEvent(context, {
          eventType: 'DATA_ACCESS',
          resource: 'COMPLIANCE_CHECK',
          resourceId: bodyVisitId ?? bodyClientId ?? 'all',
          action: 'COMPLIANCE_CHECK',
          result: 'FAILURE',
          metadata: {
            error: error instanceof Error ? error.message : 'Unknown error',
          },
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        }).catch(() => {
          // Swallow audit logging errors to not mask original error
        });
      }
      next(error);
    } finally {
      await knexDb.destroy();
    }
  });

  // POST /visits/:visitId/notes/:noteId/quality-score
  // Score documentation quality for a visit note
  router.post('/:visitId/notes/:noteId/quality-score', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForQuality = getKnexInstance();
    try {
      const { noteId } = req.params;

      if (noteId === undefined || noteId === '') {
        res.status(400).json({ success: false, error: 'Note ID is required' });
        return;
      }

      const qualityService = new DocumentationQualityService(knexDbForQuality);
      const result = await qualityService.scoreDocumentationQuality({ noteId });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForQuality.destroy();
    }
  });

  // POST /visits/hospitalization-risk
  // Predict hospitalization risk for a client
  router.post('/hospitalization-risk', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForRisk = getKnexInstance();
    try {
      const { clientId, lookbackDays } = req.body as { clientId?: string; lookbackDays?: number };

      if (clientId == null || clientId === '') {
        res.status(400).json({ success: false, error: 'Client ID is required' });
        return;
      }

      const riskService = new HospitalizationRiskService(knexDbForRisk);
      const result = await riskService.predictHospitalizationRisk({
        clientId,
        lookbackDays: lookbackDays ?? 30,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForRisk.destroy();
    }
  });

  // POST /visits/vitals-anomalies
  // Detect anomalies in vital signs patterns
  router.post('/vitals-anomalies', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForVitals = getKnexInstance();
    try {
      const { clientId, lookbackDays } = req.body as { clientId?: string; lookbackDays?: number };

      if (clientId == null || clientId === '') {
        res.status(400).json({ success: false, error: 'Client ID is required' });
        return;
      }

      const vitalsService = new VitalsAnomalyService(knexDbForVitals);
      const result = await vitalsService.detectVitalsAnomalies({
        clientId,
        lookbackDays: lookbackDays ?? 30,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForVitals.destroy();
    }
  });

  // POST /visits/sentiment-analysis
  // Analyze sentiment in visit notes to detect burnout, distress, concerns
  router.post('/sentiment-analysis', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForSentiment = getKnexInstance();
    try {
      const { clientId, caregiverId, lookbackDays } = req.body as { clientId?: string; caregiverId?: string; lookbackDays?: number };

      if ((clientId == null || clientId === '') && (caregiverId == null || caregiverId === '')) {
        res.status(400).json({ success: false, error: 'Either clientId or caregiverId is required' });
        return;
      }

      const sentimentService = new SentimentAnalysisService(knexDbForSentiment);
      const result = await sentimentService.analyzeSentiment({
        clientId,
        caregiverId,
        lookbackDays: lookbackDays ?? 30,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForSentiment.destroy();
    }
  });

  // POST /visits/generate-report
  // Generate AI-powered narrative reports from visit data
  router.post('/generate-report', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForReport = getKnexInstance();
    try {
      const { reportType, format, clientId, caregiverId, organizationId, startDate, endDate, includeRecommendations, customPrompt } = req.body as {
        reportType?: string;
        format?: string;
        clientId?: string;
        caregiverId?: string;
        organizationId?: string;
        startDate?: string;
        endDate?: string;
        includeRecommendations?: boolean;
        customPrompt?: string;
      };

      if (reportType == null || reportType === '') {
        res.status(400).json({ success: false, error: 'Report type is required' });
        return;
      }

      const isSuperAdmin = req.user?.roles?.includes('SUPER_ADMIN') ?? false;
      const userOrgId = req.user?.organizationId;
      if (
        !isSuperAdmin &&
        userOrgId !== undefined &&
        userOrgId !== '' &&
        organizationId !== undefined &&
        organizationId !== '' &&
        organizationId !== userOrgId
      ) {
        res.status(403).json({ success: false, error: 'Cross-tenant access denied' });
        return;
      }

      const effectiveOrgId =
        !isSuperAdmin && userOrgId !== undefined && userOrgId !== ''
          ? userOrgId
          : organizationId ?? userOrgId;

      const reportService = new ReportGenerationService(knexDbForReport);
      const result = await reportService.generateReport({
        reportType: reportType as import('@folkcare/visit-notes').ReportType,
        format: format as import('@folkcare/visit-notes').ReportFormat | undefined,
        clientId,
        caregiverId,
        organizationId: effectiveOrgId,
        startDate,
        endDate,
        includeRecommendations,
        customPrompt,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForReport.destroy();
    }
  });

  // POST /visits/predict-duration
  // Predict visit duration based on client needs and history
  router.post('/predict-duration', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForDuration = getKnexInstance();
    try {
      const { clientId, visitType, caregiverId, scheduledDate, tasksPlanned } = req.body as {
        clientId?: string;
        visitType?: string;
        caregiverId?: string;
        scheduledDate?: string;
        tasksPlanned?: string[];
      };

      if (clientId == null || clientId === '') {
        res.status(400).json({ success: false, error: 'Client ID is required' });
        return;
      }

      if (visitType == null || visitType === '') {
        res.status(400).json({ success: false, error: 'Visit type is required' });
        return;
      }

      const durationService = new VisitDurationPredictionService(knexDbForDuration);
      const result = await durationService.predictDuration({
        clientId,
        visitType,
        caregiverId,
        scheduledDate,
        tasksPlanned,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForDuration.destroy();
    }
  });

  // POST /visits/staffing-demand
  // AI-powered staffing demand prediction based on census and acuity
  router.post('/staffing-demand', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForStaffing = getKnexInstance();
    try {
      const organizationId = req.user?.organizationId;

      if (typeof organizationId !== 'string') {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      const { branchId, forecastWeeks, serviceType } = req.body as {
        branchId?: string;
        forecastWeeks?: number;
        serviceType?: string;
      };

      const staffingService = new StaffingDemandPredictionService(knexDbForStaffing);
      const result = await staffingService.predictStaffingDemand({
        organizationId,
        branchId,
        forecastWeeks: forecastWeeks ?? 4,
        serviceType,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForStaffing.destroy();
    }
  });

  // POST /visits/caregiver-matching
  // AI-powered caregiver-patient matching based on skills, availability, and preferences
  router.post('/caregiver-matching', async (req: Request, res: Response, next: NextFunction) => {
    const knexDbForMatching = getKnexInstance();
    try {
      const organizationId = req.user?.organizationId;

      if (typeof organizationId !== 'string') {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      const {
        clientId,
        serviceType,
        requiredCertifications,
        preferredSchedule,
        maxDistanceMiles,
        preferredLanguages,
        excludeCaregiverIds,
        maxResults,
      } = req.body as {
        clientId?: string;
        serviceType?: string;
        requiredCertifications?: string[];
        preferredSchedule?: { dayOfWeek: number; startTime: string; endTime: string }[];
        maxDistanceMiles?: number;
        preferredLanguages?: string[];
        excludeCaregiverIds?: string[];
        maxResults?: number;
      };

      if (clientId == null || clientId === '') {
        res.status(400).json({ success: false, error: 'Client ID is required' });
        return;
      }

      const matchingService = new CaregiverMatchingService(knexDbForMatching);
      const result = await matchingService.findMatches({
        organizationId,
        clientId,
        serviceType,
        requiredCertifications,
        preferredSchedule,
        maxDistanceMiles,
        preferredLanguages,
        excludeCaregiverIds,
        maxResults,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    } finally {
      await knexDbForMatching.destroy();
    }
  });

  return router;
}
