import type { Visit } from '../types/index.js';

/**
 * Default organization timezone for MHC Portal scheduling calculations.
 */
export const DEFAULT_ORG_TIMEZONE = 'America/Detroit';

const PLAIN_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a Date instant into YYYY-MM-DD in the given IANA timezone.
 */
export function formatDateInTimezone(date: Date, timezone: string = DEFAULT_ORG_TIMEZONE): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch {
    const y = String(date.getFullYear()).padStart(4, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

/**
 * Returns today's calendar date string (YYYY-MM-DD) in the target organization timezone.
 */
export function getTodayDateKey(
  timezone: string = DEFAULT_ORG_TIMEZONE,
  now: Date = new Date()
): string {
  return formatDateInTimezone(now, timezone);
}

/**
 * Extracts a canonical YYYY-MM-DD date key for a visit's scheduledDate in the org timezone.
 * - Plain "YYYY-MM-DD" strings are returned verbatim (no timezone shifting).
 * - Timestamp strings with a time/offset component and Date objects are formatted in `timezone`.
 */
export function getVisitDateKey(
  scheduledDate: string | Date | null | undefined,
  timezone: string = DEFAULT_ORG_TIMEZONE
): string {
  if (!scheduledDate) return '';

  if (typeof scheduledDate === 'string') {
    const trimmed = scheduledDate.trim();
    if (PLAIN_DATE_RE.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateInTimezone(parsed, timezone);
    }
    return trimmed.slice(0, 10);
  }

  if (Number.isNaN(scheduledDate.getTime())) {
    return '';
  }

  return formatDateInTimezone(scheduledDate, timezone);
}

export interface TodayVisitsOptions {
  /** IANA timezone for boundary calculation. Defaults to `America/Detroit`. */
  timezone?: string;
  /** Reference "now" instant for determining today (useful for tests). */
  now?: Date;
  /** Explicit YYYY-MM-DD override for today. Takes precedence over `now`. */
  todayKey?: string;
  /** Whether to include CANCELLED visits. Defaults to `false`. */
  includeCancelled?: boolean;
}

/**
 * Canonical selector for "today's visits" shared across `/scheduling`,
 * `/scheduling/calendar`, and `/scheduling/builder`.
 *
 * Ensures consistent org-timezone date boundaries (`America/Detroit` by default)
 * and consistent status filtering (excludes `CANCELLED` by default).
 * Does not alter inactive-client business rules (`CLI-01`).
 */
export function selectTodayVisits(visits: readonly Visit[], options: TodayVisitsOptions = {}): Visit[] {
  const {
    timezone = DEFAULT_ORG_TIMEZONE,
    now,
    todayKey: explicitTodayKey,
    includeCancelled = false,
  } = options;

  const targetDateKey = explicitTodayKey ?? getTodayDateKey(timezone, now);

  return visits.filter((visit) => {
    if (!includeCancelled && visit.status === 'CANCELLED') {
      return false;
    }
    return getVisitDateKey(visit.scheduledDate, timezone) === targetDateKey;
  });
}

/**
 * Canonical count for "today's visits" derived directly from `selectTodayVisits`.
 */
export function countTodayVisits(visits: readonly Visit[], options: TodayVisitsOptions = {}): number {
  return selectTodayVisits(visits, options).length;
}
