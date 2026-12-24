export type CalendarStatusId =
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'NEEDS_REVIEW'
  | 'CANCELLED';

export interface CalendarStatusStyle {
  id: CalendarStatusId;
  label: string;
  description: string;
  dotColor: string;
  legendBorder: string;
  legendOpacity?: string;
  eventStyle: {
    backgroundColor: string;
    border: string;
    borderColor: string;
    color: string;
    opacity: number;
  };
}

export const CALENDAR_STATUS_ORDER: readonly CalendarStatusId[] = [
  'UNASSIGNED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'NEEDS_REVIEW',
  'CANCELLED',
];

export const CALENDAR_STATUS_STYLES: Record<CalendarStatusId, CalendarStatusStyle> = {
  UNASSIGNED: {
    id: 'UNASSIGNED',
    label: 'Unassigned',
    description: 'Visit needs caregiver assignment',
    dotColor: 'bg-amber-500',
    legendBorder: 'border-2 border-dashed border-amber-600',
    eventStyle: {
      backgroundColor: '#FFF3BF',
      border: '2px dashed #E67700',
      borderColor: '#E67700',
      color: '#111827',
      opacity: 1,
    },
  },
  ASSIGNED: {
    id: 'ASSIGNED',
    label: 'Assigned',
    description: 'Visit has assigned caregiver (color-coded by caregiver)',
    dotColor: 'bg-blue-500',
    legendBorder: 'border border-blue-600',
    eventStyle: {
      backgroundColor: '#DBEAFE',
      border: '2px solid #2563EB',
      borderColor: '#2563EB',
      color: '#111827',
      opacity: 1,
    },
  },
  IN_PROGRESS: {
    id: 'IN_PROGRESS',
    label: 'In Progress',
    description: 'Caregiver has checked in',
    dotColor: 'bg-cyan-500',
    legendBorder: 'border border-cyan-600',
    eventStyle: {
      backgroundColor: '#CFFAFE',
      border: '2px solid #0891B2',
      borderColor: '#0891B2',
      color: '#111827',
      opacity: 1,
    },
  },
  COMPLETED: {
    id: 'COMPLETED',
    label: 'Completed',
    description: 'Visit successfully completed',
    dotColor: 'bg-emerald-500',
    legendBorder: 'border border-emerald-600',
    eventStyle: {
      backgroundColor: '#D3F9D8',
      border: '2px solid #2F9E44',
      borderColor: '#2F9E44',
      color: '#111827',
      opacity: 1,
    },
  },
  NEEDS_REVIEW: {
    id: 'NEEDS_REVIEW',
    label: 'Needs Review',
    description: 'Requires coordinator review',
    dotColor: 'bg-purple-500',
    legendBorder: 'border border-purple-600',
    eventStyle: {
      backgroundColor: '#EDE9FE',
      border: '2px solid #7048E8',
      borderColor: '#7048E8',
      color: '#111827',
      opacity: 1,
    },
  },
  CANCELLED: {
    id: 'CANCELLED',
    label: 'Cancelled',
    description: 'Visit was cancelled',
    dotColor: 'bg-gray-400',
    legendBorder: 'border border-gray-500',
    legendOpacity: 'opacity-50',
    eventStyle: {
      backgroundColor: '#F1F3F5',
      border: '2px dotted #868E96',
      borderColor: '#868E96',
      color: '#111827',
      opacity: 0.85,
    },
  },
};

export const STATUS_OPTIONS = CALENDAR_STATUS_ORDER.map((id) => ({
  id: CALENDAR_STATUS_STYLES[id].id,
  label: CALENDAR_STATUS_STYLES[id].label,
  dotColor: CALENDAR_STATUS_STYLES[id].dotColor,
}));

