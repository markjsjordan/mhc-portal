/**
 * Visit Tasks Sync Service
 *
 * Persists and reconciles optional visit-level tasks in `task_instances`
 * for single visits and recurring visit series.
 */

import type { Database } from '@folkcare/core';

export interface VisitTaskInput {
  id?: string;
  name: string;
  carePlanId?: string | null;
  templateId?: string | null;
  category?: string;
  instructions?: string;
  sortOrder?: number;
}

export interface VisitTaskRecord {
  id: string;
  visitId: string;
  clientId: string;
  assignedCaregiverId: string | null;
  carePlanId: string | null;
  templateId: string | null;
  name: string;
  description: string;
  category: string;
  instructions: string;
  scheduledDate: string;
  status: string;
  sortOrder: number;
  completedAt: string | null;
  completedBy: string | null;
  skippedAt: string | null;
  skippedBy: string | null;
  skipReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncVisitTasksParams {
  visitId: string;
  clientId: string;
  assignedCaregiverId?: string | null;
  scheduledDate: string;
  userId: string;
  tasks: unknown;
  mode: 'create' | 'sync';
}

const VALID_TASK_CATEGORIES = new Set([
  'PERSONAL_HYGIENE',
  'BATHING',
  'DRESSING',
  'GROOMING',
  'TOILETING',
  'MOBILITY',
  'TRANSFERRING',
  'AMBULATION',
  'MEDICATION',
  'MEAL_PREPARATION',
  'FEEDING',
  'HOUSEKEEPING',
  'LAUNDRY',
  'SHOPPING',
  'TRANSPORTATION',
  'COMPANIONSHIP',
  'MONITORING',
  'DOCUMENTATION',
  'OTHER',
]);

function resolveCategory(category?: string): string {
  if (typeof category === 'string') {
    const normalized = category.trim().toUpperCase();
    if (VALID_TASK_CATEGORIES.has(normalized)) {
      return normalized;
    }
  }
  return 'OTHER';
}

function normalizeSortOrder(sortOrder: number | undefined, fallbackIndex: number): number {
  if (typeof sortOrder === 'number' && Number.isFinite(sortOrder)) {
    return Math.trunc(sortOrder);
  }
  return fallbackIndex;
}

function normalizeTaskName(name: unknown): string {
  return typeof name === 'string' ? name.trim().slice(0, 255) : '';
}

function toNullableIsoString(value: unknown): string | null {
  return value != null ? String(value) : null;
}

async function insertVisitTask(
  db: Database,
  params: {
    visitId: string;
    clientId: string;
    assignedCaregiverId: string | null;
    scheduledDate: string;
    userId: string;
    task: VisitTaskInput;
    trimmedName: string;
    sortOrder: number;
  }
): Promise<void> {
  const { visitId, clientId, assignedCaregiverId, scheduledDate, userId, task, trimmedName, sortOrder } = params;
  await db.query(
    `INSERT INTO task_instances (
      visit_id,
      client_id,
      assigned_caregiver_id,
      care_plan_id,
      template_id,
      name,
      description,
      category,
      instructions,
      scheduled_date,
      status,
      sort_order,
      created_by,
      updated_by,
      created_at,
      updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      'SCHEDULED', $11, $12, $12, NOW(), NOW()
    )`,
    [
      visitId,
      clientId,
      assignedCaregiverId,
      task.carePlanId ?? null,
      task.templateId ?? null,
      trimmedName,
      '',
      resolveCategory(task.category),
      typeof task.instructions === 'string' ? task.instructions : '',
      scheduledDate,
      sortOrder,
      userId,
    ]
  );
}

async function createVisitTasks(
  db: Database,
  params: Omit<SyncVisitTasksParams, 'tasks' | 'mode'> & { tasks: VisitTaskInput[] }
): Promise<void> {
  const { visitId, clientId, assignedCaregiverId = null, scheduledDate, userId, tasks } = params;
  let orderIndex = 0;

  for (const task of tasks) {
    const trimmedName = normalizeTaskName(task.name);
    if (trimmedName === '') {
      continue;
    }
    const sortOrder = normalizeSortOrder(task.sortOrder, orderIndex);
    orderIndex += 1;
    await insertVisitTask(db, {
      visitId,
      clientId,
      assignedCaregiverId,
      scheduledDate,
      userId,
      task,
      trimmedName,
      sortOrder,
    });
  }
}

async function upsertSingleTask(
  db: Database,
  params: {
    visitId: string;
    clientId: string;
    assignedCaregiverId: string | null;
    scheduledDate: string;
    userId: string;
    task: VisitTaskInput;
    index: number;
    existingById: Map<string, { id: string; status: string }>;
    incomingIds: Set<string>;
  }
): Promise<void> {
  const { visitId, clientId, assignedCaregiverId, scheduledDate, userId, task, index, existingById, incomingIds } = params;
  const trimmedName = normalizeTaskName(task.name);
  const sortOrder = normalizeSortOrder(task.sortOrder, index);
  const taskId = typeof task.id === 'string' && task.id !== '' ? task.id : undefined;

  if (taskId !== undefined && existingById.has(taskId)) {
    incomingIds.add(taskId);
    const existing = existingById.get(taskId);
    if (existing?.status === 'SCHEDULED' && trimmedName !== '') {
      await db.query(
        `UPDATE task_instances
         SET name = $1,
             sort_order = $2,
             updated_by = $3,
             updated_at = NOW()
         WHERE id = $4 AND visit_id = $5 AND status = 'SCHEDULED'`,
        [trimmedName, sortOrder, userId, taskId, visitId]
      );
    }
    return;
  }

  if (taskId === undefined && trimmedName !== '') {
    await insertVisitTask(db, {
      visitId,
      clientId,
      assignedCaregiverId,
      scheduledDate,
      userId,
      task,
      trimmedName,
      sortOrder,
    });
  }
}

async function reconcileVisitTasks(
  db: Database,
  params: Omit<SyncVisitTasksParams, 'tasks' | 'mode'> & { tasks: VisitTaskInput[] }
): Promise<void> {
  const { visitId, clientId, assignedCaregiverId = null, scheduledDate, userId, tasks } = params;

  const existingResult = await db.query(
    `SELECT id, status, name, sort_order
     FROM task_instances
     WHERE visit_id = $1
     ORDER BY sort_order ASC, created_at ASC`,
    [visitId]
  );

  const existingRows = existingResult.rows as Array<{
    id: string;
    status: string;
    name: string;
    sort_order: number;
  }>;

  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const incomingIds = new Set<string>();

  for (const [index, task] of tasks.entries()) {
    await upsertSingleTask(db, {
      visitId,
      clientId,
      assignedCaregiverId,
      scheduledDate,
      userId,
      task,
      index,
      existingById,
      incomingIds,
    });
  }

  for (const existing of existingRows) {
    if (!incomingIds.has(existing.id) && existing.status === 'SCHEDULED') {
      await db.query(
        `DELETE FROM task_instances
         WHERE id = $1 AND visit_id = $2 AND status = 'SCHEDULED'`,
        [existing.id, visitId]
      );
    }
  }
}

function toDateOnlyString(value: string | Date): string {
  return value instanceof Date ? value.toISOString().split('T')[0]! : String(value).split('T')[0]!;
}

/**
 * Copy tasks onto every generated visit of a newly created recurring pattern.
 */
export async function syncPatternCreatedTasks(
  db: Database,
  params: {
    visits?: Array<{ id: string; scheduledDate: string | Date; assignedCaregiverId?: string | null }>;
    clientId: string;
    defaultCaregiverId?: string | null;
    userId: string;
    tasks?: unknown;
  }
): Promise<void> {
  if (!Array.isArray(params.tasks) || params.tasks.length === 0 || !Array.isArray(params.visits)) {
    return;
  }

  for (const visit of params.visits) {
    await syncVisitTasks(db, {
      visitId: visit.id,
      clientId: params.clientId,
      assignedCaregiverId: visit.assignedCaregiverId ?? params.defaultCaregiverId ?? null,
      scheduledDate: toDateOnlyString(visit.scheduledDate),
      userId: params.userId,
      tasks: params.tasks,
      mode: 'create',
    });
  }
}

/**
 * Reconcile tasks on targeted visit(s) when a recurring pattern is updated.
 */
export async function syncPatternUpdatedTasks(
  db: Database,
  params: {
    patternId: string;
    organizationId: string;
    updateMode: string;
    targetVisitId?: string;
    fromDate?: string;
    singleVisit?: { clientId?: string; assignedCaregiverId?: string | null; scheduledDate?: string | Date };
    fallbackClientId: string;
    fallbackCaregiverId?: string | null;
    fallbackStartDate: string | Date;
    userId: string;
    tasks?: unknown;
  }
): Promise<void> {
  if (params.tasks === undefined || !Array.isArray(params.tasks)) {
    return;
  }

  if (params.updateMode === 'THIS_VISIT' && params.targetVisitId !== undefined && params.targetVisitId !== '') {
    await syncVisitTasks(db, {
      visitId: params.targetVisitId,
      clientId: params.singleVisit?.clientId ?? params.fallbackClientId,
      assignedCaregiverId: params.singleVisit?.assignedCaregiverId ?? params.fallbackCaregiverId ?? null,
      scheduledDate: toDateOnlyString(params.singleVisit?.scheduledDate ?? params.fromDate ?? params.fallbackStartDate),
      userId: params.userId,
      tasks: params.tasks,
      mode: 'sync',
    });
    return;
  }

  const effectiveFromDate = params.fromDate ?? new Date().toISOString().split('T')[0]!;
  const futureVisitsResult = await db.query(
    `SELECT id, client_id, assigned_caregiver_id, scheduled_date
     FROM visits
     WHERE pattern_id = $1
       AND organization_id = $2
       AND deleted_at IS NULL
       AND scheduled_date >= $3
       AND status NOT IN ('COMPLETED', 'CANCELLED', 'IN_PROGRESS')
     ORDER BY scheduled_date ASC`,
    [params.patternId, params.organizationId, effectiveFromDate]
  );

  const futureRows = futureVisitsResult.rows as Array<{
    id: string;
    client_id: string;
    assigned_caregiver_id: string | null;
    scheduled_date: string | Date;
  }>;

  for (const futureVisit of futureRows) {
    await syncVisitTasks(db, {
      visitId: futureVisit.id,
      clientId: futureVisit.client_id,
      assignedCaregiverId: futureVisit.assigned_caregiver_id,
      scheduledDate: toDateOnlyString(futureVisit.scheduled_date),
      userId: params.userId,
      tasks: params.tasks,
      mode: 'sync',
    });
  }
}

/**
 * Create or reconcile `task_instances` rows for a visit.
 *
 * - `mode: 'create'`: inserts non-blank tasks as `SCHEDULED`.
 * - `mode: 'sync'`: updates matching `SCHEDULED` tasks, inserts new tasks without `id`,
 *   and deletes omitted `SCHEDULED` tasks. Never modifies or deletes `COMPLETED` or `SKIPPED` tasks.
 */
export async function syncVisitTasks(db: Database, params: SyncVisitTasksParams): Promise<void> {
  if (!Array.isArray(params.tasks)) {
    return;
  }

  const typedTasks = params.tasks as VisitTaskInput[];
  if (params.mode === 'create') {
    if (typedTasks.length === 0) {
      return;
    }
    await createVisitTasks(db, { ...params, tasks: typedTasks });
    return;
  }

  await reconcileVisitTasks(db, { ...params, tasks: typedTasks });
}

/**
 * Fetch tasks for a visit ordered by `sort_order ASC, created_at ASC`.
 */
export async function fetchVisitTasks(db: Database, visitId: string): Promise<VisitTaskRecord[]> {
  const result = await db.query(
    `SELECT id,
            visit_id,
            client_id,
            assigned_caregiver_id,
            care_plan_id,
            template_id,
            name,
            description,
            category,
            instructions,
            scheduled_date,
            status,
            sort_order,
            completed_at,
            completed_by,
            skipped_at,
            skipped_by,
            skip_reason,
            created_at,
            updated_at
     FROM task_instances
     WHERE visit_id = $1
     ORDER BY sort_order ASC, created_at ASC`,
    [visitId]
  );

  const rows = result.rows as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    visitId: String(row.visit_id),
    clientId: String(row.client_id),
    assignedCaregiverId: (row.assigned_caregiver_id as string | null) ?? null,
    carePlanId: (row.care_plan_id as string | null) ?? null,
    templateId: (row.template_id as string | null) ?? null,
    name: String(row.name),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'OTHER'),
    instructions: String(row.instructions ?? ''),
    scheduledDate:
      row.scheduled_date instanceof Date
        ? row.scheduled_date.toISOString().split('T')[0]!
        : String(row.scheduled_date ?? '').split('T')[0]!,
    status: String(row.status ?? 'SCHEDULED'),
    sortOrder: Number(row.sort_order ?? 0),
    completedAt: toNullableIsoString(row.completed_at),
    completedBy: (row.completed_by as string | null) ?? null,
    skippedAt: toNullableIsoString(row.skipped_at),
    skippedBy: (row.skipped_by as string | null) ?? null,
    skipReason: (row.skip_reason as string | null) ?? null,
    createdAt: row.created_at != null ? String(row.created_at) : '',
    updatedAt: row.updated_at != null ? String(row.updated_at) : '',
  }));
}
