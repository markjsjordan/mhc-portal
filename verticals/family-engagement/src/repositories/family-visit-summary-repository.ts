/**
 * Family Visit Summary Repository
 *
 * Read-only data access that builds family-portal visit summaries from real
 * `visits` + `FAMILY_VISIBLE` `visit_notes` rows (wdvf3aenan).
 *
 * HIPAA minimum-necessary: uses a strict column allowlist (never `v.*`) and never
 * selects internal/completion/billing notes, caregiver contact info, or pay rate.
 */

import type { Database, UUID } from '@folkcare/core';
import { projectVisitNotesForRole } from '@folkcare/core';
import type {
  FamilyVisibleVisitNote,
  VisitSummary,
  VisitTaskSummary,
} from '../types/family-engagement';

type Row = Record<string, unknown>;

const VISIT_STATUS_MAP: Record<string, VisitSummary['status']> = {
  UNASSIGNED: 'UNASSIGNED',
  ASSIGNED: 'SCHEDULED',
  CONFIRMED: 'SCHEDULED',
  SCHEDULED: 'SCHEDULED',
  EN_ROUTE: 'IN_PROGRESS',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
  MISSED: 'NO_SHOW',
};

const TASK_STATUS_MAP: Record<string, VisitTaskSummary['status']> = {
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
};

const FAMILY_NOTE_TYPES = new Set(['GENERAL', 'CLINICAL', 'TASK']);

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return typeof value === 'string' ? value : '';
}

const EASTERN_TIME_ZONE = 'America/New_York';

const easternPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: EASTERN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function getEasternOffsetMs(utcMs: number): number {
  const parts = easternPartsFormatter.formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second')
  );
  return asUtc - utcMs;
}

/**
 * Parse a naive `YYYY-MM-DDTHH:MM:SS` wall-clock timestamp as Eastern Time
 * (`America/New_York`), correctly applying EST (-05:00) or EDT (-04:00).
 * Strings that already include a timezone offset are parsed as-is.
 */
export function parseEasternWallClock(value: string): Date {
  if (!value) {
    return new Date(NaN);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(value);
  if (!match) {
    return new Date(value);
  }
  const [, y, m, d, hh, mm, ss, frac] = match;
  const ms = frac ? Number(frac.slice(0, 3).padEnd(3, '0')) : 0;
  const naiveUtcMs = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
    ms
  );
  const firstOffset = getEasternOffsetMs(naiveUtcMs);
  const secondOffset = getEasternOffsetMs(naiveUtcMs - firstOffset);
  return new Date(naiveUtcMs - secondOffset);
}

function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' && value !== '') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  return undefined;
}

export interface VisitSummaryDateRange {
  startDate?: string;
  endDate?: string;
}

export class FamilyVisitSummaryRepository {
  constructor(private readonly database: Database) {}

  async getVisitSummariesForClient(
    clientId: UUID,
    organizationId: UUID,
    limit = 25,
    dateRange?: VisitSummaryDateRange
  ): Promise<VisitSummary[]> {
    const conditions: string[] = [
      'v.client_id = $1',
      'v.organization_id = $2',
      'v.deleted_at IS NULL',
    ];
    const params: unknown[] = [clientId, organizationId];

    const hasStart = Boolean(dateRange?.startDate);
    const hasEnd = Boolean(dateRange?.endDate);

    if (hasStart) {
      params.push(dateRange!.startDate);
      conditions.push(`v.scheduled_date >= $${params.length}::date`);
    }
    if (hasEnd) {
      params.push(dateRange!.endDate);
      conditions.push(`v.scheduled_date <= $${params.length}::date`);
    }
    if (!hasStart && !hasEnd) {
      conditions.push('v.scheduled_date >= CURRENT_DATE');
    }

    params.push(limit);
    const limitParamIndex = params.length;

    const visitResult = await this.database.query(
      `SELECT v.id, v.client_id, v.organization_id, v.branch_id, v.status,
              to_char(v.scheduled_date, 'YYYY-MM-DD') || 'T' || to_char(v.scheduled_start_time, 'HH24:MI:SS') AS scheduled_start,
              to_char(v.scheduled_date, 'YYYY-MM-DD') || 'T' || to_char(v.scheduled_end_time, 'HH24:MI:SS') AS scheduled_end,
              v.actual_start_time, v.actual_end_time,
              cg.first_name AS caregiver_first_name, cg.last_name AS caregiver_last_name
         FROM visits v
         LEFT JOIN caregivers cg ON v.assigned_caregiver_id = cg.id
        WHERE ${conditions.join('\n          AND ')}
        ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC
        LIMIT $${limitParamIndex}`,
      params
    );
    const visits = visitResult.rows as Row[];
    if (visits.length === 0) {
      return [];
    }
    const visitIds = visits.map((v) => str(v['id']));

    const [notesByVisit, tasksByVisit, fallbackByVisit] = await Promise.all([
      this.loadFamilyNotes(visitIds, organizationId),
      this.loadTasks(visitIds),
      this.loadPublishedSummaries(visitIds),
    ]);

    return visits.map((v) => {
      const visitId = str(v['id']) as UUID;
      const familyNotes = notesByVisit.get(visitId) ?? [];
      const fallback = fallbackByVisit.get(visitId);
      const visitNotes =
        familyNotes.length > 0 ? familyNotes.map((n) => n.noteText).join('\n\n') : fallback;
      const caregiverName = `${str(v['caregiver_first_name'])} ${str(v['caregiver_last_name'])}`.trim();
      const startedAt = toDate(v['actual_start_time']);
      const endedAt = toDate(v['actual_end_time']);
      const now = new Date();
      const summary: VisitSummary = {
        id: visitId,
        visitId,
        clientId: str(v['client_id']) as UUID,
        familyMemberIds: [],
        scheduledStartTime: parseEasternWallClock(str(v['scheduled_start'])),
        scheduledEndTime: parseEasternWallClock(str(v['scheduled_end'])),
        caregiverName,
        tasksCompleted: tasksByVisit.get(visitId) ?? [],
        status: VISIT_STATUS_MAP[str(v['status'])] ?? 'SCHEDULED',
        visibleToFamily: true,
        viewedByFamily: false,
        familyNotes,
        organizationId: str(v['organization_id']) as UUID,
        branchId: str(v['branch_id']) as UUID,
        createdBy: '' as UUID,
        updatedBy: '' as UUID,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      if (startedAt) {
        summary.actualStartTime = startedAt;
      }
      if (endedAt) {
        summary.actualEndTime = endedAt;
      }
      if (visitNotes !== undefined && visitNotes !== '') {
        summary.visitNotes = visitNotes;
      }
      return summary;
    });
  }

  private async loadFamilyNotes(
    visitIds: string[],
    organizationId: UUID
  ): Promise<Map<UUID, FamilyVisibleVisitNote[]>> {
    const result = await this.database.query(
      `SELECT vn.id, vn.visit_id, vn.note_type, vn.note_text,
              vn.activities_performed, vn.client_mood, vn.visibility, vn.created_at,
              u.first_name AS author_first_name, u.last_name AS author_last_name
         FROM visit_notes vn
         LEFT JOIN users u ON vn.created_by = u.id
        WHERE vn.visit_id = ANY($1::uuid[])
          AND vn.organization_id = $2
          AND vn.visibility = 'FAMILY_VISIBLE'
          AND vn.is_incident = false
          AND vn.deleted_at IS NULL
        ORDER BY vn.created_at DESC`,
      [visitIds, organizationId]
    );

    const rows = (result.rows as Row[]).map((r) => ({
      ...r,
      authorName: `${str(r['author_first_name'])} ${str(r['author_last_name'])}`.trim(),
    }));
    // Defense in depth: re-filter and strip via the shared role projection.
    const familyContext = {
      userId: '' as UUID,
      roles: ['FAMILY'],
      permissions: [],
      branchIds: [],
    };
    const projected = projectVisitNotesForRole(rows, familyContext);

    const byVisit = new Map<UUID, FamilyVisibleVisitNote[]>();
    for (const note of projected) {
      const visitId = str(note['visitId']) as UUID;
      const rawType = str(note['noteType']);
      const entry: FamilyVisibleVisitNote = {
        id: str(note['id']) as UUID,
        noteType: (FAMILY_NOTE_TYPES.has(rawType) ? rawType : 'GENERAL') as FamilyVisibleVisitNote['noteType'],
        noteText: str(note['noteText']),
        authorName: str(note['authorName']),
        createdAt: toIso(note['createdAt']),
      };
      if (Array.isArray(note['activitiesPerformed'])) {
        entry.activitiesPerformed = (note['activitiesPerformed'] as unknown[]).filter(
          (a): a is string => typeof a === 'string'
        );
      }
      if (typeof note['clientMood'] === 'string') {
        entry.clientMood = note['clientMood'];
      }
      const list = byVisit.get(visitId) ?? [];
      list.push(entry);
      byVisit.set(visitId, list);
    }
    return byVisit;
  }

  private async loadTasks(visitIds: string[]): Promise<Map<UUID, VisitTaskSummary[]>> {
    const result = await this.database.query(
      `SELECT id, visit_id, name, category, status, completed_at
         FROM task_instances
        WHERE visit_id = ANY($1::uuid[])`,
      [visitIds]
    );
    const byVisit = new Map<UUID, VisitTaskSummary[]>();
    for (const r of result.rows as Row[]) {
      const status = TASK_STATUS_MAP[str(r['status'])] ?? 'INCOMPLETE';
      const task: VisitTaskSummary = {
        taskId: str(r['id']) as UUID,
        taskName: str(r['name']),
        category: str(r['category']),
        status,
      };
      const completedAt = toDate(r['completed_at']);
      if (completedAt) {
        task.completedAt = completedAt;
      }
      const visitId = str(r['visit_id']) as UUID;
      const list = byVisit.get(visitId) ?? [];
      list.push(task);
      byVisit.set(visitId, list);
    }
    return byVisit;
  }

  private async loadPublishedSummaries(visitIds: string[]): Promise<Map<UUID, string>> {
    const result = await this.database.query(
      `SELECT visit_id, visit_notes
         FROM family_visit_summaries
        WHERE visit_id = ANY($1::uuid[])
          AND visible_to_family = true
          AND visit_notes IS NOT NULL`,
      [visitIds]
    );
    const byVisit = new Map<UUID, string>();
    for (const r of result.rows as Row[]) {
      const text = str(r['visit_notes']);
      if (text !== '') {
        byVisit.set(str(r['visit_id']) as UUID, text);
      }
    }
    return byVisit;
  }
}
