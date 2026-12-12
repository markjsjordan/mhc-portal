import type {
  CaregiverAvailabilityRangeItem,
  CaregiverDayAvailability,
} from '../services/visit-api.js';

export type HourAvailabilityStatus = 'available' | 'outside' | 'blackout';

/**
 * Indexes availability range items by caregiverId for O(1) lookup.
 */
export function buildAvailabilityRangeMap(
  items: CaregiverAvailabilityRangeItem[] | undefined
): Map<string, CaregiverAvailabilityRangeItem> {
  const map = new Map<string, CaregiverAvailabilityRangeItem>();
  if (!items || items.length === 0) return map;
  for (const item of items) {
    const id = item.caregiverId ?? item.caregiver_id;
    if (id) {
      map.set(id, item);
    }
  }
  return map;
}

/**
 * Extracts a caregiver's availability entry for a specific YYYY-MM-DD date.
 * Supports both map-keyed (`Record<string, CaregiverDayAvailability>`) and
 * array-shaped (`CaregiverDayAvailability[]`) `days` payloads.
 */
export function getDayAvailability(
  item: CaregiverAvailabilityRangeItem | undefined,
  dateStr: string
): CaregiverDayAvailability | null {
  if (!item?.days) return null;

  if (Array.isArray(item.days)) {
    return item.days.find((d) => d.date === dateStr) ?? null;
  }

  return item.days[dateStr] ?? null;
}

function parseTimeToMinutes(timeStr: string): number | null {
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0]!, 10);
  const m = parseInt(parts[1]!, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Returns true if the caregiver is available (and not on PTO/blackout) on the given day.
 * Supports both backend (`available`, `status: 'pto'`) and legacy (`isAvailable`, `isBlackout`) shapes.
 */
export function isDayAvailable(dayAvail: CaregiverDayAvailability | null): boolean {
  if (!dayAvail) return false;
  const isPto = Boolean(dayAvail.isBlackout ?? dayAvail.status?.toLowerCase() === 'pto');
  if (isPto) return false;
  return Boolean(dayAvail.isAvailable ?? dayAvail.available ?? false);
}

/**
 * Returns true if the caregiver is available for the given [startTime, endTime] range on the day.
 * Falls back to day-level availability when times or windows are absent.
 */
export function isTimeRangeAvailable(
  dayAvail: CaregiverDayAvailability | null,
  startTime?: string,
  endTime?: string
): boolean {
  if (!dayAvail) return true;
  if (!isDayAvailable(dayAvail)) return false;

  const windows = dayAvail.windows ?? dayAvail.timeSlots;
  if (windows && windows.length > 0 && startTime && endTime) {
    const slotStart = parseTimeToMinutes(startTime);
    const slotEnd = parseTimeToMinutes(endTime);
    if (slotStart != null && slotEnd != null) {
      return windows.some((w) => {
        const wStart = parseTimeToMinutes(w.startTime);
        const wEnd = parseTimeToMinutes(w.endTime);
        if (wStart == null || wEnd == null) return false;
        return slotStart >= wStart && slotEnd <= wEnd;
      });
    }
  }

  return true;
}

/**
 * Determines per-hour availability status for a caregiver on a given day.
 * - `'blackout'`: caregiver is on PTO / blackout for the day
 * - `'outside'`: caregiver is unavailable for the day or hour is outside their availability windows
 * - `'available'`: caregiver is available during this hour (or no range data available -> fallback)
 */
export function getHourAvailabilityStatus(
  dayAvail: CaregiverDayAvailability | null,
  hour: number
): HourAvailabilityStatus {
  if (!dayAvail) return 'available';
  const isPto = Boolean(dayAvail.isBlackout ?? dayAvail.status?.toLowerCase() === 'pto');
  if (isPto) return 'blackout';
  if (!isDayAvailable(dayAvail)) return 'outside';

  const windows = dayAvail.windows ?? dayAvail.timeSlots;
  if (windows && windows.length > 0) {
    const slotStart = hour * 60;
    const slotEnd = (hour + 1) * 60;
    const inWindow = windows.some((w) => {
      const wStart = parseTimeToMinutes(w.startTime);
      const wEnd = parseTimeToMinutes(w.endTime);
      if (wStart == null || wEnd == null) return false;
      return slotStart >= wStart && slotEnd <= wEnd;
    });
    return inWindow ? 'available' : 'outside';
  }

  return 'available';
}

/**
 * Formats a caregiver's daily availability window for compact display
 * (e.g., "08:00–16:00", "PTO / Off", "Off"). Returns null if no data.
 */
export function formatDayAvailabilityWindow(
  dayAvail: CaregiverDayAvailability | null
): string | null {
  if (!dayAvail) return null;
  const isPto = Boolean(dayAvail.isBlackout ?? dayAvail.status?.toLowerCase() === 'pto');
  if (isPto) {
    if (dayAvail.blackoutReason) return `${dayAvail.blackoutReason} / Off`;
    if (dayAvail.label) return dayAvail.label;
    return 'PTO / Off';
  }
  const isAvailable = dayAvail.isAvailable ?? dayAvail.available ?? false;
  if (!isAvailable) {
    return 'PTO / Off';
  }
  const windows = dayAvail.windows ?? dayAvail.timeSlots;
  if (windows && windows.length > 0) {
    return windows
      .map((w) => `${w.startTime.slice(0, 5)}–${w.endTime.slice(0, 5)}`)
      .join(', ');
  }
  return 'Available';
}
