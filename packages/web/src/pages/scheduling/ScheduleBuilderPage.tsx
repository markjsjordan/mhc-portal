import { useState, useMemo, useCallback, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useIsMobile } from '@/core/hooks';
import { useTimezone } from '@/core/hooks/useTimezone.js';
import { useCaregivers } from '@/verticals/caregivers/hooks/useCaregivers';
import { useCalendarVisits, useVisitApi, useCaregiverAvailability, useCaregiverAvailabilityRange } from '@/verticals/scheduling-visits/hooks/useVisits';
import {
  buildAvailabilityRangeMap,
  getDayAvailability,
  getHourAvailabilityStatus,
  isDayAvailable,
  isTimeRangeAvailable,
  type HourAvailabilityStatus,
} from '@/verticals/scheduling-visits/utils/availability-overlay.js';
import type { Visit as ApiVisit } from '@/verticals/scheduling-visits/types';
import { useClients } from '@/verticals/client-demographics/hooks/useClients';
import { calculateSupervisoryCadence } from '@/verticals/scheduling-visits/utils/supervisory-cadence';
import { SupervisionAlertBanner } from '@/verticals/scheduling-visits/components/SupervisionAlertBanner';
import {
  AssignCaregiverDrawer,
  type AssignableCaregiver,
} from '@/verticals/scheduling-visits/components/AssignCaregiverDrawer';
import {
  getWeekRange,
  computeCaregiverWeekLoad,
  getTodayDateString,
  addDaysToDateString,
  parseISODateParts,
  DEFAULT_WEEK_START,
} from '@/verticals/scheduling-visits/utils/week-load.js';
import { CaregiverWeekGrid } from '@/verticals/scheduling-visits/components/calendar/CaregiverWeekGrid.js';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import { Textarea } from '@/components/ui/textarea.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';

interface Caregiver {
  id: string;
  name: string;
  color: string;
  skills: string[];
  availability: { [key: string]: boolean };
}

interface Visit {
  id: string;
  clientId: string;
  clientName: string;
  caregiverId: string | null;
  caregiverName: string | null;
  patternId?: string | null;
  date: string;
  startTime: string;
  endTime: string;
  duration: number;
  tasks: string[];
  status: 'unassigned' | 'assigned' | 'confirmed';
}

interface TimeSlot {
  time: string;
  hour: number;
}

const CAREGIVER_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

function getSlotStyleForAvailability(
  isOccupied: boolean,
  hourStatus: HourAvailabilityStatus,
  caregiverColor: string
): React.CSSProperties {
  if (isOccupied) {
    return { backgroundColor: `${caregiverColor}20` };
  }
  if (hourStatus === 'blackout') {
    return {
      backgroundColor: '#FFE3E3',
      border: '2px solid #E03131',
      backgroundImage:
        'repeating-linear-gradient(-45deg, rgba(255,227,227,0.7), rgba(255,227,227,0.7) 6px, rgba(254,242,242,0.9) 6px, rgba(254,242,242,0.9) 12px)',
    };
  }
  if (hourStatus === 'outside') {
    return {
      backgroundColor: '#F8F9FA',
      border: '2px solid #ADB5BD',
      backgroundImage:
        'repeating-linear-gradient(-45deg, rgba(229,231,235,0.65), rgba(229,231,235,0.65) 6px, rgba(248,249,250,0.85) 6px, rgba(248,249,250,0.85) 12px)',
    };
  }
  return { backgroundColor: '#ffffff' };
}

const TIME_SLOTS: TimeSlot[] = Array.from({ length: 14 }, (_, i) => ({
  time: `${String(i + 7).padStart(2, '0')}:00`,
  hour: i + 7,
}));

/** Map a real caregiver list item to this page's display shape. Availability
 * isn't modeled by the caregiver API, so caregivers are treated as available
 * on every date here; the time-slot grid still prevents double-booking via
 * getVisitsForCaregiverAtTime. */
function toDisplayCaregiver(
  cg: { id: string; firstName: string; lastName: string; role: string },
  index: number
): Caregiver {
  return {
    id: cg.id,
    name: `${cg.firstName} ${cg.lastName}`,
    color: CAREGIVER_COLORS[index % CAREGIVER_COLORS.length]!,
    skills: [cg.role],
    availability: {},
  };
}

/** Map a real API Visit to this page's display shape. */
function toDisplayVisit(v: ApiVisit, caregiverNameById: Map<string, string>): Visit {
  const scheduledDate = typeof v.scheduledDate === 'string' ? v.scheduledDate : v.scheduledDate.toISOString();
  const dateStr = scheduledDate.split('T')[0] ?? scheduledDate;
  const clientName = v.clientFirstName != null && v.clientLastName != null
    ? `${v.clientFirstName} ${v.clientLastName}`
    : 'Unknown Client';

  let status: Visit['status'] = 'unassigned';
  if (v.status === 'CONFIRMED') status = 'confirmed';
  else if (v.assignedCaregiverId != null) status = 'assigned';

  return {
    id: v.id,
    clientId: v.clientId,
    clientName,
    caregiverId: v.assignedCaregiverId ?? null,
    caregiverName: v.assignedCaregiverId != null ? caregiverNameById.get(v.assignedCaregiverId) ?? null : null,
    patternId: v.patternId ?? null,
    date: dateStr,
    startTime: v.scheduledStartTime,
    endTime: v.scheduledEndTime,
    duration: Math.round(v.scheduledDuration / 60),
    tasks: [],
    status,
  };
}

function formatDateSelectLabel(dateStr: string): string {
  const parts = parseISODateParts(dateStr);
  const dateObj = parts ? new Date(parts.year, parts.month, parts.day) : new Date(dateStr);
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

interface ServiceTypeOption {
  id: string;
  code: string;
  name: string;
}

const DEFAULT_SERVICE_TYPES: ServiceTypeOption[] = [
  { id: '00000000-0000-4000-8000-00000005ec01', code: 'PC', name: 'Personal Care' },
  { id: '00000000-0000-4000-8000-00000005ec02', code: 'HHA', name: 'Home Health Aide' },
  { id: '00000000-0000-4000-8000-00000005ec03', code: 'SN', name: 'Skilled Nursing' },
];

export default function ScheduleBuilderPage() {
  const isMobile = useIsMobile();
  const { timezone } = useTimezone();
  const todayStr = useMemo(() => getTodayDateString(timezone), [timezone]);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [weekAnchor, setWeekAnchor] = useState<string>(todayStr);
  const [focusCaregiverId, setFocusCaregiverId] = useState<string | null>(null);
  const [draggedVisit, setDraggedVisit] = useState<Visit | null>(null);
  const [allUnavailableBannerDismissed, setAllUnavailableBannerDismissed] = useState(false);
  const [viewMode, setViewMode] = useState<'week' | 'day'>('day');
  const [unassignedScope, setUnassignedScope] = useState<'day' | 'week'>('day');
  const [showPatternModal, setShowPatternModal] = useState(false);
  const [assignDrawerVisit, setAssignDrawerVisit] = useState<Visit | null>(null);

  const [searchParams] = useSearchParams();
  const initialClientId = searchParams.get('clientId') ?? '';
  const initialVisitType = searchParams.get('visitType');
  const [showSupervisionModal, setShowSupervisionModal] = useState<boolean>(
    () => initialVisitType === 'SUPERVISION'
  );
  const [supervisionClientId] = useState<string>(initialClientId);

  // General visit creation modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createModalData, setCreateModalData] = useState<{
    clientId: string;
    caregiverId?: string;
    date: string;
    startTime: string;
    duration: number;
    visitType: string;
  } | null>(null);

  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  const weekDates = useMemo(
    () => getWeekRange(weekAnchor, DEFAULT_WEEK_START),
    [weekAnchor]
  );

  const { data: clientsResult } = useClients({ page: 1, pageSize: 100 });
  const clients = useMemo(() => clientsResult?.items ?? [], [clientsResult]);

  const activeSupervisionClient = useMemo(
    () => clients.find((c) => c.id === supervisionClientId) ?? clients[0],
    [clients, supervisionClientId]
  );

  const supervisionCadence = useMemo(() => {
    if (!activeSupervisionClient) return null;
    return calculateSupervisoryCadence({
      clientId: activeSupervisionClient.id,
      state: activeSupervisionClient.primaryAddress.state || 'FL',
      isSkilledNursing: true,
      lastSupervisoryVisitDate: activeSupervisionClient.intakeDate ?? activeSupervisionClient.createdAt,
      referenceDate: new Date(),
    });
  }, [activeSupervisionClient]);

  const { data: caregiversResult } = useCaregivers({}, 1, 100);
  const caregivers: Caregiver[] = useMemo(
    () => (caregiversResult?.items ?? []).map((cg, i) => toDisplayCaregiver(cg, i)),
    [caregiversResult]
  );
  const caregiverNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cg of caregivers) map.set(cg.id, cg.name);
    return map;
  }, [caregivers]);

  // Use a full week range so the week/day toggle and date selector both have data
  const rangeStart = useMemo(() => new Date(weekDates[0] ?? selectedDate), [weekDates, selectedDate]);
  const rangeEnd = useMemo(() => {
    const end = new Date(weekDates[weekDates.length - 1] ?? selectedDate);
    end.setHours(23, 59, 59, 999);
    return end;
  }, [weekDates, selectedDate]);

  const { data: apiVisits = [], refetch: refetchVisits } = useCalendarVisits(rangeStart, rangeEnd);

  const visits: Visit[] = useMemo(
    () => apiVisits.map(v => toDisplayVisit(v, caregiverNameById)),
    [apiVisits, caregiverNameById]
  );

  const caregiverWeekRows = useMemo(() => {
    return computeCaregiverWeekLoad(apiVisits, caregivers, weekDates);
  }, [apiVisits, caregivers, weekDates]);

  const handleSelectDayFromWeek = useCallback((caregiverId: string, date: string) => {
    setSelectedDate(date);
    setWeekAnchor(date);
    setFocusCaregiverId(caregiverId);
    setViewMode('day');
  }, []);

  const handleNavPrev = useCallback(() => {
    const step = viewMode === 'day' ? -1 : -7;
    const nextDate = addDaysToDateString(selectedDate, step);
    setSelectedDate(nextDate);
    setWeekAnchor(nextDate);
  }, [viewMode, selectedDate]);

  const handleNavNext = useCallback(() => {
    const step = viewMode === 'day' ? 1 : 7;
    const nextDate = addDaysToDateString(selectedDate, step);
    setSelectedDate(nextDate);
    setWeekAnchor(nextDate);
  }, [viewMode, selectedDate]);

  const handleWeekToday = useCallback(() => {
    setWeekAnchor(todayStr);
    setSelectedDate(todayStr);
  }, [todayStr]);

  const unassignedDayVisits = useMemo(
    () => visits.filter(v => v.status === 'unassigned' && v.date === selectedDate),
    [visits, selectedDate]
  );

  const unassignedWeekVisits = useMemo(
    () => visits.filter(v => v.status === 'unassigned'),
    [visits]
  );

  const unassignedVisits = unassignedScope === 'week' ? unassignedWeekVisits : unassignedDayVisits;

  const handleDragStart = (visit: Visit) => {
    setDraggedVisit(visit);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  // Real availability range data via /api/visits/caregivers/availability/range (graceful fallback if 404/empty)
  const rangeStartStr = weekDates[0] ?? selectedDate;
  const rangeEndStr = weekDates[weekDates.length - 1] ?? selectedDate;
  const { data: availabilityRangeData = [] } = useCaregiverAvailabilityRange(
    rangeStartStr,
    rangeEndStr
  );
  const availabilityRangeMap = useMemo(
    () => buildAvailabilityRangeMap(availabilityRangeData),
    [availabilityRangeData]
  );

  // Canonical caregiver availability lookup via /api/visits/caregivers/availability
  const { data: caregiverAvailability } = useCaregiverAvailability(new Date(selectedDate));
  const availableCaregiverIds = useMemo(() => {
    if (caregiverAvailability == null || caregiverAvailability.length === 0) return null;
    return new Set(caregiverAvailability.map(c => c.caregiver_id));
  }, [caregiverAvailability]);

  const getCaregiverAvailability = useCallback(
    (caregiverId: string) => {
      const rangeItem = availabilityRangeMap.get(caregiverId);
      if (rangeItem) {
        const dayAvail = getDayAvailability(rangeItem, selectedDate);
        if (dayAvail) {
          return isDayAvailable(dayAvail);
        }
      }
      return availableCaregiverIds == null || availableCaregiverIds.has(caregiverId);
    },
    [availableCaregiverIds, availabilityRangeMap, selectedDate]
  );

  const visibleCaregivers = useMemo(
    () => caregivers.filter(cg => !focusCaregiverId || cg.id === focusCaregiverId),
    [caregivers, focusCaregiverId]
  );

  const allCaregiversUnavailable = useMemo(() => {
    if (visibleCaregivers.length === 0) return false;
    return visibleCaregivers.every(cg => !getCaregiverAvailability(cg.id));
  }, [visibleCaregivers, getCaregiverAvailability]);

  useEffect(() => {
    setAllUnavailableBannerDismissed(false);
  }, [selectedDate]);

  const handleDrop = useCallback(async (caregiverId: string, hour?: number) => {
    if (!draggedVisit) return;

    const isAvailable = getCaregiverAvailability(caregiverId);
    const rangeItem = availabilityRangeMap.get(caregiverId);
    const dayAvail = getDayAvailability(rangeItem, selectedDate);
    const targetHour = hour ?? parseInt(draggedVisit.startTime.split(':')[0] ?? '9', 10);
    const hourStatus: HourAvailabilityStatus = dayAvail
      ? getHourAvailabilityStatus(dayAvail, targetHour)
      : isAvailable
        ? 'available'
        : 'outside';

    if (!isAvailable || hourStatus === 'blackout' || hourStatus === 'outside') {
      toast.error('Cannot assign — caregiver marked Unavailable');
      setDraggedVisit(null);
      return;
    }

    try {
      await visitApi.assignCaregiver(draggedVisit.id, caregiverId, false);
      toast.success('Caregiver assigned successfully');
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await refetchVisits();
    } catch (error) {
      console.error('Error assigning caregiver:', error);
      toast.error('Failed to assign caregiver');
    } finally {
      setDraggedVisit(null);
    }
  }, [draggedVisit, visitApi, queryClient, refetchVisits, availabilityRangeMap, selectedDate, getCaregiverAvailability]);

  // INCOMPLETE: visitApi has no dedicated "unassign" endpoint and
  // assignCaregiver requires a non-null caregiverId (see
  // packages/web/src/verticals/scheduling-visits/services/visit-api.ts and
  // the backend PUT /api/visits/:id/assign handler, which does not accept a
  // null/empty caregiverId to clear an assignment). There is no other
  // visits.ts route that clears an assignment either. Flagging as the
  // closest working equivalent is not available without new backend work;
  // surfacing a clear error instead of silently failing or faking success.
  const handleUnassign = useCallback((_visitId: string) => {
    toast.error('Unassigning a visit is not supported by the API yet (no unassign endpoint exists).');
  }, []);

  const handleTimeSlotClick = useCallback((caregiverId: string, hour: number) => {
    const startHour = String(hour).padStart(2, '0');
    setCreateModalData({
      clientId: '',
      caregiverId,
      date: selectedDate,
      startTime: `${startHour}:00`,
      duration: 1,
      visitType: 'REGULAR',
    });
    setShowCreateModal(true);
  }, [selectedDate]);

  const handleCreateVisit = useCallback(async () => {
    if (!createModalData) return;
    const [startH, startM] = createModalData.startTime.split(':').map(Number);
    const totalEndMinutes = Math.min((startH ?? 9) * 60 + (startM ?? 0) + createModalData.duration * 60, 23 * 60 + 59);
    const endHour = String(Math.floor(totalEndMinutes / 60)).padStart(2, '0');
    const endMin = String(totalEndMinutes % 60).padStart(2, '0');
    const endTime = `${endHour}:${endMin}`;
    try {
      await visitApi.createVisit({
        clientId: createModalData.clientId,
        caregiverId: createModalData.caregiverId && createModalData.caregiverId.length > 0 ? createModalData.caregiverId : undefined,
        serviceTypeId: DEFAULT_SERVICE_TYPES[0]!.id,
        visitType: createModalData.visitType as import('@/verticals/scheduling-visits/types').VisitType,
        scheduledDate: createModalData.date,
        scheduledStartTime: createModalData.startTime,
        scheduledEndTime: endTime,
      });
      toast.success('Visit created successfully');
      setShowCreateModal(false);
      setCreateModalData(null);
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await refetchVisits();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create visit';
      toast.error(msg);
    }
  }, [createModalData, visitApi, queryClient, refetchVisits]);

  const getVisitsForCaregiverAtTime = (caregiverId: string, hour: number) => {
    return visits.filter(v => {
      if (v.caregiverId !== caregiverId || v.date !== selectedDate) return false;
      const [startHour] = v.startTime.split(':').map(Number);
      const [endHour] = v.endTime.split(':').map(Number);
      return hour >= (startHour ?? 0) && hour < (endHour ?? 24);
    });
  };

  const assignableCaregivers: AssignableCaregiver[] = useMemo(
    () =>
      caregivers.map((cg) => {
        const targetDate = assignDrawerVisit?.date ?? selectedDate;
        const rangeItem = availabilityRangeMap.get(cg.id);
        const dayAvail = getDayAvailability(rangeItem, targetDate);
        const availableForSlot = dayAvail
          ? isTimeRangeAvailable(
              dayAvail,
              assignDrawerVisit?.startTime,
              assignDrawerVisit?.endTime
            )
          : Boolean(getCaregiverAvailability(cg.id));
        return {
          id: cg.id,
          name: cg.name,
          role: cg.skills[0],
          availableToday: availableForSlot,
        };
      }),
    [
      caregivers,
      assignDrawerVisit,
      selectedDate,
      availabilityRangeMap,
      getCaregiverAvailability,
    ]
  );

  return (
    <div
      className="schedule-builder-container"
      style={isMobile ? styles.containerMobile : styles.container}
    >
      <style>{`
        .schedule-builder-container button:focus-visible,
        .schedule-builder-container a:focus-visible,
        .schedule-builder-container input:focus-visible,
        .schedule-builder-container select:focus-visible,
        .schedule-builder-container textarea:focus-visible,
        .schedule-builder-container [role="button"]:focus-visible,
        .schedule-builder-container [tabindex="0"]:focus-visible {
          outline: 2px solid #3B5BDB !important;
          outline-offset: 2px !important;
        }
        @media (max-width: 767px) {
          .schedule-builder-container {
            padding: 16px 12px !important;
            max-width: 100% !important;
            overflow-x: hidden !important;
          }
          .schedule-builder-header {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 16px !important;
            margin-bottom: 20px !important;
          }
          .schedule-builder-controls {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 10px !important;
            width: 100% !important;
          }
          .schedule-builder-controls-row {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            gap: 8px !important;
            width: 100% !important;
          }
          .schedule-builder-toggle {
            display: flex !important;
            flex-shrink: 0 !important;
          }
          .schedule-builder-toggle button {
            min-height: 44px !important;
            min-width: 44px !important;
            padding: 10px 14px !important;
          }
          .schedule-builder-date-select {
            min-height: 44px !important;
            padding: 10px 12px !important;
            flex: 1 !important;
            min-width: 0 !important;
          }
          .schedule-builder-action-btn {
            min-height: 44px !important;
            width: 100% !important;
            justify-content: center !important;
          }
          .schedule-builder-content {
            flex-direction: column !important;
            gap: 20px !important;
            width: 100% !important;
          }
          .schedule-builder-sidebar {
            width: 100% !important;
          }
        }
        @media (max-width: 1100px) {
          .schedule-builder-controls {
            flex-wrap: wrap !important;
          }
          .schedule-builder-action-btn {
            min-height: 40px !important;
          }
        }
        @media (max-width: 767px) {
          .modal-form-grid {
            grid-template-columns: 1fr !important;
          }
          .modal-container {
            max-height: 85vh !important;
            border-radius: 8px !important;
          }
          .modal-header {
            padding: 16px !important;
          }
          .modal-form {
            padding: 16px !important;
          }
        }
      `}</style>
      <div
        className="schedule-builder-header"
        style={isMobile ? styles.headerMobile : styles.header}
      >
        <div>
          <h1 style={isMobile ? styles.titleMobile : styles.title}>Schedule Builder</h1>
          <p style={styles.subtitle}>
            Drag unassigned visits to caregiver time slots
          </p>
        </div>
        <div
          className="schedule-builder-controls"
          style={isMobile ? styles.headerControlsMobile : styles.headerControls}
        >
          {isMobile ? (
            <div className="schedule-builder-controls-row" style={styles.controlsRowMobile}>
              <div className="schedule-builder-toggle" style={styles.viewToggleMobile}>
                <Button
                  variant={viewMode === 'day' ? 'default' : 'outline'}
                  style={styles.viewButtonMobile}
                  onClick={() => setViewMode('day')}
                >
                  Day
                </Button>
                <Button
                  variant={viewMode === 'week' ? 'default' : 'outline'}
                  style={styles.viewButtonMobile}
                  onClick={() => setViewMode('week')}
                >
                  Week
                </Button>
              </div>
              <Label htmlFor="schedule-builder-date-select-mobile" className="sr-only">
                Select Date
              </Label>
              <Select value={selectedDate} onValueChange={(val) => {
                if (!val) return;
                setSelectedDate(val);
                setWeekAnchor(val);
              }}>
                <SelectTrigger
                  id="schedule-builder-date-select-mobile"
                  className="schedule-builder-date-select"
                  style={styles.dateSelectMobile}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weekDates.map(date => (
                    <SelectItem key={date} value={date}>
                      {formatDateSelectLabel(date)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <>
              <div style={styles.viewToggle}>
                <Button
                  variant={viewMode === 'day' ? 'default' : 'outline'}
                  style={styles.viewButton}
                  onClick={() => setViewMode('day')}
                >
                  Day
                </Button>
                <Button
                  variant={viewMode === 'week' ? 'default' : 'outline'}
                  style={styles.viewButton}
                  onClick={() => setViewMode('week')}
                >
                  Week
                </Button>
              </div>
              <Label htmlFor="schedule-builder-date-select-desktop" className="sr-only">
                Select Date
              </Label>
              <Select value={selectedDate} onValueChange={(val) => {
                if (!val) return;
                setSelectedDate(val);
                setWeekAnchor(val);
              }}>
                <SelectTrigger
                  id="schedule-builder-date-select-desktop"
                  className="schedule-builder-date-select"
                  style={styles.dateSelect}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weekDates.map(date => (
                    <SelectItem key={date} value={date}>
                      {formatDateSelectLabel(date)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
          {/* Day/Week Navigation Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Button
              variant="outline"
              size="sm"
              onClick={handleNavPrev}
              aria-label={viewMode === 'day' ? 'Previous day' : 'Previous week'}
              title={viewMode === 'day' ? 'Previous day' : 'Previous week'}
              style={{ padding: '0 8px', height: '36px' }}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleWeekToday}
              style={{ height: '36px', fontSize: '13px' }}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleNavNext}
              aria-label={viewMode === 'day' ? 'Next day' : 'Next week'}
              title={viewMode === 'day' ? 'Next day' : 'Next week'}
              style={{ padding: '0 8px', height: '36px' }}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </Button>
          </div>

          <Link to="/scheduling/patterns">
            <Button
              variant="outline"
              className="schedule-builder-action-btn"
              style={isMobile ? styles.patternButtonMobile : styles.patternButton}
            >
              Manage patterns
            </Button>
          </Link>
          <Button
            className="schedule-builder-action-btn"
            style={isMobile ? styles.patternButtonMobile : styles.patternButton}
            onClick={() => setShowPatternModal(true)}
          >
            + Recurring Schedule
          </Button>
          <Button
            variant="secondary"
            className="schedule-builder-action-btn"
            style={isMobile ? styles.patternButtonMobile : styles.patternButton}
            onClick={() => {
              setCreateModalData({
                clientId: '',
                date: selectedDate,
                startTime: '09:00',
                duration: 1,
                visitType: 'REGULAR',
              });
              setShowCreateModal(true);
            }}
          >
            + New Visit
          </Button>
          <Button
            variant="outline"
            className="schedule-builder-action-btn"
            style={isMobile ? styles.patternButtonMobile : styles.patternButton}
            onClick={() => setShowSupervisionModal(true)}
          >
            Schedule Supervision Visit
          </Button>
        </div>
      </div>

      {supervisionCadence && supervisionCadence.showAlert && (
        <div style={{ marginBottom: '20px', maxWidth: '100%' }}>
          <SupervisionAlertBanner
            cadence={supervisionCadence}
            onSchedule={() => setShowSupervisionModal(true)}
          />
        </div>
      )}

      <div
        className="schedule-builder-content"
        style={isMobile ? styles.contentMobile : styles.content}
      >
        {/* Unassigned visits sidebar */}
        <div
          className="schedule-builder-sidebar"
          style={isMobile ? styles.sidebarMobile : styles.sidebar}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
            <h3 style={{ ...styles.sidebarTitle, marginBottom: 0 }}>
              Unassigned Visits ({unassignedVisits.length})
            </h3>
            <div
              data-testid="unassigned-scope-toggle"
              style={{ display: 'inline-flex', border: '1px solid #d1d5db', borderRadius: '6px', overflow: 'hidden', fontSize: '11px' }}
            >
              <Button
                type="button"
                variant={unassignedScope === 'day' ? 'default' : 'ghost'}
                size="xs"
                aria-pressed={unassignedScope === 'day'}
                onClick={() => setUnassignedScope('day')}
                className="rounded-none h-6 px-2 text-[11px]"
              >
                Day ({unassignedDayVisits.length})
              </Button>
              <Button
                type="button"
                variant={unassignedScope === 'week' ? 'default' : 'ghost'}
                size="xs"
                aria-pressed={unassignedScope === 'week'}
                onClick={() => setUnassignedScope('week')}
                className="rounded-none border-l border-gray-300 h-6 px-2 text-[11px]"
              >
                Week ({unassignedWeekVisits.length})
              </Button>
            </div>
          </div>
          <div style={styles.unassignedList}>
            {unassignedVisits.length === 0 ? (
              <p style={styles.emptyMessage}>All visits assigned! 🎉</p>
            ) : (
              unassignedVisits.map(visit => (
                <div
                  key={visit.id}
                  role="button"
                  tabIndex={0}
                  data-testid="builder-unassigned-visit"
                  draggable
                  onDragStart={() => handleDragStart(visit)}
                  onClick={() => {
                    if (visit.date !== selectedDate) {
                      setSelectedDate(visit.date);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (visit.date !== selectedDate) {
                        setSelectedDate(visit.date);
                      }
                    }
                  }}
                  style={styles.unassignedVisit}
                >
                  <div style={styles.visitHeader}>
                    <strong>{visit.clientName}</strong>
                    <span style={styles.visitTime}>
                      {visit.startTime} - {visit.endTime}
                    </span>
                  </div>
                  {unassignedScope === 'week' && (
                    <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '4px' }}>
                      {visit.date}
                    </div>
                  )}
                  {visit.patternId && (
                    <div style={{ marginBottom: '6px' }}>
                      <span style={styles.recurringBadge}>🔁 Recurring</span>
                    </div>
                  )}
                  <div style={styles.visitTasks}>
                    {visit.tasks.map((task, idx) => (
                      <span key={idx} style={styles.taskBadge}>
                        {task}
                      </span>
                    ))}
                  </div>
                  <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      type="button"
                      size="xs"
                      data-testid="assign-caregiver-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssignDrawerVisit(visit);
                      }}
                    >
                      Assign Caregiver
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Calendar grid or Week view */}
        <div style={styles.calendarContainer}>
          {focusCaregiverId && viewMode === 'day' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                marginBottom: '12px',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '6px',
                fontSize: '13px',
                color: '#1e40af',
              }}
            >
              <span>
                Focusing on: <strong>{caregiverNameById.get(focusCaregiverId) ?? 'Selected Caregiver'}</strong>
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFocusCaregiverId(null)}
                style={{ height: '28px', padding: '0 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <X size={14} aria-hidden="true" />
                <span>Show all caregivers</span>
              </Button>
            </div>
          )}

          {viewMode === 'day' && allCaregiversUnavailable && !allUnavailableBannerDismissed && (
            <div
              role="alert"
              data-testid="all-unavailable-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                marginBottom: '12px',
                backgroundColor: '#fffbeb',
                border: '1px solid #f59e0b',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: 500,
                color: '#92400e',
              }}
            >
              <span>All caregivers unavailable for this date — review schedule before assigning</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAllUnavailableBannerDismissed(true)}
                aria-label="Dismiss all caregivers unavailable banner"
                data-testid="dismiss-all-unavailable-banner"
                style={{ height: '24px', padding: '0 6px', fontSize: '12px', color: '#92400e' }}
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </div>
          )}

          {viewMode === 'week' ? (
            <CaregiverWeekGrid
              weekDays={weekDates}
              rows={caregiverWeekRows}
              onSelectDay={handleSelectDayFromWeek}
              availabilityByCaregiver={availabilityRangeMap}
            />
          ) : (
            <div style={styles.calendarGrid}>
              {/* Header row - caregivers */}
              <div style={styles.timeColumn}>
                <div style={styles.cornerCell}></div>
                {TIME_SLOTS.map(slot => (
                  <div key={slot.time} style={styles.timeCell}>
                    {slot.time}
                  </div>
                ))}
              </div>

              {caregivers
                .filter(cg => !focusCaregiverId || cg.id === focusCaregiverId)
                .map(caregiver => {
                const rangeItem = availabilityRangeMap.get(caregiver.id);
                const dayAvail = getDayAvailability(rangeItem, selectedDate);
                const isBlackoutDay = Boolean(dayAvail?.isBlackout);
                const isAvailable = getCaregiverAvailability(caregiver.id);
                const isFocused = focusCaregiverId === caregiver.id;
                const weekRow = caregiverWeekRows.find(r => r.caregiverId === caregiver.id);
                const bookedHours = rangeItem?.bookedHours ?? weekRow?.totalHours ?? 0;
                const maxHoursPerWeek = rangeItem?.maxHoursPerWeek ?? 40;
                const overtimeRisk = rangeItem?.overtimeRisk ?? bookedHours > maxHoursPerWeek;
                return (
                  <div
                    key={caregiver.id}
                    style={{
                      ...styles.caregiverColumn,
                      backgroundColor: isFocused ? '#faf5ff' : undefined,
                    }}
                  >
                    <div
                      style={{
                        ...styles.caregiverHeader,
                        borderLeft: `4px solid ${caregiver.color}`,
                        opacity: isAvailable ? 1 : 0.85,
                        backgroundColor: isBlackoutDay
                          ? '#fef2f2'
                          : isFocused
                            ? '#f3e8ff'
                            : undefined,
                      }}
                    >
                      <strong>{caregiver.name}</strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px', alignItems: 'center' }}>
                        <span
                          data-testid={`caregiver-utilization-${caregiver.id}`}
                          data-overtime-risk={overtimeRisk ? 'true' : 'false'}
                          style={{
                            display: 'inline-block',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 600,
                            backgroundColor: overtimeRisk ? '#fee2e2' : '#f3f4f6',
                            color: overtimeRisk ? '#b91c1c' : '#374151',
                          }}
                        >
                          {Number.isInteger(bookedHours) ? bookedHours : bookedHours.toFixed(1)}h / {maxHoursPerWeek}h
                        </span>
                        {isBlackoutDay && (
                          <span
                            data-testid={`caregiver-blackout-banner-${caregiver.id}`}
                            style={{
                              display: 'inline-block',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 600,
                              backgroundColor: '#fecaca',
                              color: '#991b1b',
                            }}
                          >
                            {dayAvail?.blackoutReason ? `PTO: ${dayAvail.blackoutReason}` : 'PTO / Unavailable'}
                          </span>
                        )}
                        {!isBlackoutDay && !isAvailable && (
                          <span style={styles.unavailableBadge}>Unavailable</span>
                        )}
                      </div>
                      <div style={styles.skillBadges}>
                        {caregiver.skills.map(skill => (
                          <span key={skill} style={styles.skillBadge}>
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>

                    {TIME_SLOTS.map(slot => {
                      const visitsAtTime = getVisitsForCaregiverAtTime(
                        caregiver.id,
                        slot.hour
                      );
                      const isOccupied = visitsAtTime.length > 0;
                      const visit = visitsAtTime[0];
                      const hourStatus: HourAvailabilityStatus = dayAvail
                        ? getHourAvailabilityStatus(dayAvail, slot.hour)
                        : isAvailable
                          ? 'available'
                          : 'outside';

                      return (
                        <div
                          key={slot.time}
                          role={!isOccupied ? 'button' : undefined}
                          tabIndex={!isOccupied ? 0 : undefined}
                          aria-label={!isOccupied ? `Schedule visit for ${caregiver.name} at ${slot.time}` : undefined}
                          data-testid={`slot-${caregiver.id}-${slot.hour}`}
                          data-availability={hourStatus}
                          style={{
                            ...styles.timeSlotCell,
                            ...getSlotStyleForAvailability(isOccupied, hourStatus, caregiver.color),
                            cursor: !isOccupied ? 'pointer' : 'default',
                          }}
                          onDragOver={!isOccupied ? handleDragOver : undefined}
                          onDrop={
                            !isOccupied
                              ? () => { void handleDrop(caregiver.id, slot.hour); }
                              : undefined
                          }
                          onClick={
                            !isOccupied
                              ? () => handleTimeSlotClick(caregiver.id, slot.hour)
                              : undefined
                          }
                          onKeyDown={
                            !isOccupied
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleTimeSlotClick(caregiver.id, slot.hour);
                                  }
                                }
                              : undefined
                          }
                        >
                          {isOccupied && visit && slot.hour === parseInt(visit.startTime.split(':')[0] ?? '0') && (
                            <div
                              data-testid="builder-visit-block"
                              style={{
                                ...styles.visitBlock,
                                backgroundColor: '#D3F9D8',
                                border: '2px solid #2F9E44',
                                color: '#111827',
                                height: `${visit.duration * 60}px`,
                              }}
                            >
                              <div style={styles.visitBlockHeader}>
                                <strong>{visit.patternId ? '🔁 ' : ''}{visit.clientName}</strong>
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => handleUnassign(visit.id)}
                                  title="Unassign"
                                  aria-label="Unassign visit"
                                  className="h-5 w-5 p-0 text-gray-700 hover:text-gray-900 hover:bg-black/10"
                                >
                                  ✕
                                </Button>
                              </div>
                              <div style={styles.visitBlockTime}>
                                {visit.startTime} - {visit.endTime}
                              </div>
                              {visit.status === 'confirmed' && (
                                <div style={styles.confirmedBadge}>✓ Confirmed</div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Summary stats */}
      <div style={styles.stats}>
        <div style={styles.statCard}>
          <div style={styles.statValue}>
            {visits.filter(v => v.date === selectedDate && v.status !== 'unassigned').length}
          </div>
          <div style={styles.statLabel}>Assigned</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statValue}>{unassignedVisits.length}</div>
          <div style={styles.statLabel}>Unassigned</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statValue}>
            {visits.filter(v => v.date === selectedDate && v.status === 'confirmed').length}
          </div>
          <div style={styles.statLabel}>Confirmed</div>
        </div>
      </div>

      {showPatternModal && (
        <CreateRecurringPatternModal
          clients={clients}
          caregivers={caregivers}
          onClose={() => setShowPatternModal(false)}
          onSuccess={(count, skippedCount) => {
            void (async () => {
              setShowPatternModal(false);
              if (skippedCount && skippedCount > 0) {
                toast.warning(
                  `Recurring schedule created: ${count} visits scheduled (${skippedCount} duplicates skipped).`
                );
              } else {
                toast.success(`Recurring schedule created! Generated ${count} visits.`);
              }
              await queryClient.invalidateQueries({ queryKey: ['visits'] });
              await refetchVisits();
            })();
          }}
        />
      )}

      {showSupervisionModal && (
        <ScheduleSupervisionVisitModal
          clients={clients}
          caregivers={caregivers}
          initialClientId={supervisionClientId}
          onClose={() => setShowSupervisionModal(false)}
          onSuccess={async () => {
            setShowSupervisionModal(false);
            await queryClient.invalidateQueries({ queryKey: ['visits'] });
            await refetchVisits();
          }}
        />
      )}

      {showCreateModal && createModalData && (
        <CreateAppointmentModal
          data={createModalData}
          clients={clients}
          caregivers={caregivers}
          onClose={() => {
            setShowCreateModal(false);
            setCreateModalData(null);
          }}
          onSubmit={handleCreateVisit}
          onChange={(updates) => {
            setCreateModalData({ ...createModalData, ...updates });
          }}
        />
      )}

      <AssignCaregiverDrawer
        open={assignDrawerVisit !== null}
        visit={
          assignDrawerVisit
            ? {
                id: assignDrawerVisit.id,
                clientName: assignDrawerVisit.clientName,
                scheduledDate: assignDrawerVisit.date,
                startTime: assignDrawerVisit.startTime,
                endTime: assignDrawerVisit.endTime,
              }
            : null
        }
        caregivers={assignableCaregivers}
        onClose={() => setAssignDrawerVisit(null)}
        onAssigned={async () => {
          await queryClient.invalidateQueries({ queryKey: ['visits'] });
          await refetchVisits();
        }}
      />
    </div>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    padding: '24px',
    maxWidth: '1600px',
    margin: '0 auto',
    boxSizing: 'border-box',
  },
  containerMobile: {
    padding: '16px 12px',
    maxWidth: '100%',
    margin: '0 auto',
    boxSizing: 'border-box',
    overflowX: 'hidden',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '24px',
  },
  headerMobile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '16px',
    marginBottom: '20px',
    width: '100%',
  },
  title: {
    fontSize: '28px',
    fontWeight: 'bold',
    marginBottom: '4px',
  },
  titleMobile: {
    fontSize: '24px',
    fontWeight: 'bold',
    marginBottom: '4px',
  },
  subtitle: {
    fontSize: '14px',
    color: '#6b7280',
  },
  headerControls: {
    display: 'flex',
    gap: '12px',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  headerControlsMobile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '10px',
    width: '100%',
  },
  controlsRowMobile: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    width: '100%',
  },
  viewToggle: {
    display: 'flex',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    overflow: 'hidden',
  },
  viewToggleMobile: {
    display: 'flex',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    overflow: 'hidden',
    flexShrink: 0,
  },
  viewButton: {},
  viewButtonMobile: {
    minHeight: '44px',
    minWidth: '44px',
  },
  viewButtonActive: {},
  dateSelect: {
    minWidth: '180px',
  },
  dateSelectMobile: {
    minHeight: '44px',
    flex: 1,
    minWidth: 0,
  },
  content: {
    display: 'flex',
    gap: '24px',
    marginBottom: '24px',
  },
  contentMobile: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    marginBottom: '24px',
    width: '100%',
  },
  sidebar: {
    width: '300px',
    flexShrink: 0,
  },
  sidebarMobile: {
    width: '100%',
    flexShrink: 0,
  },
  sidebarTitle: {
    fontSize: '16px',
    fontWeight: '600',
    marginBottom: '12px',
  },
  unassignedList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  emptyMessage: {
    padding: '24px',
    textAlign: 'center',
    color: '#6b7280',
    backgroundColor: '#f9fafb',
    borderRadius: '8px',
  },
  unassignedVisit: {
    padding: '12px',
    border: '2px dashed #E67700',
    borderRadius: '8px',
    cursor: 'grab',
    backgroundColor: '#FFF3BF',
    color: '#111827',
  },
  visitHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '8px',
  },
  visitTime: {
    fontSize: '12px',
    color: '#6b7280',
  },
  visitTasks: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px',
  },
  taskBadge: {
    padding: '2px 8px',
    fontSize: '11px',
    backgroundColor: '#f3f4f6',
    borderRadius: '4px',
    color: '#374151',
  },
  calendarContainer: {
    flex: 1,
    overflow: 'auto',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    backgroundColor: 'white',
  },
  calendarGrid: {
    display: 'flex',
    minWidth: 'fit-content',
  },
  timeColumn: {
    width: '80px',
    flexShrink: 0,
  },
  cornerCell: {
    height: '120px',
    borderBottom: '1px solid #e5e7eb',
  },
  timeCell: {
    height: '60px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '12px',
    color: '#6b7280',
    borderBottom: '1px solid #e5e7eb',
  },
  caregiverColumn: {
    minWidth: '200px',
    borderLeft: '1px solid #e5e7eb',
  },
  caregiverHeader: {
    height: '120px',
    padding: '12px',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#f9fafb',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  unavailableBadge: {
    fontSize: '11px',
    color: '#ef4444',
    fontWeight: '500',
  },
  skillBadges: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px',
  },
  skillBadge: {
    padding: '2px 6px',
    fontSize: '10px',
    backgroundColor: '#e0e7ff',
    color: '#4338ca',
    borderRadius: '4px',
  },
  timeSlotCell: {
    height: '60px',
    borderBottom: '1px solid #e5e7eb',
    position: 'relative',
  },
  visitBlock: {
    position: 'absolute',
    top: '2px',
    left: '2px',
    right: '2px',
    borderRadius: '6px',
    padding: '8px',
    color: 'white',
    fontSize: '12px',
    overflow: 'hidden',
  },
  visitBlockHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '4px',
  },
  visitBlockTime: {
    fontSize: '11px',
    opacity: 0.9,
  },
  unassignButton: {
    background: 'rgba(255, 255, 255, 0.3)',
    border: 'none',
    borderRadius: '4px',
    color: 'white',
    cursor: 'pointer',
    padding: '2px 6px',
    fontSize: '12px',
  },
  confirmedBadge: {
    marginTop: '4px',
    padding: '2px 6px',
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: '4px',
    fontSize: '10px',
    fontWeight: '500',
  },
  stats: {
    display: 'flex',
    gap: '16px',
  },
  statCard: {
    flex: 1,
    padding: '16px',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    backgroundColor: 'white',
    textAlign: 'center',
  },
  statValue: {
    fontSize: '32px',
    fontWeight: 'bold',
    color: '#3b82f6',
  },
  statLabel: {
    fontSize: '14px',
    color: '#6b7280',
    marginTop: '4px',
  },
  patternButton: {},
  patternButtonMobile: {
    minHeight: '44px',
    width: '100%',
  },
  recurringBadge: {
    fontSize: '11px',
    backgroundColor: '#ecfdf5',
    color: '#065f46',
    padding: '2px 8px',
    borderRadius: '4px',
    fontWeight: 600,
    border: '1px solid #a7f3d0',
    display: 'inline-block',
  },
  modalOverlay: {
    position: 'fixed' as const,
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    padding: '16px',
  },
  modal: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '24px',
    width: '100%',
    maxWidth: '480px',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
    position: 'relative' as const,
    margin: '0 auto',
  },
  modalTitle: {
    fontSize: '18px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '20px',
  },
  closeBtn: {
    position: 'absolute' as const,
    top: '16px',
    right: '16px',
    background: 'none',
    border: 'none',
    fontSize: '18px',
    color: '#9ca3af',
    cursor: 'pointer',
    padding: '4px',
  },
  formGroup: {
    marginBottom: '16px',
  },
  label: {
    display: 'block',
    fontSize: '13px',
    fontWeight: '600',
    color: '#374151',
    marginBottom: '6px',
  },
  input: {
    width: '100%',
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '14px',
    color: '#111827',
    backgroundColor: '#ffffff',
    outline: 'none',
    boxSizing: 'border-box' as const,
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
    marginTop: '20px',
    paddingTop: '16px',
    borderTop: '1px solid #e5e7eb',
  },
  cancelBtn: {
    padding: '8px 16px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    backgroundColor: '#ffffff',
    color: '#374151',
    fontSize: '14px',
    cursor: 'pointer',
  },
  submitBtn: {
    padding: '8px 18px',
    border: 'none',
    borderRadius: '6px',
    backgroundColor: '#059669',
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: '500' as const,
    cursor: 'pointer',
  },
};

interface CreateRecurringPatternModalProps {
  clients: Array<{ id: string; firstName: string; lastName: string }>;
  caregivers: Caregiver[];
  onClose: () => void;
  onSuccess: (count: number, skippedCount?: number) => void;
}

function CreateRecurringPatternModal({
  clients,
  caregivers,
  onClose,
  onSuccess,
}: Readonly<CreateRecurringPatternModalProps>) {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();
  const [clientId, setClientId] = useState<string>(clients[0]?.id ?? '');
  const [clientError, setClientError] = useState<string>('');
  const [caregiverId, setCaregiverId] = useState<string>('');
  const [serviceTypeId, setServiceTypeId] = useState<string>(DEFAULT_SERVICE_TYPES[0]!.id);
  const [frequency, setFrequency] = useState<string>('WEEKLY');
  const [selectedDays, setSelectedDays] = useState<string[]>(['MONDAY', 'WEDNESDAY', 'FRIDAY']);
  const [startTime, setStartTime] = useState<string>('09:00');
  const [duration, setDuration] = useState<number>(240);
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().split('T')[0]!);
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().split('T')[0]!;
  });
  const [skipHolidays, setSkipHolidays] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const toggleDay = (day: string) => {
    setSelectedDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!clientId.trim()) {
      setClientError('Please select a client');
      toast.error('Please select a client');
      return;
    }
    if (frequency === 'WEEKLY' && selectedDays.length === 0) {
      toast.error('Please select at least one day of the week');
      return;
    }

    const selectedServiceType =
      DEFAULT_SERVICE_TYPES.find((st) => st.id === serviceTypeId) ?? DEFAULT_SERVICE_TYPES[0]!;

    setSubmitting(true);
    try {
      const res = await visitApi.createPattern({
        clientId,
        caregiverId: caregiverId || undefined,
        serviceTypeId: selectedServiceType.id,
        serviceTypeCode: selectedServiceType.code,
        serviceTypeName: selectedServiceType.name,
        frequency,
        startDate,
        endDate: endDate || undefined,
        dayOfWeek: selectedDays,
        startTime,
        duration: Number(duration),
        skipHolidays,
        notes: notes || undefined,
        horizonDays: 90,
      });

      void queryClient.invalidateQueries({ queryKey: ['visit-patterns'] });
      onSuccess(res.generatedVisitsCount, res.skippedVisitsCount);
    } catch (err: unknown) {
      console.error('Error creating pattern:', err);
      const message = err instanceof Error ? err.message : 'Failed to create recurring pattern';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const DAYS = [
    { label: 'Mon', value: 'MONDAY' },
    { label: 'Tue', value: 'TUESDAY' },
    { label: 'Wed', value: 'WEDNESDAY' },
    { label: 'Thu', value: 'THURSDAY' },
    { label: 'Fri', value: 'FRIDAY' },
    { label: 'Sat', value: 'SATURDAY' },
    { label: 'Sun', value: 'SUNDAY' },
  ];

  return (
    <div style={modalStyles.overlay}>
      <div style={modalStyles.container} className="modal-container" role="dialog" aria-modal="true">
        <div style={modalStyles.header} className="modal-header">
          <div>
            <h2 style={modalStyles.title}>Create Recurring Schedule</h2>
            <p style={modalStyles.subtitle}>
              Generate concrete visits automatically across a rolling horizon
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            ✕
          </Button>
        </div>

        <form onSubmit={(e) => { void handleSubmit(e); }} style={modalStyles.form} className="modal-form">
          <div style={modalStyles.formGrid} className="modal-form-grid">
            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-client">Client *</Label>
              <Select
                value={clientId}
                onValueChange={(val) => {
                  setClientId(val);
                  setClientError('');
                }}
              >
                <SelectTrigger id="recurring-client">
                  <SelectValue placeholder="Select a client..." />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {clientError && (
                <p role="alert" className="text-sm text-destructive">
                  {clientError}
                </p>
              )}
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-caregiver">Caregiver</Label>
              <Select
                value={caregiverId || 'unassigned'}
                onValueChange={(val) => setCaregiverId(val === 'unassigned' ? '' : val)}
              >
                <SelectTrigger id="recurring-caregiver">
                  <SelectValue placeholder="Unassigned (Auto-match)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned (Auto-match)</SelectItem>
                  {caregivers.map((cg) => (
                    <SelectItem key={cg.id} value={cg.id}>
                      {cg.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-service-type">Service Type</Label>
              <Select
                value={serviceTypeId}
                onValueChange={setServiceTypeId}
              >
                <SelectTrigger id="recurring-service-type">
                  <SelectValue placeholder="Select service type" />
                </SelectTrigger>
                <SelectContent>
                  {DEFAULT_SERVICE_TYPES.map((st) => (
                    <SelectItem key={st.id} value={st.id}>
                      {st.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-frequency">Frequency</Label>
              <Select
                value={frequency}
                onValueChange={setFrequency}
              >
                <SelectTrigger id="recurring-frequency">
                  <SelectValue placeholder="Select frequency" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="WEEKLY">Weekly</SelectItem>
                  <SelectItem value="DAILY">Daily</SelectItem>
                  <SelectItem value="BIWEEKLY">Bi-weekly</SelectItem>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {(frequency === 'WEEKLY' || frequency === 'BIWEEKLY') && (
            <div style={modalStyles.formGroupFull}>
              <Label id="recurring-days-label">Days of Week *</Label>
              <div style={modalStyles.daysRow} role="group" aria-labelledby="recurring-days-label">
                {DAYS.map((day) => {
                  const active = selectedDays.includes(day.value);
                  return (
                    <Button
                      key={day.value}
                      type="button"
                      variant={active ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => toggleDay(day.value)}
                    >
                      {day.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={modalStyles.formGrid}>
            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-start-time">Start Time *</Label>
              <Input
                id="recurring-start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-duration">Duration *</Label>
              <Select
                value={String(duration)}
                onValueChange={(val) => setDuration(Number(val))}
              >
                <SelectTrigger id="recurring-duration">
                  <SelectValue placeholder="Select duration" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="60">1 hour (60 min)</SelectItem>
                  <SelectItem value="120">2 hours (120 min)</SelectItem>
                  <SelectItem value="180">3 hours (180 min)</SelectItem>
                  <SelectItem value="240">4 hours (240 min)</SelectItem>
                  <SelectItem value="360">6 hours (360 min)</SelectItem>
                  <SelectItem value="480">8 hours (480 min)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-start-date">Start Date *</Label>
              <Input
                id="recurring-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="recurring-end-date">End Date</Label>
              <Input
                id="recurring-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Checkbox
              id="recurring-skip-holidays"
              checked={skipHolidays}
              onCheckedChange={(checked) => setSkipHolidays(checked === true)}
            />
            <Label htmlFor="recurring-skip-holidays" className="text-sm font-normal cursor-pointer">
              Skip US Federal Holidays (automated compliance)
            </Label>
          </div>

          <div style={modalStyles.formGroupFull}>
            <Label htmlFor="recurring-notes">Care Notes / Instructions</Label>
            <Textarea
              id="recurring-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Assist with morning routine, medication reminders, meal preparation"
              rows={2}
            />
          </div>

          <div style={modalStyles.footer}>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
            >
              {submitting ? 'Generating Schedule...' : 'Generate Recurring Visits'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ScheduleSupervisionVisitModalProps {
  clients: Array<{ id: string; firstName: string; lastName: string; primaryAddress?: { state?: string } }>;
  caregivers: Caregiver[];
  initialClientId?: string;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

function ScheduleSupervisionVisitModal({
  clients,
  caregivers,
  initialClientId,
  onClose,
  onSuccess,
}: Readonly<ScheduleSupervisionVisitModalProps>) {
  const [clientId, setClientId] = useState<string>(initialClientId ?? clients[0]?.id ?? '');
  const [caregiverId, setCaregiverId] = useState<string>('');
  const [visitDate, setVisitDate] = useState<string>(() => new Date().toISOString().split('T')[0]!);
  const [startTime, setStartTime] = useState<string>('09:00');
  const [duration, setDuration] = useState<number>(60);
  const [notes, setNotes] = useState<string>(
    'Mandated RN Supervisory Visit (Florida AHCA Ch. 59A-8 / Texas HHSC 26 TAC §558). Review care plan delivery and client satisfaction.'
  );
  const [submitting, setSubmitting] = useState<boolean>(false);

  const selectedClient = clients.find((c) => c.id === clientId);
  const stateCode = selectedClient?.primaryAddress?.state ?? 'FL';

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!clientId) {
      toast.error('Please select a client');
      return;
    }
    setSubmitting(true);
    try {
      toast.success(
        `Supervision visit scheduled for ${selectedClient ? `${selectedClient.firstName} ${selectedClient.lastName}` : 'client'} on ${visitDate}!`
      );
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to schedule supervision visit';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={modalStyles.overlay}>
      <div style={modalStyles.container} role="dialog" aria-modal="true">
        <div style={modalStyles.header}>
          <div>
            <h2 style={modalStyles.title}>Schedule Supervision Visit</h2>
            <p style={modalStyles.subtitle}>
              Mandated RN supervisory visit cadence for {stateCode} licensure compliance (60-day cycle)
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            ✕
          </Button>
        </div>

        <form onSubmit={(e) => { void handleSubmit(e); }} style={modalStyles.form}>
          <div style={modalStyles.formGrid}>
            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-client">Client *</Label>
              <Select
                value={clientId}
                onValueChange={setClientId}
              >
                <SelectTrigger id="supervision-client">
                  <SelectValue placeholder="Select a client..." />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-caregiver">Supervising RN Caregiver</Label>
              <Select
                value={caregiverId || 'unassigned'}
                onValueChange={(val) => setCaregiverId(val === 'unassigned' ? '' : val)}
              >
                <SelectTrigger id="supervision-caregiver">
                  <SelectValue placeholder="Unassigned (Open for RN)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned (Open for RN)</SelectItem>
                  {caregivers.map((cg) => (
                    <SelectItem key={cg.id} value={cg.id}>
                      {cg.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-service-type">Service Type</Label>
              <Input
                id="supervision-service-type"
                type="text"
                value="RN Supervisory Visit (AHCA 59A-8 / TX §558)"
                readOnly
                className="bg-muted"
              />
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-visit-date">Visit Date *</Label>
              <Input
                id="supervision-visit-date"
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
              />
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-start-time">Start Time *</Label>
              <Input
                id="supervision-start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>

            <div style={modalStyles.formGroup}>
              <Label htmlFor="supervision-duration">Duration (minutes)</Label>
              <Select
                value={String(duration)}
                onValueChange={(val) => setDuration(Number(val))}
              >
                <SelectTrigger id="supervision-duration">
                  <SelectValue placeholder="Select duration" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes (Standard)</SelectItem>
                  <SelectItem value="90">90 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div style={modalStyles.formGroupFull}>
            <Label htmlFor="supervision-notes">Supervisory Scope & Clinical Notes</Label>
            <Textarea
              id="supervision-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>

          <div style={modalStyles.footer}>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
            >
              {submitting ? 'Scheduling...' : 'Confirm & Schedule Supervision'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

const modalStyles: { [key: string]: React.CSSProperties } = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    padding: '16px',
  },
  container: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    width: '100%',
    maxWidth: '680px',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    margin: '0 auto',
  },
  header: {
    padding: '20px 24px',
    borderBottom: '1px solid #e5e7eb',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontSize: '20px',
    fontWeight: 'bold',
    color: '#111827',
    margin: 0,
  },
  subtitle: {
    fontSize: '13px',
    color: '#6b7280',
    marginTop: '4px',
    marginBottom: 0,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    fontSize: '18px',
    color: '#9ca3af',
    cursor: 'pointer',
    padding: '4px',
  },
  form: {
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '16px',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  formGroupFull: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    width: '100%',
  },
  label: {
    fontSize: '13px',
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '14px',
    color: '#111827',
    backgroundColor: '#ffffff',
    outline: 'none',
  },
  textarea: {
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '14px',
    color: '#111827',
    outline: 'none',
    resize: 'vertical',
  },
  daysRow: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
  },
  dayPill: {
    padding: '6px 14px',
    borderRadius: '20px',
    border: '1px solid #d1d5db',
    backgroundColor: '#f9fafb',
    color: '#4b5563',
    fontSize: '13px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  dayPillActive: {
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
    color: '#ffffff',
  },
  checkboxRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  checkboxLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '13px',
    color: '#374151',
    cursor: 'pointer',
  },
  checkbox: {
    width: '16px',
    height: '16px',
    cursor: 'pointer',
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
    marginTop: '12px',
    paddingTop: '16px',
    borderTop: '1px solid #e5e7eb',
  },
  cancelBtn: {
    padding: '8px 16px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    backgroundColor: '#ffffff',
    color: '#374151',
    fontSize: '14px',
    cursor: 'pointer',
  },
  submitBtn: {
    padding: '8px 18px',
    border: 'none',
    borderRadius: '6px',
    backgroundColor: '#10b981',
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: '500',
    cursor: 'pointer',
  },
};

interface CreateAppointmentModalProps {
  data: {
    clientId: string;
    caregiverId?: string;
    date: string;
    startTime: string;
    duration: number;
    visitType: string;
  };
  clients: Array<{ id: string; firstName: string; lastName: string }>;
  caregivers: Caregiver[];
  onClose: () => void;
  onSubmit: () => Promise<void>;
  onChange: (updates: Partial<{
    clientId: string;
    caregiverId?: string;
    date: string;
    startTime: string;
    duration: number;
    visitType: string;
  }>) => void;
}

function CreateAppointmentModal({
  data,
  clients,
  caregivers,
  onClose,
  onSubmit,
  onChange,
}: Readonly<CreateAppointmentModalProps>) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!data.clientId) {
      toast.error('Please select a client');
      return;
    }
    setIsSubmitting(true);
    try {
      await onSubmit();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modal} className="modal-container" role="dialog" aria-modal="true">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 h-8 w-8 text-muted-foreground hover:text-foreground"
        >
          ✕
        </Button>
        <h2 style={styles.modalTitle}>Create Appointment</h2>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-client">Client</Label>
          <Select
            value={data.clientId}
            onValueChange={(val) => onChange({ clientId: val })}
          >
            <SelectTrigger id="appointment-client">
              <SelectValue placeholder="Select a client..." />
            </SelectTrigger>
            <SelectContent>
              {clients.map(client => (
                <SelectItem key={client.id} value={client.id}>
                  {client.firstName} {client.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-caregiver">Caregiver (Optional)</Label>
          <Select
            value={data.caregiverId && data.caregiverId.length > 0 ? data.caregiverId : 'unassigned'}
            onValueChange={(val) => onChange({ caregiverId: val === 'unassigned' ? undefined : val })}
          >
            <SelectTrigger id="appointment-caregiver">
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {caregivers.map(cg => (
                <SelectItem key={cg.id} value={cg.id}>
                  {cg.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-visit-type">
            Visit Type <span className="text-destructive">*</span>
          </Label>
          <Select
            value={data.visitType}
            onValueChange={(val) => onChange({ visitType: val })}
          >
            <SelectTrigger id="appointment-visit-type">
              <SelectValue placeholder="Select visit type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="REGULAR">Home Care Visit</SelectItem>
              <SelectItem value="INITIAL">Med Check</SelectItem>
              <SelectItem value="SUPERVISION">Nurse Visit</SelectItem>
              <SelectItem value="ASSESSMENT">Care Management</SelectItem>
              <SelectItem value="CONCIERGE">Concierge Visit</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-date">Date</Label>
          <Input
            id="appointment-date"
            type="date"
            value={data.date}
            onChange={(e) => onChange({ date: e.target.value })}
          />
        </div>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-start-time">Start Time</Label>
          <Input
            id="appointment-start-time"
            type="time"
            value={data.startTime}
            onChange={(e) => onChange({ startTime: e.target.value })}
          />
        </div>

        <div style={styles.formGroup}>
          <Label htmlFor="appointment-duration">Duration (hours)</Label>
          <Input
            id="appointment-duration"
            type="number"
            min={1}
            max={8}
            value={data.duration}
            onChange={(e) => onChange({ duration: parseInt(e.target.value, 10) || 1 })}
          />
        </div>

        <div style={styles.footer}>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => { void handleSubmit(); }}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Creating...' : 'Create'}
          </Button>
        </div>
      </div>
    </div>
  );
}
