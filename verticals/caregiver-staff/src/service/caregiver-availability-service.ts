/**
 * Caregiver Availability Service
 *
 * Handles per-week availability overrides, template availability fallback,
 * cutoff validation, and conflict detection with booked visits.
 *
 * COMPLIANCE BOUNDARY:
 * This service manages caregiver availability preferences and per-week overrides ONLY.
 * It must NEVER write to evv_* tables, visits.actual_* columns, or timesheet tables.
 * Electronic Visit Verification and actual visit documentation are strictly protected
 * under the 21st Century Cures Act and state aggregator requirements.
 */

import {
  Database,
  UserContext,
  ValidationError,
  NotFoundError,
  ConflictError,
} from '@folkcare/core';
import { CaregiverRepository } from '../repository/caregiver-repository.js';
import {
  WeeklyAvailability,
  DayAvailability,
  TimeSlot,
} from '../types/caregiver.js';

export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export interface BlackoutDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason?: string;
}

export interface BookedVisitConflict {
  visitId: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM in caregiver timezone
  end: string; // HH:MM in caregiver timezone
}

export interface ResolvedAvailability {
  schedule: WeeklyAvailability;
  templateSchedule?: WeeklyAvailability;
  maxHoursPerWeek?: number | null;
  blackoutDates?: BlackoutDateRange[];
  editable: boolean;
  cutoffAt: string; // ISO string
  conflicts: BookedVisitConflict[];
  version: number;
  templateVersion?: number;
  source: 'OVERRIDE' | 'TEMPLATE';
}

export interface GetAvailabilityOptions {
  bypassCutoff?: boolean;
}

export interface SaveAvailabilityInput {
  weekStart: string; // YYYY-MM-DD
  schedule: WeeklyAvailability;
  expectedVersion: number;
}

export interface CoordinatorSaveAvailabilityInput {
  weekStart?: string; // YYYY-MM-DD
  schedule?: WeeklyAvailability;
  templateSchedule?: WeeklyAvailability;
  maxHoursPerWeek?: number | null;
  blackoutDates?: BlackoutDateRange[];
  expectedVersion?: number;
}

export interface CoordinatorSaveAvailabilityResult {
  schedule: WeeklyAvailability;
  templateSchedule: WeeklyAvailability;
  maxHoursPerWeek: number | null;
  blackoutDates: BlackoutDateRange[];
  version: number;
  templateVersion: number;
  source: 'OVERRIDE' | 'TEMPLATE';
  before?: unknown;
}

export class AvailabilityCutoffError extends ConflictError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, { code: 'AVAILABILITY_EDIT_CUTOFF_PASSED', ...context });
    this.code = 'AVAILABILITY_EDIT_CUTOFF_PASSED';
  }
}

export class AvailabilityConflictError extends ConflictError {
  public conflicts: BookedVisitConflict[];

  constructor(conflicts: BookedVisitConflict[]) {
    super('Availability conflicts with booked visits', {
      code: 'AVAILABILITY_CONFLICT_BOOKED_VISITS',
      conflicts,
    });
    this.code = 'AVAILABILITY_CONFLICT_BOOKED_VISITS';
    this.conflicts = conflicts;
  }
}

export class VersionMismatchError extends ConflictError {
  constructor(message = 'Concurrent modification detected. Stale write rejected.') {
    super(message, { code: 'VERSION_MISMATCH' });
    this.code = 'VERSION_MISMATCH';
  }
}

const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

type WeekdayKey = (typeof WEEKDAYS)[number];

const EMPTY_WEEKLY_SCHEDULE: WeeklyAvailability = {
  monday: { available: false },
  tuesday: { available: false },
  wednesday: { available: false },
  thursday: { available: false },
  friday: { available: false },
  saturday: { available: false },
  sunday: { available: false },
};

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function toDateOnlyString(value: Date | string): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

function normalizeBlackoutDates(
  raw: Array<{ startDate: Date | string; endDate: Date | string; reason?: string }> | undefined
): BlackoutDateRange[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item) => Boolean(item?.startDate && item?.endDate))
    .map((item) => {
      const range: BlackoutDateRange = {
        startDate: toDateOnlyString(item.startDate),
        endDate: toDateOnlyString(item.endDate),
      };
      if (item.reason !== undefined) {
        range.reason = item.reason;
      }
      return range;
    });
}

function isDateInBlackoutRanges(dateStr: string, blackoutDates: BlackoutDateRange[] | undefined): boolean {
  if (!blackoutDates || blackoutDates.length === 0) {
    return false;
  }
  return blackoutDates.some((range) => dateStr >= range.startDate && dateStr <= range.endDate);
}

function applyBlackoutDatesToWeekSchedule(
  schedule: WeeklyAvailability,
  weekStart: string,
  blackoutDates: BlackoutDateRange[]
): WeeklyAvailability {
  if (blackoutDates.length === 0) {
    return schedule;
  }
  const [year, month, day] = weekStart.split('-').map((v) => parseInt(v, 10)) as [number, number, number];
  const baseUtc = Date.UTC(year, month - 1, day);
  const resolved: WeeklyAvailability = { ...schedule };

  for (let i = 0; i < WEEKDAYS.length; i++) {
    const dayKey = WEEKDAYS[i]!;
    const dateStr = new Date(baseUtc + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (isDateInBlackoutRanges(dateStr, blackoutDates)) {
      resolved[dayKey] = { available: false };
    }
  }
  return resolved;
}

export class CaregiverAvailabilityService {
  private repository: CaregiverRepository;

  constructor(
    private database: Database,
    private clock: Clock = new SystemClock()
  ) {
    this.repository = new CaregiverRepository(database);
  }

  /**
   * Calculate local week start instant (00:00:00 on weekStart in target timezone)
   */
  public getWeekStartInstant(weekStartStr: string, timeZone: string): Date {
    const [year, month, day] = weekStartStr.split('-').map((v) => parseInt(v, 10)) as [number, number, number];
    let guess = Date.UTC(year, month - 1, day, 0, 0, 0);

    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });

    const getParts = (timestamp: number): {
      year: number;
      month: number;
      day: number;
      hour: number;
      minute: number;
      second: number;
    } => {
      const parts = formatter.formatToParts(new Date(timestamp));
      const obj: Record<string, string> = {};
      for (const p of parts) {
        if (p.type !== 'literal') obj[p.type] = p.value;
      }
      return {
        year: parseInt(obj['year'] ?? '0', 10),
        month: parseInt(obj['month'] ?? '0', 10),
        day: parseInt(obj['day'] ?? '0', 10),
        hour: parseInt(obj['hour'] ?? '0', 10),
        minute: parseInt(obj['minute'] ?? '0', 10),
        second: parseInt(obj['second'] ?? '0', 10),
      };
    };

    for (let i = 0; i < 5; i++) {
      const parts = getParts(guess);
      const localAsUtc = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second
      );
      const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
      const diff = targetUtc - localAsUtc;
      if (diff === 0) break;
      guess += diff;
    }

    return new Date(guess);
  }

  /**
   * Convert timestamp to weekday, date (YYYY-MM-DD), and time (HH:MM) in timeZone
   */
  public getLocalDayAndTime(instant: Date, timeZone: string): {
    weekday: WeekdayKey;
    date: string;
    time: string;
  } {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(instant);
    const obj: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') obj[p.type] = p.value;
    }
    const weekday = (obj['weekday'] ?? '').toLowerCase() as WeekdayKey;
    const date = `${obj['year']}-${obj['month']}-${obj['day']}`;
    const time = `${obj['hour']}:${obj['minute']}`;
    return { weekday, date, time };
  }

  /**
   * Validate weekly schedule format
   */
  public validateSchedule(schedule: WeeklyAvailability): void {
    if (!schedule || typeof schedule !== 'object') {
      throw new ValidationError('Schedule must be an object');
    }

    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

    for (const day of WEEKDAYS) {
      const daySched = schedule[day] as DayAvailability | undefined;
      if (!daySched) {
        continue;
      }

      if (typeof daySched.available !== 'boolean') {
        throw new ValidationError(`Day ${day} must specify boolean available`);
      }

      if (!daySched.available) {
        if (daySched.timeSlots && daySched.timeSlots.length > 0) {
          throw new ValidationError(
            `Day ${day} is marked unavailable but has time slots defined`
          );
        }
        continue;
      }

      if (daySched.timeSlots && daySched.timeSlots.length > 0) {
        // Validate slots
        const sortedSlots: TimeSlot[] = [...daySched.timeSlots].sort((a, b) =>
          a.startTime.localeCompare(b.startTime)
        );

        for (let i = 0; i < sortedSlots.length; i++) {
          const slot = sortedSlots[i]!;
          if (!timeRegex.test(slot.startTime) || !timeRegex.test(slot.endTime)) {
            throw new ValidationError(
              `Time slot in ${day} must be in HH:MM format (got ${slot.startTime}-${slot.endTime})`
            );
          }
          if (slot.startTime >= slot.endTime) {
            throw new ValidationError(
              `Time slot start (${slot.startTime}) must be before end (${slot.endTime}) in ${day}`
            );
          }

          // Check overlap with next slot
          if (i < sortedSlots.length - 1) {
            const nextSlot = sortedSlots[i + 1]!;
            if (slot.endTime > nextSlot.startTime) {
              throw new ValidationError(
                `Overlapping time slots detected in ${day}: ${slot.startTime}-${slot.endTime} and ${nextSlot.startTime}-${nextSlot.endTime}`
              );
            }
          }
        }
      }
    }
  }

  /**
   * Validate that weekStart is a Monday (organization week start convention: default Monday)
   */
  public validateWeekStart(weekStart: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
      throw new ValidationError('weekStart must be in YYYY-MM-DD format');
    }
    const [year, month, day] = weekStart.split('-').map((v) => parseInt(v, 10)) as [number, number, number];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (isNaN(date.getTime())) {
      throw new ValidationError('Invalid weekStart date');
    }
    // Sunday is 0, Monday is 1, Saturday is 6
    if (date.getUTCDay() !== 1) {
      throw new ValidationError(
        `weekStart (${weekStart}) must be a Monday in the organization week-start convention`
      );
    }
  }

  /**
   * Resolve caregiver effective timezone (falls back to organization timezone)
   */
  private async getEffectiveTimezone(
    caregiverTimezone: string | null | undefined,
    organizationId: string
  ): Promise<string> {
    if (caregiverTimezone && caregiverTimezone !== '') {
      return caregiverTimezone;
    }
    const orgRes = await this.database.query(
      'SELECT timezone FROM organizations WHERE id = $1 AND deleted_at IS NULL',
      [organizationId]
    );
    if (orgRes.rows.length > 0 && orgRes.rows[0]?.['timezone']) {
      return String(orgRes.rows[0]['timezone']);
    }
    return 'UTC';
  }

  /**
   * Check if a visit is fully covered by a daily schedule
   */
  private isVisitCovered(
    visitStart: string,
    visitEnd: string,
    daySchedule: DayAvailability | undefined
  ): boolean {
    if (!daySchedule || !daySchedule.available || !daySchedule.timeSlots) {
      return false;
    }
    return daySchedule.timeSlots.some(
      (slot) => slot.startTime <= visitStart && slot.endTime >= visitEnd
    );
  }

  /**
   * Validate blackout date ranges (PTO / unavailable date spans)
   */
  public validateBlackoutDates(blackoutDates: BlackoutDateRange[]): void {
    if (!Array.isArray(blackoutDates)) {
      throw new ValidationError('blackoutDates must be an array');
    }
    for (const range of blackoutDates) {
      if (!range || typeof range !== 'object') {
        throw new ValidationError('Each blackout date entry must be an object');
      }
      if (!DATE_REGEX.test(range.startDate) || !DATE_REGEX.test(range.endDate)) {
        throw new ValidationError(
          `Blackout date range must use YYYY-MM-DD format (got ${range.startDate} to ${range.endDate})`
        );
      }
      const start = new Date(`${range.startDate}T00:00:00Z`);
      const end = new Date(`${range.endDate}T00:00:00Z`);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        throw new ValidationError(`Invalid blackout date range: ${range.startDate} to ${range.endDate}`);
      }
      if (range.startDate > range.endDate) {
        throw new ValidationError(
          `Blackout startDate (${range.startDate}) must be on or before endDate (${range.endDate})`
        );
      }
    }
  }

  /**
   * Get resolved availability for a caregiver
   */
  public async getAvailability(
    caregiverId: string,
    weekStart: string,
    context: UserContext,
    options?: GetAvailabilityOptions
  ): Promise<ResolvedAvailability> {
    this.validateWeekStart(weekStart);

    const caregiver = await this.repository.findById(caregiverId);
    if (!caregiver) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }
    if (context.organizationId && caregiver.organizationId !== context.organizationId) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }

    const timeZone = await this.getEffectiveTimezone(
      caregiver.timezone,
      caregiver.organizationId
    );

    const weekStartInstant = this.getWeekStartInstant(weekStart, timeZone);
    const cutoffAtInstant = new Date(weekStartInstant.getTime() - 24 * 60 * 60 * 1000);
    const now = this.clock.now();
    const editable = options?.bypassCutoff ? true : now.getTime() < cutoffAtInstant.getTime();

    // Check for override
    const overrideRes = await this.database.query(
      `SELECT id, schedule, version FROM caregiver_availability_overrides
       WHERE caregiver_id = $1 AND week_start = $2 AND organization_id = $3 AND deleted_at IS NULL`,
      [caregiverId, weekStart, caregiver.organizationId]
    );

    const templateSchedule: WeeklyAvailability =
      caregiver.availability?.schedule ?? EMPTY_WEEKLY_SCHEDULE;
    const blackoutDates = normalizeBlackoutDates(caregiver.availability?.blackoutDates);

    let rawSchedule: WeeklyAvailability;
    let version = caregiver.version;
    let source: 'OVERRIDE' | 'TEMPLATE' = 'TEMPLATE';

    if (overrideRes.rows.length > 0) {
      const row = overrideRes.rows[0]!;
      rawSchedule = typeof row['schedule'] === 'string' ? JSON.parse(row['schedule']) : row['schedule'];
      version = Number(row['version'] ?? 1);
      source = 'OVERRIDE';
    } else {
      rawSchedule = templateSchedule;
    }

    const schedule = applyBlackoutDatesToWeekSchedule(rawSchedule, weekStart, blackoutDates);

    return {
      schedule,
      templateSchedule,
      maxHoursPerWeek: caregiver.maxHoursPerWeek ?? null,
      blackoutDates,
      editable,
      cutoffAt: cutoffAtInstant.toISOString(),
      conflicts: [],
      version,
      templateVersion: caregiver.version,
      source,
    };
  }

  /**
   * Get coordinator/admin view of caregiver availability (supports optional weekStart; bypasses cutoff)
   */
  public async getCoordinatorAvailability(
    caregiverId: string,
    weekStart: string | undefined,
    context: UserContext
  ): Promise<ResolvedAvailability> {
    if (weekStart) {
      return this.getAvailability(caregiverId, weekStart, context, { bypassCutoff: true });
    }

    const caregiver = await this.repository.findById(caregiverId);
    if (!caregiver) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }
    if (context.organizationId && caregiver.organizationId !== context.organizationId) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }

    const templateSchedule: WeeklyAvailability =
      caregiver.availability?.schedule ?? EMPTY_WEEKLY_SCHEDULE;
    const blackoutDates = normalizeBlackoutDates(caregiver.availability?.blackoutDates);

    return {
      schedule: templateSchedule,
      templateSchedule,
      maxHoursPerWeek: caregiver.maxHoursPerWeek ?? null,
      blackoutDates,
      editable: true,
      cutoffAt: this.clock.now().toISOString(),
      conflicts: [],
      version: caregiver.version,
      templateVersion: caregiver.version,
      source: 'TEMPLATE',
    };
  }

  /**
   * Query booked visits that conflict with proposed schedule or blackout dates
   */
  public async findVisitConflicts(
    caregiverId: string,
    organizationId: string,
    proposedSchedule: WeeklyAvailability,
    timeZone: string,
    weekStartStr?: string,
    blackoutDates?: BlackoutDateRange[],
    options?: { blackoutOnly?: boolean }
  ): Promise<BookedVisitConflict[]> {
    let query = `
      SELECT id, scheduled_date, scheduled_start_time, scheduled_end_time, timezone
      FROM visits
      WHERE assigned_caregiver_id = $1
        AND organization_id = $2
        AND status NOT IN ('CANCELLED', 'NO_SHOW_CAREGIVER', 'REJECTED', 'COMPLETED')
        AND deleted_at IS NULL
    `;
    const params: unknown[] = [caregiverId, organizationId];

    if (weekStartStr) {
      // Single week scope: from Monday to Sunday inclusive
      const [year, month, day] = weekStartStr.split('-').map((v) => parseInt(v, 10)) as [number, number, number];
      const startDate = new Date(Date.UTC(year, month - 1, day));
      const endDate = new Date(startDate.getTime() + 6 * 24 * 60 * 60 * 1000);
      const endStr = endDate.toISOString().slice(0, 10);

      query += ` AND scheduled_date >= $3 AND scheduled_date <= $4`;
      params.push(weekStartStr, endStr);
    } else {
      // Future visits
      const todayStr = this.clock.now().toISOString().slice(0, 10);
      query += ` AND scheduled_date >= $3`;
      params.push(todayStr);
    }

    const visitsRes = await this.database.query(query, params);
    const conflicts: BookedVisitConflict[] = [];

    for (const row of visitsRes.rows) {
      const visitId = String(row['id']);
      const rawScheduledDate = row['scheduled_date'];
      const scheduledDate =
        rawScheduledDate instanceof Date
          ? rawScheduledDate.toISOString().slice(0, 10)
          : String(rawScheduledDate).slice(0, 10);
      const startTimeStr = String(row['scheduled_start_time']).slice(0, 5);
      const endTimeStr = String(row['scheduled_end_time']).slice(0, 5);
      const visitTz = (row['timezone'] as string) || timeZone;

      // Construct start and end instants in visit's timezone
      const startInstant = this.getWeekStartInstant(scheduledDate, visitTz);
      const [sH, sM] = startTimeStr.split(':').map((v) => parseInt(v, 10)) as [number, number];
      const [eH, eM] = endTimeStr.split(':').map((v) => parseInt(v, 10)) as [number, number];

      const visitStartUtc = new Date(startInstant.getTime() + (sH * 60 + sM) * 60 * 1000);
      const visitEndUtc = new Date(startInstant.getTime() + (eH * 60 + eM) * 60 * 1000);

      // Convert to caregiver's timezone
      const localStart = this.getLocalDayAndTime(visitStartUtc, timeZone);
      const localEnd = this.getLocalDayAndTime(visitEndUtc, timeZone);

      const daySched = proposedSchedule[localStart.weekday];
      const inBlackout = isDateInBlackoutRanges(localStart.date, blackoutDates);
      const covered = options?.blackoutOnly
        ? !inBlackout
        : !inBlackout && this.isVisitCovered(localStart.time, localEnd.time, daySched);

      if (!covered) {
        conflicts.push({
          visitId,
          date: localStart.date,
          start: localStart.time,
          end: localEnd.time,
        });
      }
    }

    return conflicts;
  }

  /**
   * Save availability override for a single week
   */
  public async saveAvailabilityOverride(
    caregiverId: string,
    input: SaveAvailabilityInput,
    context: UserContext,
    options?: GetAvailabilityOptions
  ): Promise<{ version: number; schedule: WeeklyAvailability; before?: unknown }> {
    this.validateWeekStart(input.weekStart);
    this.validateSchedule(input.schedule);

    // Verify caregiver belongs to organization
    const caregiver = await this.repository.findById(caregiverId);
    if (!caregiver) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }
    if (context.organizationId && caregiver.organizationId !== context.organizationId) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }

    const timeZone = await this.getEffectiveTimezone(
      caregiver.timezone,
      caregiver.organizationId
    );

    // Cutoff check: 00:00 on weekStart in caregiver timezone - 24 hours (bypassed for coordinators/admins)
    if (!options?.bypassCutoff) {
      const weekStartInstant = this.getWeekStartInstant(input.weekStart, timeZone);
      const cutoffAtInstant = new Date(weekStartInstant.getTime() - 24 * 60 * 60 * 1000);
      const now = this.clock.now();

      if (now.getTime() >= cutoffAtInstant.getTime()) {
        throw new AvailabilityCutoffError(
          `Availability edit cutoff passed for week ${input.weekStart} (cutoff was ${cutoffAtInstant.toISOString()})`
        );
      }
    }

    const blackoutDates = normalizeBlackoutDates(caregiver.availability?.blackoutDates);

    // Check conflicts with booked visits in this week
    const conflicts = await this.findVisitConflicts(
      caregiverId,
      caregiver.organizationId,
      input.schedule,
      timeZone,
      input.weekStart,
      blackoutDates
    );

    if (conflicts.length > 0) {
      throw new AvailabilityConflictError(conflicts);
    }

    // Single transaction with SELECT ... FOR UPDATE on caregiver row
    return await this.database.transaction(async (client) => {
      const lockRes = await client.query(
        'SELECT id, version FROM caregivers WHERE id = $1 AND organization_id = $2 FOR UPDATE',
        [caregiverId, caregiver.organizationId]
      );
      if (lockRes.rows.length === 0) {
        throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
      }

      // Check existing override for this week
      const existingOverride = await client.query(
        `SELECT id, schedule, version FROM caregiver_availability_overrides
         WHERE caregiver_id = $1 AND week_start = $2 AND organization_id = $3 AND deleted_at IS NULL FOR UPDATE`,
        [caregiverId, input.weekStart, caregiver.organizationId]
      );

      let currentVersion: number;
      let beforeSchedule: unknown = null;

      if (existingOverride.rows.length > 0) {
        const row = existingOverride.rows[0]!;
        currentVersion = Number(row['version'] ?? 1);
        beforeSchedule = typeof row['schedule'] === 'string' ? JSON.parse(row['schedule']) : row['schedule'];
      } else {
        currentVersion = Number(lockRes.rows[0]!['version'] ?? 1);
        beforeSchedule = caregiver.availability?.schedule ?? null;
      }

      // Optimistic lock check
      if (input.expectedVersion !== currentVersion) {
        throw new VersionMismatchError(
          `Version mismatch: expected version ${input.expectedVersion}, but found version ${currentVersion}`
        );
      }

      const nextVersion = currentVersion + 1;

      if (existingOverride.rows.length > 0) {
        const overrideId = existingOverride.rows[0]!['id'];
        await client.query(
          `UPDATE caregiver_availability_overrides
           SET schedule = $1, version = $2, updated_by = $3, updated_at = NOW()
           WHERE id = $4`,
          [JSON.stringify(input.schedule), nextVersion, context.userId, overrideId]
        );
      } else {
        await client.query(
          `INSERT INTO caregiver_availability_overrides (
             id, organization_id, caregiver_id, week_start, schedule, version, created_by, updated_by, created_at, updated_at
           ) VALUES (
             gen_random_uuid(), $1, $2, $3, $4, $5, $6, $6, NOW(), NOW()
           )`,
          [
            caregiver.organizationId,
            caregiverId,
            input.weekStart,
            JSON.stringify(input.schedule),
            nextVersion,
            context.userId,
          ]
        );
      }

      return {
        version: nextVersion,
        schedule: input.schedule,
        before: beforeSchedule,
      };
    });
  }

  /**
   * Save caregiver availability from a coordinator/admin endpoint.
   * Supports updating recurring template (`templateSchedule`), per-week override (`weekStart` + `schedule`),
   * `maxHoursPerWeek`, and `blackoutDates` (PTO). Bypasses the 24h pre-week caregiver self-service cutoff.
   */
  public async saveCoordinatorAvailability(
    caregiverId: string,
    input: CoordinatorSaveAvailabilityInput,
    context: UserContext
  ): Promise<CoordinatorSaveAvailabilityResult> {
    const hasOverride = input.schedule !== undefined;
    const hasTemplate = input.templateSchedule !== undefined;
    const hasMaxHours = input.maxHoursPerWeek !== undefined;
    const hasBlackout = input.blackoutDates !== undefined;

    if (!hasOverride && !hasTemplate && !hasMaxHours && !hasBlackout) {
      throw new ValidationError(
        'At least one of schedule, templateSchedule, maxHoursPerWeek, or blackoutDates must be provided'
      );
    }

    if (hasOverride) {
      if (!input.weekStart) {
        throw new ValidationError('weekStart is required when updating per-week schedule override');
      }
      this.validateWeekStart(input.weekStart);
      this.validateSchedule(input.schedule!);
    } else if (input.weekStart) {
      this.validateWeekStart(input.weekStart);
    }

    if (hasTemplate) {
      this.validateSchedule(input.templateSchedule!);
    }

    if (hasMaxHours && input.maxHoursPerWeek !== null) {
      if (
        typeof input.maxHoursPerWeek !== 'number' ||
        !Number.isFinite(input.maxHoursPerWeek) ||
        input.maxHoursPerWeek < 0 ||
        input.maxHoursPerWeek > 168
      ) {
        throw new ValidationError('maxHoursPerWeek must be a number between 0 and 168');
      }
    }

    if (hasBlackout) {
      this.validateBlackoutDates(input.blackoutDates!);
    }

    const caregiver = await this.repository.findById(caregiverId);
    if (!caregiver) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }
    if (context.organizationId && caregiver.organizationId !== context.organizationId) {
      throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
    }

    const timeZone = await this.getEffectiveTimezone(
      caregiver.timezone,
      caregiver.organizationId
    );

    const existingBlackoutDates = normalizeBlackoutDates(caregiver.availability?.blackoutDates);
    const effectiveBlackoutDates = hasBlackout ? input.blackoutDates! : existingBlackoutDates;
    const existingTemplateSchedule: WeeklyAvailability =
      caregiver.availability?.schedule ?? EMPTY_WEEKLY_SCHEDULE;
    const effectiveTemplateSchedule = hasTemplate ? input.templateSchedule! : existingTemplateSchedule;

    // Conflict checks (coordinators/admins bypass 24h cutoff, but booked visit conflicts still apply)
    if (hasOverride && input.weekStart) {
      const overrideConflicts = await this.findVisitConflicts(
        caregiverId,
        caregiver.organizationId,
        input.schedule!,
        timeZone,
        input.weekStart,
        effectiveBlackoutDates
      );
      if (overrideConflicts.length > 0) {
        throw new AvailabilityConflictError(overrideConflicts);
      }
    }

    const blackoutChanged =
      hasBlackout &&
      JSON.stringify(effectiveBlackoutDates) !== JSON.stringify(existingBlackoutDates);

    if (hasTemplate) {
      const futureConflicts = await this.findVisitConflicts(
        caregiverId,
        caregiver.organizationId,
        effectiveTemplateSchedule,
        timeZone,
        undefined,
        effectiveBlackoutDates
      );
      if (futureConflicts.length > 0) {
        throw new AvailabilityConflictError(futureConflicts);
      }
    } else if (blackoutChanged && effectiveBlackoutDates.length > 0) {
      const blackoutConflicts = await this.findVisitConflicts(
        caregiverId,
        caregiver.organizationId,
        effectiveTemplateSchedule,
        timeZone,
        undefined,
        effectiveBlackoutDates,
        { blackoutOnly: true }
      );
      if (blackoutConflicts.length > 0) {
        throw new AvailabilityConflictError(blackoutConflicts);
      }
    }

    return await this.database.transaction(async (client) => {
      const lockRes = await client.query(
        'SELECT id, version, availability, max_hours_per_week FROM caregivers WHERE id = $1 AND organization_id = $2 FOR UPDATE',
        [caregiverId, caregiver.organizationId]
      );
      if (lockRes.rows.length === 0) {
        throw new NotFoundError(`Caregiver not found: ${caregiverId}`);
      }

      const lockedRow = lockRes.rows[0]!;
      let caregiverVersion = Number(lockedRow['version'] ?? caregiver.version ?? 1);
      const rawAvailability =
        typeof lockedRow['availability'] === 'string'
          ? JSON.parse(lockedRow['availability'])
          : (lockedRow['availability'] as Record<string, unknown> | null) ?? {};

      const beforeState = {
        templateSchedule: existingTemplateSchedule,
        maxHoursPerWeek: caregiver.maxHoursPerWeek ?? null,
        blackoutDates: existingBlackoutDates,
      };

      const updatedMaxHours = hasMaxHours
        ? input.maxHoursPerWeek ?? null
        : (caregiver.maxHoursPerWeek ?? null);

      const updatesCaregiverRecord = hasTemplate || hasMaxHours || hasBlackout;
      if (updatesCaregiverRecord) {
        if (!hasOverride && input.expectedVersion !== undefined && input.expectedVersion !== caregiverVersion) {
          throw new VersionMismatchError(
            `Version mismatch: expected version ${input.expectedVersion}, but found version ${caregiverVersion}`
          );
        }

        const nextAvailability = {
          ...rawAvailability,
          schedule: effectiveTemplateSchedule,
          blackoutDates: effectiveBlackoutDates,
          lastUpdated: this.clock.now().toISOString(),
        };

        caregiverVersion += 1;
        await client.query(
          `UPDATE caregivers
           SET availability = $1, max_hours_per_week = $2, version = $3, updated_by = $4, updated_at = NOW()
           WHERE id = $5 AND organization_id = $6`,
          [
            JSON.stringify(nextAvailability),
            updatedMaxHours,
            caregiverVersion,
            context.userId,
            caregiverId,
            caregiver.organizationId,
          ]
        );
      }

      let finalVersion = caregiverVersion;
      let resolvedSchedule = effectiveTemplateSchedule;
      let source: 'OVERRIDE' | 'TEMPLATE' = 'TEMPLATE';

      if (hasOverride && input.weekStart) {
        const existingOverride = await client.query(
          `SELECT id, schedule, version FROM caregiver_availability_overrides
           WHERE caregiver_id = $1 AND week_start = $2 AND organization_id = $3 AND deleted_at IS NULL FOR UPDATE`,
          [caregiverId, input.weekStart, caregiver.organizationId]
        );

        const currentOverrideVersion =
          existingOverride.rows.length > 0
            ? Number(existingOverride.rows[0]!['version'] ?? 1)
            : Number(lockedRow['version'] ?? caregiver.version ?? 1);

        if (input.expectedVersion !== undefined && input.expectedVersion !== currentOverrideVersion) {
          throw new VersionMismatchError(
            `Version mismatch: expected version ${input.expectedVersion}, but found version ${currentOverrideVersion}`
          );
        }

        const nextOverrideVersion = currentOverrideVersion + 1;
        if (existingOverride.rows.length > 0) {
          const overrideId = existingOverride.rows[0]!['id'];
          await client.query(
            `UPDATE caregiver_availability_overrides
             SET schedule = $1, version = $2, updated_by = $3, updated_at = NOW()
             WHERE id = $4`,
            [JSON.stringify(input.schedule), nextOverrideVersion, context.userId, overrideId]
          );
        } else {
          await client.query(
            `INSERT INTO caregiver_availability_overrides (
               id, organization_id, caregiver_id, week_start, schedule, version, created_by, updated_by, created_at, updated_at
             ) VALUES (
               gen_random_uuid(), $1, $2, $3, $4, $5, $6, $6, NOW(), NOW()
             )`,
            [
              caregiver.organizationId,
              caregiverId,
              input.weekStart,
              JSON.stringify(input.schedule),
              nextOverrideVersion,
              context.userId,
            ]
          );
        }

        finalVersion = nextOverrideVersion;
        resolvedSchedule = applyBlackoutDatesToWeekSchedule(
          input.schedule!,
          input.weekStart,
          effectiveBlackoutDates
        );
        source = 'OVERRIDE';
      } else if (input.weekStart) {
        resolvedSchedule = applyBlackoutDatesToWeekSchedule(
          effectiveTemplateSchedule,
          input.weekStart,
          effectiveBlackoutDates
        );
      }

      return {
        schedule: resolvedSchedule,
        templateSchedule: effectiveTemplateSchedule,
        maxHoursPerWeek: updatedMaxHours,
        blackoutDates: effectiveBlackoutDates,
        version: finalVersion,
        templateVersion: caregiverVersion,
        source,
        before: beforeState,
      };
    });
  }
}
