/* eslint-disable sonarjs/cognitive-complexity, sonarjs/no-nested-conditional */
export type CaregiverAvailabilityStatus =
  | 'Available'
  | 'Outside Availability'
  | 'On PTO'
  | 'Overtime Risk'
  | 'Visit Conflict';

export interface AvailabilityTimeWindow {
  startTime: string;
  endTime: string;
}

export interface CaregiverDayAvailability {
  date?: string;
  isAvailable?: boolean;
  available?: boolean;
  isOnPto?: boolean;
  onPto?: boolean;
  hasPto?: boolean;
  status?: string;
  label?: string;
  windows?: AvailabilityTimeWindow[];
  availabilityWindows?: AvailabilityTimeWindow[];
  slots?: AvailabilityTimeWindow[];
  timeSlots?: AvailabilityTimeWindow[];
  hasConflict?: boolean;
  hasVisitConflict?: boolean;
  conflicts?: Array<{ startTime?: string; endTime?: string; scheduledStartTime?: string; scheduledEndTime?: string }>;
  visits?: Array<{
    startTime?: string;
    endTime?: string;
    scheduledStartTime?: string;
    scheduledEndTime?: string;
    scheduled_start_time?: string;
    scheduled_end_time?: string;
  }>;
}

export interface CaregiverAvailabilityRecord {
  caregiverId?: string;
  caregiver_id?: string;
  id?: string;
  status?: string;
  isAvailable?: boolean;
  isOnPto?: boolean;
  onPto?: boolean;
  hasPto?: boolean;
  pto?: unknown[];
  timeOff?: unknown[];
  overtimeRisk?: boolean;
  isOvertimeRisk?: boolean;
  hasConflict?: boolean;
  hasVisitConflict?: boolean;
  conflicts?: Array<{ startTime?: string; endTime?: string; scheduledStartTime?: string; scheduledEndTime?: string }>;
  weeklyScheduledHours?: number;
  currentWeeklyHours?: number;
  scheduledHours?: number;
  bookedHours?: number;
  maxWeeklyHours?: number;
  maxHoursPerWeek?: number;
  remainingWeeklyHours?: number;
  remainingHours?: number;
  availableHoursThisWeek?: number;
  windows?: AvailabilityTimeWindow[];
  availabilityWindows?: AvailabilityTimeWindow[];
  days?: CaregiverDayAvailability[] | Record<string, CaregiverDayAvailability>;
  dates?: Record<string, CaregiverDayAvailability>;
}

function parseMinutes(timeStr: string | undefined): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2 || parts[0] === undefined || parts[1] === undefined) return null;
  if (Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  return parts[0] * 60 + parts[1];
}

function normalizeStatusString(raw: string | undefined): CaregiverAvailabilityStatus | null {
  if (!raw) return null;
  const normalized = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (normalized === 'AVAILABLE') return 'Available';
  if (normalized === 'OUTSIDE_AVAILABILITY' || normalized === 'UNAVAILABLE') return 'Outside Availability';
  if (normalized === 'ON_PTO' || normalized === 'PTO' || normalized === 'TIME_OFF') return 'On PTO';
  if (normalized === 'OVERTIME_RISK' || normalized === 'OVERTIME') return 'Overtime Risk';
  if (normalized === 'VISIT_CONFLICT' || normalized === 'CONFLICT') return 'Visit Conflict';
  return null;
}

function extractDayEntry(
  record: CaregiverAvailabilityRecord,
  scheduledDate: string
): CaregiverDayAvailability | undefined {
  if (Array.isArray(record.days)) {
    return record.days.find((d) => d.date === scheduledDate) ?? record.days[0];
  }
  if (record.days && typeof record.days === 'object') {
    return record.days[scheduledDate];
  }
  if (record.dates && typeof record.dates === 'object') {
    return record.dates[scheduledDate];
  }
  return undefined;
}

function timesOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number
): boolean {
  return startA < endB && startB < endA;
}

export function extractAvailabilityRecords(response: unknown): Map<string, CaregiverAvailabilityRecord> {
  const map = new Map<string, CaregiverAvailabilityRecord>();
  if (!response) return map;

  let list: unknown[] = [];
  if (Array.isArray(response)) {
    list = response;
  } else if (typeof response === 'object') {
    const obj = response as Record<string, unknown>;
    if (Array.isArray(obj.data)) {
      list = obj.data;
    } else if (Array.isArray(obj.caregivers)) {
      list = obj.caregivers;
    } else if (Array.isArray(obj.items)) {
      list = obj.items;
    } else if (obj.data && typeof obj.data === 'object') {
      const nested = obj.data as Record<string, unknown>;
      if (Array.isArray(nested.caregivers)) {
        list = nested.caregivers;
      } else if (Array.isArray(nested.items)) {
        list = nested.items;
      }
    }
  }

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as CaregiverAvailabilityRecord;
    const id = rec.caregiverId ?? rec.caregiver_id ?? rec.id;
    if (id) {
      map.set(id, rec);
    }
  }

  return map;
}

export function evaluateCaregiverAvailabilityStatus(params: {
  record: CaregiverAvailabilityRecord | undefined;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  hasVisitConflict?: boolean;
}): CaregiverAvailabilityStatus | null {
  const { record, scheduledDate, startTime, endTime, durationMinutes, hasVisitConflict } = params;

  if (hasVisitConflict) {
    return 'Visit Conflict';
  }

  if (!record) {
    return null;
  }

  const day = extractDayEntry(record, scheduledDate);
  const startMin = parseMinutes(startTime);
  const endMinRaw = parseMinutes(endTime);
  const endMin =
    startMin !== null && endMinRaw !== null
      ? endMinRaw <= startMin
        ? startMin + durationMinutes
        : endMinRaw
      : null;

  // 1. Visit Conflict
  if (record.hasConflict || record.hasVisitConflict || day?.hasConflict || day?.hasVisitConflict) {
    return 'Visit Conflict';
  }
  const conflicts = day?.conflicts ?? record.conflicts;
  if (Array.isArray(conflicts) && conflicts.length > 0) {
    if (startMin === null || endMin === null) {
      return 'Visit Conflict';
    }
    const hasOverlap = conflicts.some((c) => {
      const cStart = parseMinutes(c.startTime ?? c.scheduledStartTime);
      const cEnd = parseMinutes(c.endTime ?? c.scheduledEndTime);
      if (cStart === null || cEnd === null) return true;
      return timesOverlap(startMin, endMin, cStart, cEnd);
    });
    if (hasOverlap) return 'Visit Conflict';
  }
  if (Array.isArray(day?.visits) && day.visits.length > 0 && startMin !== null && endMin !== null) {
    const hasVisitOverlap = day.visits.some((v) => {
      const vStart = parseMinutes(v.startTime ?? v.scheduledStartTime ?? v.scheduled_start_time);
      const vEnd = parseMinutes(v.endTime ?? v.scheduledEndTime ?? v.scheduled_end_time);
      if (vStart === null || vEnd === null) return false;
      return timesOverlap(startMin, endMin, vStart, vEnd);
    });
    if (hasVisitOverlap) return 'Visit Conflict';
  }

  // 2. Explicit status on day or record
  const explicitStatus =
    normalizeStatusString(day?.status) ?? normalizeStatusString(record.status);
  if (explicitStatus === 'Visit Conflict' || explicitStatus === 'On PTO') {
    return explicitStatus;
  }

  // 3. On PTO
  if (
    day?.isOnPto ||
    day?.onPto ||
    day?.hasPto ||
    record.isOnPto ||
    record.onPto ||
    record.hasPto ||
    (Array.isArray(record.pto) && record.pto.length > 0) ||
    (Array.isArray(record.timeOff) && record.timeOff.length > 0)
  ) {
    return 'On PTO';
  }

  // 4. Outside Availability
  if (
    explicitStatus === 'Outside Availability' ||
    day?.isAvailable === false ||
    day?.available === false ||
    record.isAvailable === false
  ) {
    return 'Outside Availability';
  }
  const windows =
    day?.windows ??
    day?.timeSlots ??
    day?.availabilityWindows ??
    day?.slots ??
    record.windows ??
    record.availabilityWindows;
  if (Array.isArray(windows)) {
    if (windows.length === 0) {
      return 'Outside Availability';
    }
    if (startMin !== null && endMin !== null) {
      const fitsWindow = windows.some((w) => {
        const wStart = parseMinutes(w.startTime);
        const wEnd = parseMinutes(w.endTime);
        if (wStart === null || wEnd === null) return false;
        return startMin >= wStart && endMin <= wEnd;
      });
      if (!fitsWindow) {
        return 'Outside Availability';
      }
    }
  }

  // 5. Overtime Risk
  const durationHours = durationMinutes / 60;
  const remainingHours =
    record.remainingWeeklyHours ?? record.availableHoursThisWeek ?? record.remainingHours;
  const currentHours =
    record.weeklyScheduledHours ??
    record.currentWeeklyHours ??
    record.scheduledHours ??
    record.bookedHours;
  const maxHours = record.maxWeeklyHours ?? record.maxHoursPerWeek;
  if (
    explicitStatus === 'Overtime Risk' ||
    record.overtimeRisk ||
    record.isOvertimeRisk ||
    (typeof remainingHours === 'number' && remainingHours < durationHours) ||
    (typeof currentHours === 'number' &&
      typeof maxHours === 'number' &&
      currentHours + durationHours > maxHours)
  ) {
    return 'Overtime Risk';
  }

  return 'Available';
}

export function getAvailabilitySortRank(status: CaregiverAvailabilityStatus | null): number {
  switch (status) {
    case 'Available':
      return 0;
    case null:
      return 1;
    case 'Overtime Risk':
      return 2;
    case 'Outside Availability':
      return 3;
    case 'On PTO':
      return 4;
    case 'Visit Conflict':
      return 5;
  }
}
