import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Calendar, momentLocalizer, View, SlotInfo, EventProps } from 'react-big-calendar';
import withDragAndDrop from 'react-big-calendar/lib/addons/dragAndDrop';
import moment from 'moment';
import { parseDateOnly, toDateKey } from '@/core/utils';
import { toast } from 'sonner';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Home,
  Phone,
  Building2,
  ZoomIn,
  ZoomOut,
  Clock,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  List,
  PanelLeft,
  Info,
  X,
  Calendar as CalendarIcon,
  Zap,
  Plus,
  HardDriveDownload,
  PhoneCall,
  AlertTriangle,
} from 'lucide-react';
import { useCalendarVisits, useVisitApi, useCaregiverAvailability, useCaregiverAvailabilityRange } from '../hooks/useVisits';
import {
  buildAvailabilityRangeMap,
  getDayAvailability,
  formatDayAvailabilityWindow,
} from '../utils/availability-overlay.js';
import { isVisitUnassigned, hasInvalidCaregiverRecord } from '../types';
import { computeVisitMetrics } from '../utils/visit-metrics.js';
import {
  getCaregiverInitials,
  getCaregiverBadgeColor,
  formatHourRange,
  formatTruncatedVisitId,
  shouldShowInlineTimeRange,
} from '../utils/calendar-event-helpers.js';
import { useCaregivers } from '@/verticals/caregivers/hooks/useCaregivers';
import { useMyCaregiverId } from '@/verticals/caregivers/hooks/useMyCaregiverId';
import { useAuth } from '@/core/hooks';
import { CreateVisitModal } from '@/core/components/forms/CreateVisitModal';
import { Button } from '@/components/ui/button.js';
import { cn } from '@/lib/utils.js';
import { Badge } from '@/components/ui/badge.js';
import { Label } from '@/components/ui/label.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';
import {
  MiniCalendar,
  VisitStatusLegend,
  CalendarFilterBar,
  CaregiverAvailabilityRail,
  MobileAgendaView,
  MobileFilterDrawer,
  ReassignVisitModal,
} from '../components';
import { CalendarVisitActionModal } from '../components/calendar/CalendarVisitActionModal.js';
const ScheduleBackupsModal = React.lazy(() => import('../components/ScheduleBackupsModal.js').then(m => ({ default: m.ScheduleBackupsModal })));
const OnCallStaffModal = React.lazy(() => import('../components/OnCallStaffModal.js').then(m => ({ default: m.OnCallStaffModal })));
import type { Visit } from '../types';
import type { CaregiverAvailability } from '../services/visit-api.js';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';

// Density modes for week view
type DensityMode = 'comfortable' | 'compact' | 'ultra-compact';

// Time range presets
type TimeRange = 'full' | 'business' | 'extended';

const TIME_RANGES: Record<TimeRange, { min: number; max: number; label: string }> = {
  full: { min: 6, max: 22, label: '6 AM - 10 PM' },
  business: { min: 8, max: 18, label: '8 AM - 6 PM' },
  extended: { min: 5, max: 23, label: '5 AM - 11 PM' },
};

const DENSITY_CONFIG: Record<DensityMode, { step: number; timeslots: number; minEventHeight: number; label: string }> = {
  comfortable: { step: 30, timeslots: 2, minEventHeight: 50, label: 'Comfortable' },
  compact: { step: 15, timeslots: 4, minEventHeight: 35, label: 'Compact' },
  'ultra-compact': { step: 15, timeslots: 4, minEventHeight: 25, label: 'Ultra-Compact' },
};

// Color palette for caregivers (reusable across visits)
const CAREGIVER_COLORS = [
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

interface CalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  resource: Visit;
  color: string;
}

// Custom Event Component with tooltip and icon
export interface CustomEventProps extends EventProps<CalendarEvent> {
  densityMode: DensityMode;
  caregiverColorMap?: Map<string, string>;
}

const VisitTypeIconRenderer: React.FC<{ serviceTypeName: string; className?: string }> = ({
  serviceTypeName,
  className,
}) => {
  const name = (serviceTypeName || '').toLowerCase();
  if (name.includes('home') || name.includes('personal')) return <Home className={className} />;
  if (name.includes('phone') || name.includes('call')) return <Phone className={className} />;
  if (name.includes('clinic') || name.includes('office')) return <Building2 className={className} />;
  return <Clock className={className} />;
};

// Helper function to normalize time format from backend (handles AM/PM and 24-hour formats)
const normalizeTimeFormat = (timeStr: string | undefined): string => {
  if (!timeStr) return '00:00';

  if (/^\d{1,2}:\d{2}$/.test(timeStr.trim())) {
    return timeStr.trim();
  }

  const ampmMatch = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(timeStr);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1]!, 10);
    const minutes = ampmMatch[2]!;
    const meridiem = ampmMatch[3]!.toUpperCase();

    if (meridiem === 'PM' && hours !== 12) {
      hours += 12;
    } else if (meridiem === 'AM' && hours === 12) {
      hours = 0;
    }

    return `${String(hours).padStart(2, '0')}:${minutes}`;
  }

  return timeStr.trim();
};

const getCalendarNavUnit = (view: View): 'month' | 'day' | 'week' => {
  if (view === 'month') return 'month';
  if (view === 'day') return 'day';
  return 'week';
};

const getCalendarPeriodTitle = (view: View, currentDate: Date): string => {
  if (view === 'month') return moment(currentDate).format('MMMM YYYY');
  if (view === 'day') return moment(currentDate).format('dddd, MMMM D, YYYY');
  return `${moment(currentDate).startOf('week').format('MMM D')} – ${moment(currentDate).endOf('week').format('MMM D, YYYY')}`;
};

const getStripButtonVariant = (isSelected: boolean, isToday: boolean): 'default' | 'secondary' | 'outline' => {
  if (isSelected) return 'default';
  if (isToday) return 'secondary';
  return 'outline';
};

const matchesSingleStatusFilter = (visit: Visit, statusFilter: string): boolean => {
  if (statusFilter === 'UNASSIGNED') {
    return isVisitUnassigned(visit);
  }
  if (statusFilter === 'INVALID_CAREGIVER') {
    return hasInvalidCaregiverRecord(visit);
  }
  if (statusFilter === 'NEEDS_REVIEW') {
    return (visit.status as string) === 'NEEDS_REVIEW' || Boolean(visit.requiresSupervision);
  }
  return visit.status === statusFilter;
};

const filterCalendarVisits = (
  visits: Visit[],
  statusFilter: string | null,
  selectedStatusFilterIds: string[],
  selectedCaregiverFilter: string | null,
  selectedCaregiverFilterIds: string[],
  selectedClientFilterIds: string[]
): Visit[] => {
  return visits.filter((visit: Visit) => {
    if (statusFilter) {
      if (!matchesSingleStatusFilter(visit, statusFilter)) return false;
    } else if (selectedStatusFilterIds.length > 0) {
      const matchesSelectedStatus = selectedStatusFilterIds.some((st) =>
        matchesSingleStatusFilter(visit, st)
      );
      if (!matchesSelectedStatus) {
        return false;
      }
    }

    if (selectedCaregiverFilter) {
      if (visit.assignedCaregiverId !== selectedCaregiverFilter) return false;
    } else if (selectedCaregiverFilterIds.length > 0) {
      if (!visit.assignedCaregiverId || !selectedCaregiverFilterIds.includes(visit.assignedCaregiverId)) {
        return false;
      }
    }

    if (selectedClientFilterIds.length > 0) {
      if (!selectedClientFilterIds.includes(visit.clientId)) {
        return false;
      }
    }

    return true;
  });
};

const mapVisitsToEvents = (
  visits: Visit[],
  caregiverColorMap: Map<string, string>
): CalendarEvent[] => {
  return visits.map((visit: Visit) => {
    const scheduledDate = parseDateOnly(visit.scheduledDate);

    const normalizedStart = normalizeTimeFormat(visit.scheduledStartTime);
    const normalizedEnd = normalizeTimeFormat(visit.scheduledEndTime);
    const [startHour, startMinute] = normalizedStart.split(':').map(Number);
    const [endHour, endMinute] = normalizedEnd.split(':').map(Number);

    const start = new Date(scheduledDate);
    start.setHours(startHour ?? 0, startMinute ?? 0, 0, 0);

    const end = new Date(scheduledDate);
    end.setHours(endHour ?? 0, endMinute ?? 0, 0, 0);

    const statusStr = (visit.status as string) || '';

    let color = '#3B82F6';
    if (isVisitUnassigned(visit)) {
      color = '#F59E0B';
    } else if (visit.status === 'IN_PROGRESS') {
      color = '#06B6D4';
    } else if (visit.status === 'COMPLETED') {
      color = '#10B981';
    } else if (statusStr === 'NEEDS_REVIEW' || visit.requiresSupervision) {
      color = '#8B5CF6';
    } else if (visit.status === 'CANCELLED') {
      color = '#9CA3AF';
    } else if (visit.assignedCaregiverId) {
      color = caregiverColorMap.get(visit.assignedCaregiverId) ?? '#3B82F6';
    }

    const clientName =
      visit.clientFirstName != null && visit.clientLastName != null
        ? `${visit.clientFirstName} ${visit.clientLastName}`
        : 'Unknown Client';

    return {
      id: visit.id,
      title: `${clientName} - ${visit.serviceTypeName}`,
      start,
      end,
      resource: visit,
      color,
    };
  });
};

export const CustomEvent: React.FC<CustomEventProps> = ({
  event,
  densityMode,
  caregiverColorMap,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const isUltraCompact = densityMode === 'ultra-compact';

  const clientName =
    event.resource.clientFirstName && event.resource.clientLastName
      ? `${event.resource.clientFirstName} ${event.resource.clientLastName}`
      : 'Unknown Client';

  const fallbackCaregiverLabel = event.resource.assignedCaregiverId
    ? 'Caregiver Assigned'
    : 'Unassigned';
  const caregiverDisplayName =
    event.resource.caregiverFirstName && event.resource.caregiverLastName
      ? `${event.resource.caregiverFirstName} ${event.resource.caregiverLastName}`
      : event.resource.caregiverName ??
        event.resource.assignedCaregiverName ??
        fallbackCaregiverLabel;

  let caregiverInitials: string | null = null;
  if (!isVisitUnassigned(event.resource)) {
    const derivedInitials = getCaregiverInitials(
      event.resource.caregiverFirstName,
      event.resource.caregiverLastName,
      event.resource.caregiverName ?? event.resource.assignedCaregiverName
    );
    caregiverInitials = derivedInitials ?? (event.resource.assignedCaregiverId ? 'CG' : null);
  }

  const badgeColor = getCaregiverBadgeColor(
    event.resource.assignedCaregiverId,
    caregiverColorMap
  );

  const hourRange = formatHourRange(event.start, event.end);
  const duration = moment(event.end).diff(moment(event.start), 'minutes');
  const durationText =
    duration >= 60 ? `${Math.floor(duration / 60)}h ${duration % 60}m` : `${duration}m`;
  const showInlineTimeRange = shouldShowInlineTimeRange(event.start, event.end);
  const truncatedVisitId = formatTruncatedVisitId(event.resource.id);
  const nativeTitle = `${clientName} | ${hourRange} | ${caregiverDisplayName} | ID: ${event.resource.id}`;

  return (
    <div
      className="relative h-full w-full"
      tabIndex={0}
      title={nativeTitle}
      data-testid={`calendar-visit-block-${event.resource.id}`}
      data-visit-id={event.resource.id}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      onFocus={() => setShowTooltip(true)}
      onBlur={() => setShowTooltip(false)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', event.resource.id);
        e.dataTransfer.setData('application/json', JSON.stringify(event.resource));
      }}
    >
      {/* Event content */}
      <div
        className={`flex flex-col justify-start gap-0.5 h-full ${
          isUltraCompact ? 'px-1 py-0.5' : 'px-1.5 py-1'
        }`}
      >
        <div className="flex items-center gap-1 min-w-0">
          {caregiverInitials ? (
            <span
              data-testid="caregiver-initials-badge"
              className="inline-flex items-center justify-center flex-shrink-0 rounded-full text-[10px] font-bold text-white leading-none h-5 w-5 border border-white/50 shadow-xs"
              style={{ backgroundColor: badgeColor }}
              aria-label={`Caregiver ${caregiverDisplayName}`}
            >
              {caregiverInitials}
            </span>
          ) : (
            <VisitTypeIconRenderer
              serviceTypeName={event.resource.serviceTypeName}
              className={`flex-shrink-0 ${isUltraCompact ? 'h-3 w-3' : 'h-4 w-4'}`}
            />
          )}
          {!isUltraCompact && (
            <span className="truncate text-xs font-semibold leading-tight flex-1 min-w-0">
              {clientName}
            </span>
          )}
          <span
            data-testid="visit-id-short"
            className="font-mono text-[10px] leading-none opacity-85 flex-shrink-0"
          >
            #{truncatedVisitId}
          </span>
        </div>

        {showInlineTimeRange && (
          <div
            data-testid="visit-time-range"
            className="text-[11px] font-medium leading-tight whitespace-nowrap opacity-95"
          >
            {hourRange}
          </div>
        )}
      </div>

      {/* Hover / Focus Tooltip */}
      {showTooltip && (
        <div
          role="tooltip"
          data-testid="visit-block-tooltip"
          className="absolute left-full top-0 ml-2 z-50 bg-gray-900 text-white text-xs rounded-lg shadow-lg p-3 min-w-[220px] pointer-events-none"
        >
          <div className="font-semibold mb-1">{clientName}</div>
          <div className="text-gray-300 mb-2">{event.resource.serviceTypeName}</div>
          <div className="flex items-center gap-2 text-gray-300">
            <Clock className="h-3 w-3 flex-shrink-0" />
            <span data-testid="visit-tooltip-time">
              {hourRange} ({durationText})
            </span>
          </div>
          {event.resource.assignedCaregiverId ? (
            <div
              data-testid="visit-tooltip-caregiver"
              className="mt-2 pt-2 border-t border-gray-700 text-gray-300"
            >
              {caregiverDisplayName}
            </div>
          ) : (
            <div
              data-testid="visit-tooltip-caregiver"
              className="mt-2 pt-2 border-t border-gray-700 text-amber-400 font-medium"
            >
              Needs Assignment
            </div>
          )}
          <div
            data-testid="visit-tooltip-id"
            className="mt-2 pt-2 border-t border-gray-700 font-mono text-[11px] text-gray-200 break-all"
          >
            ID: {event.resource.id}
          </div>
        </div>
      )}
    </div>
  );
};

const buildWeekStripDays = (currentDate: Date, daysWithVisits: Set<string>) => {
  const startOfWeek = moment(currentDate).startOf('week');
  const days: Array<{
    date: moment.Moment;
    key: string;
    dayName: string;
    dayNum: string;
    isSelected: boolean;
    isToday: boolean;
    hasVisits: boolean;
  }> = [];

  for (let i = 0; i < 7; i++) {
    const day = moment(startOfWeek).add(i, 'days');
    const dateKey = day.format('YYYY-MM-DD');
    const isSelected = day.isSame(currentDate, 'day');
    const isToday = day.isSame(moment(), 'day');
    const hasVisits = daysWithVisits.has(dateKey);

    days.push({
      date: day,
      key: dateKey,
      dayName: day.format('ddd'),
      dayNum: day.format('D'),
      isSelected,
      isToday,
      hasVisits,
    });
  }

  return days;
};

const buildCaregiverColorMap = (
  caregiverAvailability: CaregiverAvailability[],
  visits: Visit[]
): Map<string, string> => {
  const map = new Map<string, string>();
  const uniqueCaregiverIds = new Set<string>();

  for (const ca of caregiverAvailability) {
    uniqueCaregiverIds.add(ca.caregiver_id);
  }
  for (const visit of visits) {
    if (visit.assignedCaregiverId != null) {
      uniqueCaregiverIds.add(visit.assignedCaregiverId);
    }
  }

  for (const [index, caregiverId] of Array.from(uniqueCaregiverIds).entries()) {
    map.set(caregiverId, CAREGIVER_COLORS[index % CAREGIVER_COLORS.length]!);
  }

  return map;
};

const buildAllCaregiversList = (
  caregiverAvailability: CaregiverAvailability[],
  visits: Visit[],
  caregiverColorMap: Map<string, string>
) => {
  const map = new Map<
    string,
    { id: string; name: string; color: string; visitCount: number; scheduledHours: number; role?: string }
  >();

  for (const ca of caregiverAvailability) {
    const name = `${ca.first_name} ${ca.last_name}`.trim();
    const hours = ca.visits.reduce((acc, v) => {
      const start = moment(v.scheduled_start_time, 'HH:mm');
      const end = moment(v.scheduled_end_time, 'HH:mm');
      return acc + Math.max(0, end.diff(start, 'hours', true));
    }, 0);

    map.set(ca.caregiver_id, {
      id: ca.caregiver_id,
      name: name || 'Caregiver',
      color: caregiverColorMap.get(ca.caregiver_id) ?? '#3B82F6',
      visitCount: ca.visits.length,
      scheduledHours: hours,
      role: (ca as { role?: string }).role,
    });
  }

  for (const v of visits) {
    if (v.assignedCaregiverId && !map.has(v.assignedCaregiverId)) {
      const visitCaregiverName =
        v.caregiverFirstName && v.caregiverLastName
          ? `${v.caregiverFirstName} ${v.caregiverLastName}`
          : v.caregiverName ?? v.assignedCaregiverName ?? 'Caregiver';
      map.set(v.assignedCaregiverId, {
        id: v.assignedCaregiverId,
        name: visitCaregiverName,
        color: caregiverColorMap.get(v.assignedCaregiverId) ?? '#3B82F6',
        visitCount: 0,
        scheduledHours: 0,
      });
    }
  }

  return Array.from(map.values());
};

const buildDistinctClients = (visits: Visit[]) => {
  const map = new Map<string, { id: string; name: string }>();
  for (const v of visits) {
    if (v.clientId) {
      const name =
        v.clientFirstName && v.clientLastName
          ? `${v.clientFirstName} ${v.clientLastName}`
          : 'Client';
      map.set(v.clientId, { id: v.clientId, name });
    }
  }
  return Array.from(map.values());
};

const computeWeeklyVisits = (visits: Visit[], currentDate: Date) => {
  const weekStartKey = moment(currentDate).startOf('week').format('YYYY-MM-DD');
  const weekEndKey = moment(currentDate).endOf('week').format('YYYY-MM-DD');

  return visits.filter((visit: Visit) => {
    const visitKey = toDateKey(visit.scheduledDate);
    return visitKey >= weekStartKey && visitKey <= weekEndKey;
  }).length;
};

const updateFilterSearchParams = (
  searchParams: URLSearchParams,
  caregiverIds: string[],
  clientIds: string[],
  statusIds: string[]
): URLSearchParams => {
  const newParams = new URLSearchParams(searchParams);
  if (caregiverIds.length > 0) newParams.set('caregiver', caregiverIds.join(','));
  else newParams.delete('caregiver');

  if (clientIds.length > 0) newParams.set('client', clientIds.join(','));
  else newParams.delete('client');

  if (statusIds.length > 0) newParams.set('status', statusIds.join(','));
  else newParams.delete('status');

  return newParams;
};

const getEventStyle = (event: CalendarEvent) => {
  const visit = event.resource;
  const statusStr = (visit.status as string) || '';

  if (isVisitUnassigned(visit)) {
    return {
      style: {
        backgroundColor: '#FFF3BF',
        border: '2px dashed #E67700',
        borderColor: '#E67700',
        color: '#111827',
        borderRadius: '4px',
        opacity: 1,
      },
    };
  }

  if (visit.status === 'CANCELLED') {
    return {
      style: {
        backgroundColor: '#F1F3F5',
        border: '2px dotted #868E96',
        borderColor: '#868E96',
        color: '#111827',
        borderRadius: '4px',
        opacity: 0.85,
      },
    };
  }

  if (statusStr === 'NEEDS_REVIEW' || visit.requiresSupervision) {
    return {
      style: {
        backgroundColor: '#EDE9FE',
        border: '2px solid #7048E8',
        borderColor: '#7048E8',
        color: '#111827',
        borderRadius: '4px',
        opacity: 1,
      },
    };
  }

  return {
    style: {
      backgroundColor: '#D3F9D8',
      border: '2px solid #2F9E44',
      borderColor: '#2F9E44',
      color: '#111827',
      borderRadius: '4px',
      opacity: 1,
    },
  };
};

// Setup the localizer for react-big-calendar
const localizer = momentLocalizer(moment);
const DragAndDropCalendar = withDragAndDrop<CalendarEvent>(Calendar);

const useCaregiverAssignment = (
  visitApi: ReturnType<typeof useVisitApi>,
  queryClient: ReturnType<typeof useQueryClient>,
  refetch: () => Promise<unknown>
) => {
  return useCallback(
    async (visitId: string, caregiverId: string) => {
      try {
        const conflictResult = await visitApi.checkConflicts(visitId, caregiverId);

        if (conflictResult.hasConflicts) {
          const conflictMessages = conflictResult.conflicts
            .map(
              (c) =>
                `${c.scheduled_start_time} - ${c.scheduled_end_time}: ${c.client_first_name} ${c.client_last_name}`
            )
            .join('\n');

          const proceed = window.confirm(
            `Scheduling conflicts detected:\n\n${conflictMessages}\n\nDo you want to assign anyway?`
          );

          if (!proceed) {
            return false;
          }
        }

        await visitApi.assignCaregiver(visitId, caregiverId, false);
        toast.success('Caregiver assigned successfully');
        await queryClient.invalidateQueries({ queryKey: ['visits'] });
        await refetch();
        return true;
      } catch (error) {
        console.error('Error assigning caregiver:', error);
        const isBranchError =
          error instanceof Error && error.message.includes('No access to this branch');
        toast.error(
          isBranchError
            ? 'You do not have permission to modify visits in this branch.'
            : 'Failed to assign caregiver'
        );
        return false;
      }
    },
    [visitApi, queryClient, refetch]
  );
};

const useCalendarDragDrop = (
  checkAndAssignCaregiver: (visitId: string, caregiverId: string) => Promise<boolean>,
  refetch: () => Promise<unknown>
) => {
  const handleEventDrop = useCallback(
    async ({
      event,
      start,
      end,
      resourceId,
    }: {
      event: CalendarEvent;
      start: Date | string;
      end: Date | string;
      resourceId?: string | number;
    }) => {
      try {
        const visit = event.resource;
        const newStart = start instanceof Date ? start : new Date(start);
        const newEnd = end instanceof Date ? end : new Date(end);

        if (resourceId != null && String(resourceId) !== visit.assignedCaregiverId) {
          await checkAndAssignCaregiver(visit.id, String(resourceId));
          return;
        }

        const originalStart = event.start;
        const dateTimeChanged =
          newStart.getTime() !== originalStart.getTime() || newEnd.getTime() !== event.end.getTime();

        if (dateTimeChanged) {
          toast(
            'Rescheduling a visit requires a backend endpoint that does not exist yet. Change not saved.',
            { duration: 4000, icon: '⚠️' }
          );
          await refetch();
        }
      } catch (error) {
        console.error('Error moving visit:', error);
        toast.error('Failed to update visit schedule');
        await refetch();
      }
    },
    [checkAndAssignCaregiver, refetch]
  );

  const handleEventResize = useCallback(
    async ({ event: _event }: { event: CalendarEvent; start: Date | string; end: Date | string }) => {
      toast('Rescheduling a visit requires a backend endpoint that does not exist yet. Change not saved.', {
        duration: 4000,
        icon: '⚠️',
      });
      await refetch();
    },
    [refetch]
  );

  return { handleEventDrop, handleEventResize };
};

const CalendarLegendPopover: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const legendRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (legendRef.current && !legendRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative" ref={legendRef}>
      <Button
        variant={isOpen ? 'secondary' : 'outline'}
        size="sm"
        onClick={() => setIsOpen((prev) => !prev)}
        className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
        aria-label="Toggle status legend"
        data-testid="legend-toggle-button"
      >
        <Info className="h-4 w-4 text-blue-600" />
        <span>Legend</span>
      </Button>

      {isOpen && (
        <div
          className="absolute right-0 sm:right-auto sm:left-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-2xl border border-gray-200 p-4 z-50 animate-in fade-in zoom-in-95"
          data-testid="legend-popover"
        >
          <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold text-gray-900">Visit Status Legend</h3>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setIsOpen(false)}
              className="min-h-[36px] min-w-[36px]"
              aria-label="Close legend"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <VisitStatusLegend compact={false} showTitle={false} />
        </div>
      )}
    </div>
  );
};

interface CalendarKpiRowProps {
  metrics: {
    total: number;
    weekly: number;
    unassigned: number;
    inProgress: number;
    completed: number;
    needsReview: number;
    cancelled: number;
    isConsistent: boolean;
  };
  isLoading?: boolean;
  statusFilter: string | null;
  setStatusFilter: React.Dispatch<React.SetStateAction<string | null>>;
  isAnyFilterActive: boolean;
  isDefaultedToSelf: boolean;
  handleShowAllCaregivers: () => void;
  handleClearAllFilters: () => void;
}

const CalendarKpiRow: React.FC<CalendarKpiRowProps> = ({
  metrics,
  isLoading = false,
  statusFilter,
  setStatusFilter,
  isAnyFilterActive,
  isDefaultedToSelf,
  handleShowAllCaregivers,
  handleClearAllFilters,
}) => {
  const showChipPlaceholder = isLoading || !metrics.isConsistent;
  const formatChipCount = (count: number): string | number =>
    showChipPlaceholder ? '—' : count;

  return (
    <div
      role="region"
      aria-label="Visit summary metrics"
      className="flex items-center gap-2 overflow-x-auto pt-3 pb-1 sm:pb-0 sm:flex-wrap text-xs"
    >
      {/* Unassigned: Amber tint (#FFF3BF / #E67700) when count > 0; grey/muted when 0 */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          setStatusFilter((prev) => (prev === 'UNASSIGNED' ? null : 'UNASSIGNED'))
        }
        className={cn(
          'min-h-[44px] gap-2 whitespace-nowrap border-dashed',
          metrics.unassigned > 0
            ? 'bg-[#FFF3BF] text-[#E67700] border-[#E67700]/40 hover:bg-[#FFF3BF]/90 hover:text-[#E67700]'
            : 'text-muted-foreground',
          statusFilter === 'UNASSIGNED' && 'ring-2 ring-[#E67700]/50 font-semibold'
        )}
        title="Filter: Unassigned visits"
        data-testid="kpi-unassigned"
      >
        <div
          className={cn(
            'w-2.5 h-2.5 rounded-full',
            metrics.unassigned > 0 ? 'bg-[#E67700]' : 'bg-muted-foreground opacity-50'
          )}
        />
        <span>{formatChipCount(metrics.unassigned)} Unassigned</span>
      </Button>

      {/* Upcoming / In Progress: Cyan Token */}
      <Button
        type="button"
        variant={statusFilter === 'IN_PROGRESS' ? 'default' : 'outline'}
        size="sm"
        onClick={() =>
          setStatusFilter((prev) => (prev === 'IN_PROGRESS' ? null : 'IN_PROGRESS'))
        }
        className="min-h-[44px] gap-2 whitespace-nowrap"
        title="Filter: In Progress visits"
        data-testid="kpi-in-progress"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-cyan-500" />
        <span>{formatChipCount(metrics.inProgress)} In Progress</span>
      </Button>

      {/* Today / Weekly Visits: Primary Blue (#3B5BDB) */}
      <Button
        type="button"
        variant={statusFilter === null && !isAnyFilterActive ? 'default' : 'outline'}
        size="sm"
        onClick={() => setStatusFilter(null)}
        className={cn(
          'min-h-[44px] gap-2 whitespace-nowrap',
          statusFilter === null && !isAnyFilterActive
            ? 'bg-[#3B5BDB] text-white border-[#3B5BDB] hover:bg-[#3B5BDB]/90'
            : 'text-[#3B5BDB] border-[#3B5BDB]/40 hover:bg-[#3B5BDB]/10 hover:text-[#3B5BDB]'
        )}
        title="Click to view all visits"
        data-testid="kpi-weekly"
      >
        <CalendarIcon className="h-3.5 w-3.5" />
        <span>{isLoading ? '—' : metrics.weekly} Visits This Week</span>
      </Button>

      {/* Completed: Green Token (#D3F9D8 bg / #2F9E44 text) */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          setStatusFilter((prev) => (prev === 'COMPLETED' ? null : 'COMPLETED'))
        }
        className={cn(
          'min-h-[44px] gap-2 whitespace-nowrap bg-[#D3F9D8] text-[#2F9E44] border-[#2F9E44]/30 hover:bg-[#D3F9D8]/90 hover:text-[#2F9E44]',
          statusFilter === 'COMPLETED' && 'ring-2 ring-[#2F9E44]/50 font-semibold'
        )}
        title="Filter: Completed visits"
        data-testid="kpi-completed"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-[#2F9E44]" />
        <span>{formatChipCount(metrics.completed)} Completed</span>
      </Button>

      {/* Needs Review: Purple Token */}
      <Button
        type="button"
        variant={statusFilter === 'NEEDS_REVIEW' ? 'default' : 'outline'}
        size="sm"
        onClick={() =>
          setStatusFilter((prev) => (prev === 'NEEDS_REVIEW' ? null : 'NEEDS_REVIEW'))
        }
        className="min-h-[44px] gap-2 whitespace-nowrap"
        title="Filter: Needs Review visits"
        data-testid="kpi-needs-review"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-purple-500" />
        <span>{formatChipCount(metrics.needsReview)} Needs Review</span>
      </Button>

      {/* Cancelled Token (if any) */}
      {metrics.cancelled > 0 && (
        <Button
          type="button"
          variant={statusFilter === 'CANCELLED' ? 'default' : 'outline'}
          size="sm"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'CANCELLED' ? null : 'CANCELLED'))
          }
          className="min-h-[44px] gap-2 whitespace-nowrap"
          title="Filter: Cancelled visits"
          data-testid="kpi-cancelled"
        >
          <div className="w-2.5 h-2.5 rounded-full bg-muted-foreground opacity-60" />
          <span>{formatChipCount(metrics.cancelled)} Cancelled</span>
        </Button>
      )}

      {/* "Show all" — only shown while the caregiver default filter is
          active; clears just the caregiver filter (distinct from
          "Clear filters", which also resets status/client). */}
      {isDefaultedToSelf && (
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={handleShowAllCaregivers}
          className="min-h-[44px] px-2.5 py-1 text-xs font-semibold underline flex items-center gap-1"
          title="Show visits for all caregivers"
        >
          Show all
        </Button>
      )}

      {/* Clear filters button */}
      {isAnyFilterActive && (
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={handleClearAllFilters}
          className="min-h-[44px] px-2.5 py-1 text-xs font-semibold underline flex items-center gap-1"
        >
          Clear filters
        </Button>
      )}
    </div>
  );
};

export const CalendarView: React.FC = () => {
  const { user } = useAuth();
  const { caregiverId: myCaregiverId } = useMyCaregiverId();
  const navigate = useNavigate();
  const visitApi = useVisitApi();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // State for visit selection and quick actions
  const [selectedVisitForAction, setSelectedVisitForAction] = useState<Visit | null>(null);

  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<View>('week');
  const [showAvailability, setShowAvailability] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [isMobileFilterDrawerOpen, setIsMobileFilterDrawerOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'grid' | 'caregivers'>('grid');
  const [reassignVisit, setReassignVisit] = useState<Visit | null>(null);

  // Status and Caregiver filter chips (interactive KPI row)
  const [statusFilter, setStatusFilter] = useState<string | null>(() =>
    searchParams.get('filter') === 'invalid-caregiver' ? 'INVALID_CAREGIVER' : null
  );
  const [selectedCaregiverFilter, setSelectedCaregiverFilter] = useState<string | null>(null);

  const isCaregiverRole = user?.roles.some((role) =>
    ['CAREGIVER', 'NURSE_RN', 'NURSE_LPN', 'NURSE', 'CLINICAL'].includes(role)
  ) ?? false;

  // Whether a ?caregiver= URL param was present on first render. Captured
  // once so the caregiver-default effect below never fires after the user
  // (or an explicit URL) has taken an action — explicit params/actions are
  // always authoritative over the default.
  const [hadExplicitCaregiverParamOnMount] = useState(() => searchParams.get('caregiver') !== null);
  const [hasAppliedCaregiverDefault, setHasAppliedCaregiverDefault] = useState(() => {
    return isCaregiverRole && Boolean(myCaregiverId) && searchParams.get('caregiver') === null;
  });

  // Filters state with URL synchronization
  const [selectedCaregiverFilterIds, setSelectedCaregiverFilterIds] = useState<string[]>(() => {
    const param = searchParams.get('caregiver');
    if (param) return param.split(',').filter(Boolean);
    if (isCaregiverRole && myCaregiverId) return [myCaregiverId];
    return [];
  });

  const [selectedClientFilterIds, setSelectedClientFilterIds] = useState<string[]>(() => {
    const param = searchParams.get('client');
    return param ? param.split(',').filter(Boolean) : [];
  });

  const [selectedStatusFilterIds, setSelectedStatusFilterIds] = useState<string[]>(() => {
    const param = searchParams.get('status');
    return param ? param.split(',').filter(Boolean) : [];
  });

  // When myCaregiverId resolves asynchronously after mount, adjust state during render
  // (React official pattern: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes)
  const [prevMyCaregiverId, setPrevMyCaregiverId] = useState<string | undefined>(myCaregiverId);
  if (myCaregiverId !== prevMyCaregiverId) {
    setPrevMyCaregiverId(myCaregiverId);
    if (
      isCaregiverRole &&
      myCaregiverId &&
      !hadExplicitCaregiverParamOnMount &&
      !hasAppliedCaregiverDefault
    ) {
      setHasAppliedCaregiverDefault(true);
      setSelectedCaregiverFilterIds([myCaregiverId]);
    }
  }

  const isDefaultedToSelf =
    isCaregiverRole &&
    hasAppliedCaregiverDefault &&
    selectedCaregiverFilterIds.length === 1 &&
    selectedCaregiverFilterIds[0] === myCaregiverId;

  const handleShowAllCaregivers = useCallback(() => {
    setHasAppliedCaregiverDefault(true); // don't re-apply the default after an explicit "show all"
    setSelectedCaregiverFilterIds([]);
  }, []);

  // Sync state to URL search parameters
  useEffect(() => {
    const newParams = updateFilterSearchParams(
      searchParams,
      selectedCaregiverFilterIds,
      selectedClientFilterIds,
      selectedStatusFilterIds
    );
    setSearchParams(newParams, { replace: true });
  }, [selectedCaregiverFilterIds, selectedClientFilterIds, selectedStatusFilterIds, searchParams, setSearchParams]);

  const [selectedBranches] = useState<string[]>([]);
  const [isCreateVisitModalOpen, setIsCreateVisitModalOpen] = useState(false);
  const [isScheduleBackupsModalOpen, setIsScheduleBackupsModalOpen] = useState(false);
  const [isOnCallStaffModalOpen, setIsOnCallStaffModalOpen] = useState(false);
  const [createVisitSlotInfo, setCreateVisitSlotInfo] = useState<SlotInfo | null>(null);

  // Week view UX controls
  const [densityMode, setDensityMode] = useState<DensityMode>(() => {
    const saved = localStorage.getItem('calendar-density');
    return (saved as DensityMode | null) ?? 'comfortable';
  });
  const [timeRange, setTimeRange] = useState<TimeRange>(() => {
    const saved = localStorage.getItem('calendar-time-range');
    return (saved as TimeRange | null) ?? 'full';
  });

  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem('calendar-density', densityMode);
  }, [densityMode]);

  useEffect(() => {
    localStorage.setItem('calendar-time-range', timeRange);
  }, [timeRange]);

  // Auto-scroll to current time on week view
  useEffect(() => {
    if (view !== 'week' || !calendarRef.current) {
      return;
    }

    const timer = setTimeout(() => {
      const now = new Date();
      const currentHour = now.getHours();
      const timeSlotHeight = densityMode === 'comfortable' ? 60 : 40;
      const { min } = TIME_RANGES[timeRange];
      const scrollTo = Math.max(0, (currentHour - min - 1) * timeSlotHeight);

      const scrollContainer = calendarRef.current?.querySelector('.rbc-time-content');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollTo;
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [view, timeRange, densityMode]);

  // Calculate date range for calendar based on current view
  const { startDate, endDate } = useMemo(() => {
    const start = moment(currentDate).startOf(view === 'month' ? 'month' : 'week').toDate();
    const end = moment(currentDate).endOf(view === 'month' ? 'month' : 'week').toDate();
    return { startDate: start, endDate: end };
  }, [currentDate, view]);

  // Fetch visits for calendar
  const branchIds = selectedBranches.length > 0 ? selectedBranches : undefined;
  const {
    data: visits = [],
    isLoading,
    refetch,
    isRefetching = false,
  } = useCalendarVisits(startDate, endDate, branchIds);

  // Fetch caregiver availability
  const {
    data: caregiverAvailability = [],
    isLoading: isLoadingAvailability,
  } = useCaregiverAvailability(currentDate, branchIds);

  // Fetch caregiver availability range (graceful fallback if 404/empty)
  const rangeStartStr = startDate.toISOString().split('T')[0]!;
  const rangeEndStr = endDate.toISOString().split('T')[0]!;
  const currentDateStr = currentDate.toISOString().split('T')[0]!;
  const { data: availabilityRangeData = [] } = useCaregiverAvailabilityRange(
    rangeStartStr,
    rangeEndStr,
    branchIds
  );
  const availabilityRangeMap = useMemo(
    () => buildAvailabilityRangeMap(availabilityRangeData),
    [availabilityRangeData]
  );

  // Fetch caregivers list for reassignment options
  const { data: caregiversData } = useCaregivers();
  const caregiversList = useMemo(() => {
    if (!caregiversData?.items) return [];
    return caregiversData.items;
  }, [caregiversData]);

  // Color map for caregivers
  const caregiverColorMap = useMemo(
    () => buildCaregiverColorMap(caregiverAvailability, visits),
    [visits, caregiverAvailability]
  );

  // Distinct caregivers list for filter bar and availability rail
  const allCaregivers = useMemo(
    () => buildAllCaregiversList(caregiverAvailability, visits, caregiverColorMap),
    [caregiverAvailability, visits, caregiverColorMap]
  );

  // Distinct clients list for filter bar
  const allClients = useMemo(() => buildDistinctClients(visits), [visits]);

  // Compute key metrics and weekly visit count from the same visits array
  const metrics = useMemo(() => {
    const counts = computeVisitMetrics(visits);
    const weekly = computeWeeklyVisits(visits, currentDate);
    const isConsistent = counts.total === visits.length;
    return {
      ...counts,
      weekly,
      isConsistent,
    };
  }, [visits, currentDate]);

  // Calculate days with visits for mini calendar and mobile date strip
  const daysWithVisits = useMemo(() => {
    const days = new Set<string>();
    for (const visit of visits) {
      days.add(toDateKey(visit.scheduledDate));
    }
    return days;
  }, [visits]);

  const invalidCaregiverCount = useMemo(
    () => visits.filter(hasInvalidCaregiverRecord).length,
    [visits]
  );

  // Filter visits based on active KPI chips, filter bar, and search
  const filteredVisits = useMemo(() => {
    return filterCalendarVisits(
      visits,
      statusFilter,
      selectedStatusFilterIds,
      selectedCaregiverFilter,
      selectedCaregiverFilterIds,
      selectedClientFilterIds
    );
  }, [
    visits,
    statusFilter,
    selectedStatusFilterIds,
    selectedCaregiverFilter,
    selectedCaregiverFilterIds,
    selectedClientFilterIds,
  ]);

  // Convert visits to calendar events with consistent status color tokens
  const events: CalendarEvent[] = useMemo(() => {
    return mapVisitsToEvents(filteredVisits, caregiverColorMap);
  }, [filteredVisits, caregiverColorMap]);

  // Check conflicts and assign caregiver
  const checkAndAssignCaregiver = useCaregiverAssignment(visitApi, queryClient, refetch);

  // Desktop Drag-and-drop handler
  const { handleEventDrop, handleEventResize } = useCalendarDragDrop(checkAndAssignCaregiver, refetch);

  const handleSelectEvent = useCallback((event: CalendarEvent) => {
    setSelectedVisitForAction(event.resource);
  }, []);

  const handleSelectSlot = useCallback((slotInfo: SlotInfo) => {
    setCreateVisitSlotInfo(slotInfo);
    setIsCreateVisitModalOpen(true);
  }, []);

  const eventStyleGetter = useCallback((event: CalendarEvent) => getEventStyle(event), []);

  const handleClearAllFilters = useCallback(() => {
    setStatusFilter(null);
    setSelectedCaregiverFilter(null);
    setSelectedCaregiverFilterIds([]);
    setSelectedClientFilterIds([]);
    setSelectedStatusFilterIds([]);
    if (searchParams.has('filter')) {
      const next = new URLSearchParams(searchParams);
      next.delete('filter');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const isAnyFilterActive =
    statusFilter !== null ||
    selectedCaregiverFilter !== null ||
    selectedCaregiverFilterIds.length > 0 ||
    selectedClientFilterIds.length > 0 ||
    selectedStatusFilterIds.length > 0;

  // 7-day strip days for mobile view
  const weekStripDays = useMemo(
    () => buildWeekStripDays(currentDate, daysWithVisits),
    [currentDate, daysWithVisits]
  );

  // Caregiver card items for CaregiverAvailabilityRail
  const caregiverCardItems = useMemo(() => {
    return allCaregivers.map((cg) => {
      const rangeItem = availabilityRangeMap.get(cg.id);
      const dayAvail = getDayAvailability(rangeItem, currentDateStr);
      return {
        id: cg.id,
        name: cg.name,
        color: cg.color,
        scheduledHours: cg.scheduledHours,
        visitCount: cg.visitCount,
        role: cg.role ?? 'Caregiver',
        availabilityWindow: formatDayAvailabilityWindow(dayAvail),
        isBlackout: Boolean(dayAvail?.isBlackout),
        bookedHours: rangeItem?.bookedHours,
        maxHoursPerWeek: rangeItem?.maxHoursPerWeek,
        overtimeRisk: rangeItem?.overtimeRisk,
        complianceStatus: rangeItem?.complianceStatus,
      };
    });
  }, [allCaregivers, availabilityRangeMap, currentDateStr]);

  const handleToggleCaregiverInAvailability = (caregiverId: string) => {
    if (selectedCaregiverFilterIds.includes(caregiverId)) {
      setSelectedCaregiverFilterIds(selectedCaregiverFilterIds.filter((id) => id !== caregiverId));
    } else {
      setSelectedCaregiverFilterIds([...selectedCaregiverFilterIds, caregiverId]);
    }
  };

  return (
    <div className="calendar-view-container h-full flex flex-col bg-gray-50 overflow-hidden">
      <style>{`
        .calendar-view-container button:focus-visible,
        .calendar-view-container a:focus-visible,
        .calendar-view-container input:focus-visible,
        .calendar-view-container select:focus-visible,
        .calendar-view-container textarea:focus-visible,
        .calendar-view-container [role="button"]:focus-visible,
        .calendar-view-container [tabindex="0"]:focus-visible,
        .calendar-view-container .rbc-event:focus-visible {
          outline: 2px solid #3B5BDB !important;
          outline-offset: 2px !important;
        }
      `}</style>
      {/* Top Navbar / Header */}
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex-shrink-0">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
              Scheduling Calendar
            </h1>
            <span className="text-gray-300 hidden md:inline">|</span>
            <span className="text-xs md:text-sm font-medium text-gray-500 hidden md:inline">
              Scheduling &gt; Calendar
            </span>
            {visits.length >= 500 && (
              <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800">
                <Zap className="h-3 w-3" />
                500+ Visits (Optimized)
              </Badge>
            )}
          </div>

          {/* Action buttons (Min 44px touch targets) */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Primary CTA: Schedule New Individual Visit */}
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                setCreateVisitSlotInfo(null);
                setIsCreateVisitModalOpen(true);
              }}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              data-testid="calendar-create-visit-btn"
            >
              <Plus className="h-4 w-4" />
              <span>Schedule Visit</span>
            </Button>

            {/* Toggle Left Rail (Mini Calendar & Filters) */}
            <Button
              variant={showSidebar ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowSidebar((prev) => !prev)}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              aria-label="Toggle mini calendar and filters"
            >
              <PanelLeft className="h-4 w-4 text-blue-600" />
              <span className="hidden sm:inline">Mini Calendar & Filters</span>
              <span className="sm:hidden">Filters</span>
            </Button>

            {/* Single Source of Truth: Legend Popover Toggle */}
            <CalendarLegendPopover />

            {/* Availability Panel Toggle Button */}
            <Button
              variant={showAvailability ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowAvailability((prev) => !prev)}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              aria-label="Toggle caregiver availability"
            >
              <List className="h-4 w-4 text-gray-600" />
              <span className="hidden md:inline">Availability</span>
            </Button>

            {/* Weekly Schedule Snapshots (Offline Resilience) */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsScheduleBackupsModalOpen(true)}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              aria-label="Schedule snapshots"
              data-testid="calendar-schedule-backups-btn"
            >
              <HardDriveDownload className="h-4 w-4 text-blue-600" />
              <span className="hidden md:inline">Schedule Snapshots</span>
            </Button>

            {/* On-Call Staff Roster */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsOnCallStaffModalOpen(true)}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              aria-label="On-call staff"
              data-testid="calendar-on-call-staff-btn"
            >
              <PhoneCall className="h-4 w-4 text-emerald-600" />
              <span className="hidden md:inline">On-Call Staff</span>
            </Button>

            {/* Refresh Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void refetch();
              }}
              disabled={isLoading || isRefetching}
              className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
              aria-label="Refresh calendar"
            >
              {(isLoading || isRefetching) && (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-700"></div>
              )}
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        </div>

        {/* Row 2: Compact KPI Row with Consistent Color Tokens (Wraps on Mobile) */}
        <CalendarKpiRow
          metrics={metrics}
          isLoading={isLoading}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          isAnyFilterActive={isAnyFilterActive}
          isDefaultedToSelf={isDefaultedToSelf}
          handleShowAllCaregivers={handleShowAllCaregivers}
          handleClearAllFilters={handleClearAllFilters}
        />
      </header>

      {invalidCaregiverCount > 0 && (
        <div
          role="alert"
          data-testid="invalid-caregiver-banner"
          className="bg-red-50 border-b border-red-200 px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap text-sm text-red-900 flex-shrink-0"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0" />
            <span>
              <strong>{invalidCaregiverCount}</strong>{' '}
              {invalidCaregiverCount === 1 ? 'visit has' : 'visits have'} invalid caregiver records — these will fail EVV submission
            </span>
          </div>
          {statusFilter === 'INVALID_CAREGIVER' ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              data-testid="clear-invalid-caregiver-filter"
              onClick={() => {
                setStatusFilter(null);
                const next = new URLSearchParams(searchParams);
                next.delete('filter');
                setSearchParams(next, { replace: true });
              }}
              className="h-auto p-0 text-xs font-semibold text-red-800 underline hover:text-red-950"
            >
              Show all visits
            </Button>
          ) : (
            <a
              href="?filter=invalid-caregiver"
              data-testid="view-invalid-caregiver-visits-link"
              onClick={(e) => {
                e.preventDefault();
                setStatusFilter('INVALID_CAREGIVER');
                const next = new URLSearchParams(searchParams);
                next.set('filter', 'invalid-caregiver');
                setSearchParams(next, { replace: true });
              }}
              className="text-xs font-semibold text-red-800 underline hover:text-red-950"
            >
              View flagged visits
            </a>
          )}
        </div>
      )}

      {/* Subheader Toolbar: View Switcher, Date Navigation, and Filters */}
      <div className="bg-white border-b border-gray-200 px-4 py-2.5 flex-shrink-0">
        {/* Mobile Tab bar (< 768px) */}
        <div className="flex md:hidden items-center border-b border-border mb-2">
          <Button
            type="button"
            variant={mobileTab === 'grid' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setMobileTab('grid')}
            className={`flex-1 rounded-none border-b-2 ${
              mobileTab === 'grid'
                ? 'border-primary text-primary font-bold'
                : 'border-transparent text-muted-foreground'
            }`}
          >
            Schedule Grid*
          </Button>
          <Button
            type="button"
            variant={mobileTab === 'caregivers' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setMobileTab('caregivers')}
            className={`flex-1 rounded-none border-b-2 ${
              mobileTab === 'caregivers'
                ? 'border-primary text-primary font-bold'
                : 'border-transparent text-muted-foreground'
            }`}
          >
            Caregivers ({allCaregivers.length})
          </Button>
        </div>

        {/* Date navigation and View switches */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {/* Prev / Next / Title */}
            <div className="flex items-center bg-muted/50 rounded-lg p-0.5 border border-border">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  const unit = getCalendarNavUnit(view);
                  setCurrentDate(moment(currentDate).subtract(1, unit).toDate());
                }}
                className="min-h-[44px] min-w-[44px]"
                aria-label="Previous period"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCurrentDate(new Date())}
                className="min-h-[44px] px-3 font-semibold"
                aria-label="Jump to today"
              >
                Today
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  const unit = getCalendarNavUnit(view);
                  setCurrentDate(moment(currentDate).add(1, unit).toDate());
                }}
                className="min-h-[44px] min-w-[44px]"
                aria-label="Next period"
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>

            <span className="text-sm sm:text-base font-bold text-foreground ml-1">
              {getCalendarPeriodTitle(view, currentDate)}
            </span>
          </div>

          {/* Segmented Control for Views + Density / Time Range (desktop) */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div
              role="group"
              aria-label="Calendar view selector"
              className="inline-flex bg-muted p-1 rounded-lg border border-border"
            >
              <Button
                type="button"
                variant={view === 'day' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setView('day')}
                className="min-h-[44px] px-4 font-semibold"
                data-testid="view-day"
              >
                Day
              </Button>
              <Button
                type="button"
                variant={view === 'week' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setView('week')}
                className="min-h-[44px] px-4 font-semibold"
                data-testid="view-week"
              >
                Week
              </Button>
              <Button
                type="button"
                variant={view === 'month' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setView('month')}
                className="min-h-[44px] px-4 font-semibold"
                data-testid="view-month"
              >
                Month
              </Button>
            </div>

            {/* Density & Time range controls */}
            {(view === 'week' || view === 'day') && (
              <div className="hidden lg:flex items-center gap-2 border-l border-border pl-3">
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <ZoomOut className="w-3.5 h-3.5" />
                  <Select
                    value={densityMode}
                    onValueChange={(val) => setDensityMode(val as DensityMode)}
                  >
                    <SelectTrigger className="text-xs min-h-[44px] h-9 w-[130px]" title="Density Mode">
                      <SelectValue placeholder="Density" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="comfortable">Comfortable</SelectItem>
                      <SelectItem value="compact">Compact</SelectItem>
                      <SelectItem value="ultra-compact">Ultra-Compact</SelectItem>
                    </SelectContent>
                  </Select>
                  <ZoomIn className="w-3.5 h-3.5" />
                </div>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="w-3.5 h-3.5" />
                  <Select
                    value={timeRange}
                    onValueChange={(val) => setTimeRange(val as TimeRange)}
                  >
                    <SelectTrigger className="text-xs min-h-[44px] h-9 w-[160px]" title="Time Range">
                      <SelectValue placeholder="Time Range" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="business">Business (8am-6pm)</SelectItem>
                      <SelectItem value="full">Full Day (6am-10pm)</SelectItem>
                      <SelectItem value="extended">Extended (5am-11pm)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {/* Mobile Filter Button (< 768px) */}
            <div className="flex md:hidden items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsMobileFilterDrawerOpen(true)}
                className="gap-1.5 min-h-[44px]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Row 4 (Mobile Only): 7-Day Quick Date Strip */}
        <div className="md:hidden pt-2 border-t border-border">
          <div className="grid grid-cols-7 gap-1 w-full">
            {weekStripDays.map((dayItem) => (
              <Button
                key={dayItem.key}
                type="button"
                variant={getStripButtonVariant(dayItem.isSelected, dayItem.isToday)}
                size="sm"
                onClick={() => {
                  setCurrentDate(dayItem.date.toDate());
                  setView('day');
                }}
                className="min-h-[44px] py-1 px-1 h-auto flex flex-col items-center justify-center rounded-lg"
                aria-label={`Select date ${dayItem.date.format('MMM D')}`}
              >
                <span className="text-[10px] uppercase tracking-wider opacity-80">
                  {dayItem.dayName}
                </span>
                <span className="text-sm font-semibold">{dayItem.dayNum}</span>
                {dayItem.hasVisits && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                      dayItem.isSelected ? 'bg-primary-foreground' : 'bg-primary'
                    }`}
                  />
                )}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Desktop Filter Bar */}
      <div className="hidden md:block px-4 pt-3 flex-shrink-0">
        <CalendarFilterBar
          allCaregivers={allCaregivers}
          allClients={allClients}
          selectedCaregivers={selectedCaregiverFilterIds}
          onCaregiversChange={setSelectedCaregiverFilterIds}
          selectedClients={selectedClientFilterIds}
          onClientsChange={setSelectedClientFilterIds}
          selectedStatuses={selectedStatusFilterIds}
          onStatusesChange={setSelectedStatusFilterIds}
          onClearAll={handleClearAllFilters}
        />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden min-h-0 w-full relative">
        {/* Mobile View Content */}
        <div className="md:hidden flex-1 flex flex-col overflow-y-auto p-4">
          {mobileTab === 'grid' ? (
            <MobileAgendaView
              currentDate={currentDate}
              visits={filteredVisits}
              caregiverColorMap={caregiverColorMap}
              onSelectVisit={(visit) => {
                setSelectedVisitForAction(visit);
              }}
              onReassignVisit={(visit) => setReassignVisit(visit)}
            />
          ) : (
            <div className="space-y-3">
              {allCaregivers.map((cg) => (
                <div
                  key={cg.id}
                  onClick={() => handleToggleCaregiverInAvailability(cg.id)}
                  className={`p-3 bg-white rounded-lg border transition-all cursor-pointer ${
                    selectedCaregiverFilterIds.includes(cg.id)
                      ? 'border-blue-600 ring-2 ring-blue-100'
                      : 'border-gray-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-sm text-gray-900">{cg.name}</span>
                    <span className="text-xs text-gray-500">{cg.scheduledHours.toFixed(1)}h</span>
                  </div>
                  <div className="text-xs text-gray-500">{cg.visitCount} visits scheduled</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Desktop 3-Zone Layout */}
        <div className="hidden md:flex flex-1 min-h-0 w-full overflow-hidden">
          {/* Left Zone: Mini Calendar & Filters (~280px, Collapsible) */}
          {showSidebar ? (
            <aside
              className="w-72 lg:w-80 flex-shrink-0 bg-white border-r border-gray-200 p-4 overflow-y-auto flex flex-col justify-between space-y-4 shadow-sm"
              data-testid="desktop-sidebar"
            >
              <div>
                <div className="flex items-center justify-between pb-2 mb-2 border-b">
                  <span className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-blue-600" />
                    Mini Calendar & Filters
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setShowSidebar(false)}
                    aria-label="Collapse sidebar"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <MiniCalendar
                  currentDate={currentDate}
                  daysWithVisits={daysWithVisits}
                  onDateSelect={(date) => {
                    setCurrentDate(date);
                    setView('day');
                  }}
                  onMonthChange={setCurrentDate}
                />

                {/* Filter by Caregiver in sidebar */}
                <div className="pt-3">
                  <Label htmlFor="sidebar-caregiver-filter" className="block text-xs font-semibold text-foreground mb-1.5">
                    Filter by Caregiver
                  </Label>
                  <Select
                    value={selectedCaregiverFilter ?? 'ALL'}
                    onValueChange={(val) => setSelectedCaregiverFilter(val === 'ALL' ? null : val)}
                  >
                    <SelectTrigger id="sidebar-caregiver-filter" className="w-full text-xs min-h-[44px]">
                      <SelectValue placeholder="All Caregivers" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Caregivers</SelectItem>
                      {caregiversList.map((cg) => (
                        <SelectItem key={cg.id} value={cg.id}>
                          {cg.firstName} {cg.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="pt-3 border-t border-border">
                <VisitStatusLegend compact={false} />
              </div>
            </aside>
          ) : (
            <div className="flex flex-col items-center py-2 px-1 border-r border-border bg-muted/30">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowSidebar(true)}
                className="min-h-[44px] min-w-[32px] p-1 text-xs"
                title="Expand Left Rail"
                aria-label="Expand Left Rail"
              >
                &gt;
              </Button>
            </div>
          )}

          {/* Center Zone: Schedule Grid */}
          <main className="flex-1 min-w-0 h-full p-4 overflow-auto bg-muted/30 flex flex-col">
            {!isLoading && filteredVisits.length === 0 ? (
              <div className="bg-card text-card-foreground rounded-xl border border-border p-8 text-center my-auto max-w-lg mx-auto shadow-sm">
                <CalendarDays className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                <h3 className="text-base font-bold text-foreground mb-1">
                  No visits match these filters
                </h3>
                <p className="text-sm text-muted-foreground mb-4">
                  No visits found for the selected caregiver, client, or status combination.
                </p>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handleClearAllFilters}
                  className="min-h-[44px]"
                >
                  Clear all filters
                </Button>
              </div>
            ) : (
              <div
                ref={calendarRef}
                className={`bg-white rounded-xl border border-gray-200 shadow-xs h-full p-3.5 calendar-${densityMode}`}
                style={{
                  ['--event-min-height' as string]: `${DENSITY_CONFIG[densityMode].minEventHeight}px`,
                }}
              >
                <DragAndDropCalendar
                  localizer={localizer}
                  events={events}
                  view={view}
                  onView={setView}
                  date={currentDate}
                  onNavigate={setCurrentDate}
                  onEventDrop={(args) => {
                    void handleEventDrop(args);
                  }}
                  onEventResize={(args) => {
                    void handleEventResize(args);
                  }}
                  onSelectEvent={handleSelectEvent}
                  onSelectSlot={handleSelectSlot}
                  eventPropGetter={eventStyleGetter}
                  selectable
                  resizable
                  draggableAccessor={(_event) => {
                    return (
                      user?.roles.some((role) =>
                        ['COORDINATOR', 'ORG_ADMIN', 'SUPER_ADMIN'].includes(role)
                      ) ?? false
                    );
                  }}
                  style={{ height: '100%' }}
                  step={DENSITY_CONFIG[densityMode].step}
                  timeslots={DENSITY_CONFIG[densityMode].timeslots}
                  defaultView="week"
                  views={['month', 'week', 'day']}
                  toolbar={false}
                  min={new Date(2025, 0, 1, TIME_RANGES[timeRange].min, 0)}
                  max={new Date(2025, 0, 1, TIME_RANGES[timeRange].max, 0)}
                  messages={{
                    next: 'Next',
                    previous: 'Previous',
                    today: 'Today',
                    month: 'Month',
                    week: 'Week',
                    day: 'Day',
                  }}
                  components={{
                    event: (props) => (
                      <CustomEvent
                        {...props}
                        densityMode={densityMode}
                        caregiverColorMap={caregiverColorMap}
                      />
                    ),
                  }}
                />
              </div>
            )}
          </main>

          {/* Right Zone: Caregiver Availability Rail */}
          <CaregiverAvailabilityRail
            isOpen={showAvailability}
            onClose={() => setShowAvailability(false)}
            caregivers={caregiverCardItems}
            selectedCaregiverIds={selectedCaregiverFilterIds}
            onToggleCaregiver={handleToggleCaregiverInAvailability}
            onAssignVisitToCaregiver={(visitId, caregiverId) => {
              void checkAndAssignCaregiver(visitId, caregiverId);
            }}
            isLoading={isLoadingAvailability}
          />
        </div>
      </div>

      {/* Mobile Bottom-sheet Filter Drawer */}
      <MobileFilterDrawer
        isOpen={isMobileFilterDrawerOpen}
        onClose={() => setIsMobileFilterDrawerOpen(false)}
        allCaregivers={allCaregivers}
        allClients={allClients}
        selectedCaregivers={selectedCaregiverFilterIds}
        onCaregiversChange={setSelectedCaregiverFilterIds}
        selectedClients={selectedClientFilterIds}
        onClientsChange={setSelectedClientFilterIds}
        selectedStatuses={selectedStatusFilterIds}
        onStatusesChange={setSelectedStatusFilterIds}
        onReset={handleClearAllFilters}
      />

      {/* Mobile Tap-to-reassign modal */}
      <ReassignVisitModal
        isOpen={reassignVisit !== null}
        onClose={() => setReassignVisit(null)}
        visit={reassignVisit}
        caregivers={allCaregivers}
        onAssignCaregiver={checkAndAssignCaregiver}
      />

      {/* Tap-to-Reassign / Quick Action Modal (data-testid="visit-action-modal") */}
      {selectedVisitForAction && (
        <CalendarVisitActionModal
          visit={selectedVisitForAction}
          caregiversList={caregiversList}
          onClose={() => setSelectedVisitForAction(null)}
          onAssignCaregiver={checkAndAssignCaregiver}
          onViewDetails={(id) => {
            Promise.resolve(navigate(`/visits/${id}`)).catch(() => {});
          }}
        />
      )}

      {/* Create Visit Modal */}
      <CreateVisitModal
        isOpen={isCreateVisitModalOpen}
        onClose={() => {
          setIsCreateVisitModalOpen(false);
          setCreateVisitSlotInfo(null);
        }}
        onSuccess={() => {
          void refetch();
        }}
        preSelectedDate={
          createVisitSlotInfo ? moment(createVisitSlotInfo.start).format('YYYY-MM-DD') : undefined
        }
        preSelectedStartTime={
          createVisitSlotInfo ? moment(createVisitSlotInfo.start).format('HH:mm') : undefined
        }
        preSelectedEndTime={
          createVisitSlotInfo ? moment(createVisitSlotInfo.end).format('HH:mm') : undefined
        }
      />

      {/* Weekly Schedule Backups Modal */}
      {isScheduleBackupsModalOpen && (
        <React.Suspense fallback={null}>
          <ScheduleBackupsModal
            isOpen={isScheduleBackupsModalOpen}
            onClose={() => setIsScheduleBackupsModalOpen(false)}
            defaultWeekDate={moment(currentDate).format('YYYY-MM-DD')}
          />
        </React.Suspense>
      )}

      {/* On-Call Staff Modal */}
      {isOnCallStaffModalOpen && (
        <React.Suspense fallback={null}>
          <OnCallStaffModal
            isOpen={isOnCallStaffModalOpen}
            onClose={() => setIsOnCallStaffModalOpen(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
};
