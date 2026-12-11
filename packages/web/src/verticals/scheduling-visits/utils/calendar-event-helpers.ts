import moment from 'moment';

export const CAREGIVER_BADGE_COLORS = [
  '#3B82F6', // blue
  '#10B981', // green
  '#F59E0B', // amber
  '#EF4444', // red
  '#8B5CF6', // purple
  '#EC4899', // pink
  '#06B6D4', // cyan
  '#F97316', // orange
  '#84CC16', // lime
  '#6366F1', // indigo
];

export const getCaregiverInitials = (
  firstName?: string | null,
  lastName?: string | null,
  fullName?: string | null
): string | null => {
  const first = firstName?.trim();
  const last = lastName?.trim();
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  const combined = (fullName ?? `${first ?? ''} ${last ?? ''}`).trim();
  if (!combined) return null;
  const parts = combined.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
  }
  return parts[0]!.slice(0, 2).toUpperCase();
};

export const getCaregiverBadgeColor = (
  caregiverId?: string | null,
  caregiverColorMap?: Map<string, string>
): string => {
  if (!caregiverId) return '#6B7280';
  const mapped = caregiverColorMap?.get(caregiverId);
  if (mapped) return mapped;
  let hash = 0;
  for (let i = 0; i < caregiverId.length; i++) {
    hash = (hash * 31 + caregiverId.charCodeAt(i)) >>> 0;
  }
  return CAREGIVER_BADGE_COLORS[hash % CAREGIVER_BADGE_COLORS.length]!;
};

export const formatHourRange = (start: Date, end: Date): string => {
  const startMoment = moment(start);
  const endMoment = moment(end);
  if (startMoment.format('A') === endMoment.format('A')) {
    return `${startMoment.format('h:mm')}–${endMoment.format('h:mm A')}`;
  }
  return `${startMoment.format('h:mm A')}–${endMoment.format('h:mm A')}`;
};

export const formatTruncatedVisitId = (visitId: string): string => visitId.slice(0, 8);

export const shouldShowInlineTimeRange = (start: Date, end: Date): boolean =>
  moment(end).diff(moment(start), 'minutes') >= 60;
