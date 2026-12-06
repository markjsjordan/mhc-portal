/* eslint-disable react-refresh/only-export-components, sonarjs/cognitive-complexity, sonarjs/no-nested-conditional, sonarjs/no-nested-functions, sonarjs/prefer-read-only-props, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/no-misused-promises, @typescript-eslint/no-floating-promises */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';

export interface AvailabilityTimeSlot {
  startTime: string;
  endTime: string;
}

export type ComplianceStatus = 'COMPLIANT' | 'EXPIRING_SOON' | 'NON_COMPLIANT' | 'UNKNOWN';

export interface CaregiverDayAvailability {
  date: string; // YYYY-MM-DD
  slots: AvailabilityTimeSlot[];
  isPto?: boolean;
  isUnavailable?: boolean;
  status?: 'AVAILABLE' | 'PTO' | 'UNAVAILABLE' | 'OFF';
  bookedVisitCount: number;
  bookedHours?: number;
}

export interface CaregiverWeeklyAvailability {
  caregiverId: string;
  name: string;
  role?: string;
  credential?: string;
  complianceStatus: ComplianceStatus;
  bookedHours: number;
  maxHoursPerWeek: number;
  remainingHours: number;
  days: Record<string, CaregiverDayAvailability>;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const DAY_OF_WEEK_OPTIONS = [
  { value: '', label: 'Any day' },
  { value: '0', label: 'Monday' },
  { value: '1', label: 'Tuesday' },
  { value: '2', label: 'Wednesday' },
  { value: '3', label: 'Thursday' },
  { value: '4', label: 'Friday' },
  { value: '5', label: 'Saturday' },
  { value: '6', label: 'Sunday' },
] as const;

export function getStartOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatWeekRangeLabel(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6);
  const startStr = weekStart.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  const endStr = weekEnd.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

function parseTimeToMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function normalizeComplianceStatus(raw: unknown): ComplianceStatus {
  if (typeof raw !== 'string') return 'UNKNOWN';
  const upper = raw.toUpperCase();
  if (upper === 'COMPLIANT' || upper === 'VALID' || upper === 'ACTIVE' || upper === 'CLEAR') {
    return 'COMPLIANT';
  }
  if (upper === 'EXPIRING_SOON' || upper === 'EXPIRING' || upper === 'WARNING') {
    return 'EXPIRING_SOON';
  }
  if (
    upper === 'NON_COMPLIANT' ||
    upper === 'NONCOMPLIANT' ||
    upper === 'EXPIRED' ||
    upper === 'BLOCKED'
  ) {
    return 'NON_COMPLIANT';
  }
  return 'UNKNOWN';
}

function normalizeSlots(rawSlots: unknown): AvailabilityTimeSlot[] {
  if (!Array.isArray(rawSlots)) return [];
  return rawSlots
    .map((slot) => {
      if (!slot || typeof slot !== 'object') return null;
      const s = slot as Record<string, unknown>;
      const startTime = String(s.startTime ?? s.start ?? '');
      const endTime = String(s.endTime ?? s.end ?? '');
      if (!startTime || !endTime) return null;
      return { startTime, endTime };
    })
    .filter((slot): slot is AvailabilityTimeSlot => slot !== null);
}

function normalizeDayEntry(
  dateKey: string,
  raw: Record<string, unknown>
): CaregiverDayAvailability {
  const slots = normalizeSlots(raw.slots ?? raw.timeSlots ?? raw.windows);
  const rawStatus = typeof raw.status === 'string' ? raw.status.toUpperCase() : undefined;
  const isPto = Boolean(raw.isPto ?? raw.pto ?? rawStatus === 'PTO');
  const isUnavailable = Boolean(
    raw.isUnavailable ??
      raw.unavailable ??
      (rawStatus === 'UNAVAILABLE' || (raw.available === false && !isPto))
  );
  const bookedVisitCount = Number(
    raw.bookedVisitCount ??
      raw.visitCount ??
      raw.bookedVisits ??
      (Array.isArray(raw.visits) ? raw.visits.length : 0)
  );
  const bookedHours =
    raw.bookedHours !== undefined ? Number(raw.bookedHours) : undefined;

  let status: CaregiverDayAvailability['status'] = 'OFF';
  if (isPto) {
    status = 'PTO';
  } else if (isUnavailable) {
    status = 'UNAVAILABLE';
  } else if (slots.length > 0 || rawStatus === 'AVAILABLE') {
    status = 'AVAILABLE';
  }

  return {
    date: String(raw.date ?? dateKey),
    slots,
    isPto,
    isUnavailable,
    status,
    bookedVisitCount: Number.isNaN(bookedVisitCount) ? 0 : bookedVisitCount,
    bookedHours: bookedHours !== undefined && !Number.isNaN(bookedHours) ? bookedHours : undefined,
  };
}

function normalizeAvailabilityResponse(payload: unknown): CaregiverWeeklyAvailability[] {
  let list: unknown[] = [];

  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.caregivers)) {
      list = obj.caregivers;
    } else if (Array.isArray(obj.items)) {
      list = obj.items;
    } else if (Array.isArray(obj.data)) {
      list = obj.data;
    } else if (obj.data && typeof obj.data === 'object') {
      const inner = obj.data as Record<string, unknown>;
      if (Array.isArray(inner.caregivers)) {
        list = inner.caregivers;
      } else if (Array.isArray(inner.items)) {
        list = inner.items;
      } else if (Array.isArray(inner.roster)) {
        list = inner.roster;
      }
    }
  }

  return list
    .map((item): CaregiverWeeklyAvailability | null => {
      if (!item || typeof item !== 'object') return null;
      const cg = item as Record<string, unknown>;
      const caregiverId = String(cg.caregiverId ?? cg.caregiver_id ?? cg.id ?? '');
      if (!caregiverId) return null;

      const firstName =
        typeof cg.firstName === 'string'
          ? cg.firstName
          : typeof cg.first_name === 'string'
            ? cg.first_name
            : '';
      const lastName =
        typeof cg.lastName === 'string'
          ? cg.lastName
          : typeof cg.last_name === 'string'
            ? cg.last_name
            : '';
      const fallbackName = `${firstName} ${lastName}`.trim();
      const name =
        typeof cg.name === 'string' && cg.name.trim() !== ''
          ? cg.name.trim()
          : typeof cg.caregiverName === 'string' && cg.caregiverName.trim() !== ''
            ? cg.caregiverName.trim()
            : fallbackName || 'Unnamed Caregiver';

      const bookedHours = Number(cg.bookedHours ?? 0);
      const maxHoursPerWeek = Number(cg.maxHoursPerWeek ?? cg.maxWeeklyHours ?? 40);
      const safeBooked = Number.isNaN(bookedHours) ? 0 : bookedHours;
      const safeMax = Number.isNaN(maxHoursPerWeek) ? 40 : maxHoursPerWeek;
      const rawRemaining =
        cg.remainingHours !== undefined
          ? Number(cg.remainingHours)
          : Math.max(0, safeMax - safeBooked);
      const remainingHours = Number.isNaN(rawRemaining)
        ? Math.max(0, safeMax - safeBooked)
        : rawRemaining;

      const daysMap: Record<string, CaregiverDayAvailability> = {};
      const rawDays = cg.days ?? cg.availabilityByDate ?? cg.schedule;
      if (Array.isArray(rawDays)) {
        for (const entry of rawDays) {
          if (entry && typeof entry === 'object') {
            const e = entry as Record<string, unknown>;
            const dateKey = String(e.date ?? '');
            if (dateKey) {
              daysMap[dateKey] = normalizeDayEntry(dateKey, e);
            }
          }
        }
      } else if (rawDays && typeof rawDays === 'object') {
        for (const [dateKey, val] of Object.entries(rawDays as Record<string, unknown>)) {
          if (val && typeof val === 'object') {
            daysMap[dateKey] = normalizeDayEntry(dateKey, val as Record<string, unknown>);
          }
        }
      }

      return {
        caregiverId,
        name,
        role: typeof cg.role === 'string' ? cg.role : undefined,
        credential: typeof cg.credential === 'string' ? cg.credential : undefined,
        complianceStatus: normalizeComplianceStatus(cg.complianceStatus ?? cg.compliance),
        bookedHours: safeBooked,
        maxHoursPerWeek: safeMax,
        remainingHours,
        days: daysMap,
      };
    })
    .filter((cg): cg is CaregiverWeeklyAvailability => cg !== null);
}

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('token') ?? window.localStorage.getItem('auth_token')
      : null;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function ComplianceBadge({ status }: { status: ComplianceStatus }) {
  if (status === 'COMPLIANT') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
        title="Compliant"
      >
        <ShieldCheck className="h-3 w-3" />
        Compliant
      </span>
    );
  }
  if (status === 'EXPIRING_SOON') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
        title="Credentials expiring soon"
      >
        <ShieldAlert className="h-3 w-3" />
        Expiring Soon
      </span>
    );
  }
  if (status === 'NON_COMPLIANT') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800"
        title="Non-compliant"
      >
        <ShieldX className="h-3 w-3" />
        Non-Compliant
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      Unknown
    </span>
  );
}

export function StaffAvailabilityPage() {
  const navigate = useNavigate();

  const [weekStart, setWeekStart] = useState<Date>(() => getStartOfWeek(new Date()));
  const [caregivers, setCaregivers] = useState<CaregiverWeeklyAvailability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDayIndex, setFilterDayIndex] = useState<string>('');
  const [filterStartTime, setFilterStartTime] = useState<string>('');
  const [filterEndTime, setFilterEndTime] = useState<string>('');
  const [complianceFilter, setComplianceFilter] = useState<string>('ALL');
  const [availableOnly, setAvailableOnly] = useState(false);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(weekStart, i);
      return {
        index: i,
        date,
        iso: formatIsoDate(date),
        dayLabel: DAY_LABELS[i],
        shortDate: formatShortDate(date),
      };
    });
  }, [weekStart]);

  const startDateIso = formatIsoDate(weekStart);
  const endDateIso = formatIsoDate(addDays(weekStart, 6));
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);

  const fetchAvailability = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        startDate: startDateIso,
        endDate: endDateIso,
      });
      const response = await fetch(
        `/api/visits/caregivers/availability/range?${qs.toString()}`,
        {
          credentials: 'include',
          headers: getAuthHeaders(),
        }
      );

      if (!response.ok) {
        let message = `Failed to load staff availability (${response.status})`;
        try {
          const errBody = (await response.json()) as { error?: string; message?: string };
          if (errBody.error || errBody.message) {
            message = errBody.error ?? errBody.message ?? message;
          }
        } catch {
          // Ignore JSON parse errors on error responses
        }
        throw new Error(message);
      }

      const json: unknown = await response.json();
      setCaregivers(normalizeAvailabilityResponse(json));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff availability');
      setCaregivers([]);
    } finally {
      setLoading(false);
    }
  }, [startDateIso, endDateIso]);

  useEffect(() => {
    void fetchAvailability();
  }, [fetchAvailability]);

  const handlePreviousWeek = () => setWeekStart((prev) => addDays(prev, -7));
  const handleNextWeek = () => setWeekStart((prev) => addDays(prev, 7));
  const handleToday = () => setWeekStart(getStartOfWeek(new Date()));

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    filterDayIndex !== '' ||
    filterStartTime !== '' ||
    filterEndTime !== '' ||
    complianceFilter !== 'ALL' ||
    availableOnly;

  const handleClearFilters = () => {
    setSearchQuery('');
    setFilterDayIndex('');
    setFilterStartTime('');
    setFilterEndTime('');
    setComplianceFilter('ALL');
    setAvailableOnly(false);
  };

  const filteredCaregivers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const reqStartMin = filterStartTime ? parseTimeToMinutes(filterStartTime) : null;
    const reqEndMin = filterEndTime ? parseTimeToMinutes(filterEndTime) : null;

    return caregivers.filter((cg) => {
      // Name / role / credential search
      if (query) {
        const haystack = `${cg.name} ${cg.role ?? ''} ${cg.credential ?? ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      // Compliance filter
      if (complianceFilter !== 'ALL' && cg.complianceStatus !== complianceFilter) {
        return false;
      }

      // Available only / has capacity
      if (availableOnly) {
        const hasCapacity = cg.remainingHours > 0;
        const hasAnyOpenDay = weekDays.some((wd) => {
          const day = cg.days[wd.iso];
          return day && !day.isPto && !day.isUnavailable && day.slots.length > 0;
        });
        if (!hasCapacity || !hasAnyOpenDay) return false;
      }

      // Day-of-week + time window ("Available at...")
      if (filterDayIndex !== '' || reqStartMin !== null || reqEndMin !== null) {
        const selectedDay = filterDayIndex !== '' ? weekDays[Number(filterDayIndex)] : undefined;
        const targetDays =
          filterDayIndex !== ''
            ? selectedDay
              ? [selectedDay]
              : []
            : weekDays;

        const matchesWindow = targetDays.some((wd) => {
          const day = cg.days[wd.iso];
          if (!day || day.isPto || day.isUnavailable || day.slots.length === 0) {
            return false;
          }
          if (reqStartMin === null && reqEndMin === null) {
            return true;
          }
          return day.slots.some((slot) => {
            const slotStart = parseTimeToMinutes(slot.startTime);
            const slotEnd = parseTimeToMinutes(slot.endTime);
            if (slotStart === null || slotEnd === null) return false;
            const startOk = reqStartMin === null || slotStart <= reqStartMin;
            const endOk = reqEndMin === null || slotEnd >= reqEndMin;
            return startOk && endOk;
          });
        });

        if (!matchesWindow) return false;
      }

      return true;
    });
  }, [
    caregivers,
    searchQuery,
    complianceFilter,
    availableOnly,
    filterDayIndex,
    filterStartTime,
    filterEndTime,
    weekDays,
  ]);

  return (
    <div
      className="space-y-6 p-4 sm:p-6 max-w-7xl mx-auto"
      data-testid="staff-availability-page"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            Staff Availability Matrix
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Roster-wide weekly caregiver availability, PTO, booked visits, and weekly hour capacity.
          </p>
        </div>

        {/* Week Navigation */}
        <div className="flex items-center gap-2" aria-label="Week navigation">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreviousWeek}
            aria-label="Previous week"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleToday}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleNextWeek}
            aria-label="Next week"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Scheduling Navigation Tabs */}
      <nav
        aria-label="Scheduling navigation"
        className="flex items-center border-b border-border gap-6 text-sm font-medium overflow-x-auto"
      >
        <Link
          to="/scheduling"
          className="pb-3 text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
        >
          Visits List
        </Link>
        <Link
          to="/scheduling/calendar"
          className="pb-3 text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
        >
          Calendar
        </Link>
        <Link
          to="/scheduling/patterns"
          className="pb-3 text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
        >
          Recurring Patterns
        </Link>
        <Link
          to="/scheduling/builder"
          className="pb-3 text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
        >
          Builder
        </Link>
        <Link
          to="/scheduling/availability"
          className="pb-3 border-b-2 border-primary text-primary font-semibold whitespace-nowrap"
        >
          Staff Availability
        </Link>
      </nav>

      {/* Week Range & Filter Bar */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Calendar className="h-4 w-4 text-primary" />
            <span data-testid="week-range-label">{formatWeekRangeLabel(weekStart)}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            Showing {filteredCaregivers.length} of {caregivers.length} caregivers
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          {/* Search by name */}
          <div className="lg:col-span-3">
            <label
              htmlFor="availability-search"
              className="block text-xs font-medium text-muted-foreground mb-1"
            >
              Search caregiver
            </label>
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                id="availability-search"
                type="text"
                placeholder="Search by name or role..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
              />
            </div>
          </div>

          {/* Available at: Day of week + Time window */}
          <div className="lg:col-span-4">
            <span className="block text-xs font-medium text-muted-foreground mb-1">
              Available at
            </span>
            <div className="flex items-center gap-1.5">
              {/* eslint-disable-next-line no-restricted-syntax -- native select for accessible test & keyboard filter */}
              <select
                aria-label="Filter by day of week"
                value={filterDayIndex}
                onChange={(e) => setFilterDayIndex(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                {DAY_OF_WEEK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Input
                type="time"
                aria-label="Available from time"
                value={filterStartTime}
                onChange={(e) => setFilterStartTime(e.target.value)}
                className="h-9 text-xs"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="time"
                aria-label="Available until time"
                value={filterEndTime}
                onChange={(e) => setFilterEndTime(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* Compliance status */}
          <div className="lg:col-span-2">
            <label
              htmlFor="compliance-filter"
              className="block text-xs font-medium text-muted-foreground mb-1"
            >
              Compliance
            </label>
            {/* eslint-disable-next-line no-restricted-syntax -- native select for accessible test & keyboard filter */}
            <select
              id="compliance-filter"
              aria-label="Filter by compliance status"
              value={complianceFilter}
              onChange={(e) => setComplianceFilter(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All statuses</option>
              <option value="COMPLIANT">Compliant</option>
              <option value="EXPIRING_SOON">Expiring Soon</option>
              <option value="NON_COMPLIANT">Non-Compliant</option>
            </select>
          </div>

          {/* Available only / has capacity toggle */}
          <div className="lg:col-span-3 flex items-center justify-between gap-2 pb-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer select-none">
              {/* eslint-disable-next-line no-restricted-syntax -- native checkbox for accessible filter toggle */}
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
              />
              Available only / has capacity
            </label>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClearFilters}
                className="h-7 px-2 text-xs"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div
          className="rounded-lg border border-border bg-card p-10 text-center space-y-2"
          role="status"
          aria-live="polite"
        >
          <RefreshCw className="h-6 w-6 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Loading staff availability...</p>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          role="alert"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-destructive">
                Unable to load staff availability
              </h2>
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void fetchAvailability()}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredCaregivers.length === 0 && (
        <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
          <Users className="h-8 w-8 text-muted-foreground mx-auto" />
          <h2 className="text-sm font-semibold text-foreground">
            {caregivers.length === 0
              ? 'No caregiver availability found for this week'
              : 'No caregivers match your current filters'}
          </h2>
          <p className="text-xs text-muted-foreground">
            {caregivers.length === 0
              ? 'Try navigating to another week or check caregiver schedules.'
              : 'Adjust or clear your filters to see more caregivers.'}
          </p>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          )}
        </div>
      )}

      {/* Weekly Matrix Grid */}
      {!loading && !error && filteredCaregivers.length > 0 && (
        <div className="rounded-lg border border-border bg-card overflow-x-auto">
          <table className="w-full border-collapse text-sm" data-testid="availability-matrix-table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left p-3 font-semibold text-foreground min-w-[240px] sticky left-0 bg-muted/40 z-10">
                  Caregiver &amp; Weekly Utilization
                </th>
                {weekDays.map((wd) => {
                  const isToday = wd.iso === todayIso;
                  return (
                    <th
                      key={wd.iso}
                      className={`text-center p-3 font-semibold min-w-[130px] border-l border-border ${
                        isToday ? 'bg-primary/10 text-primary' : 'text-foreground'
                      }`}
                    >
                      <div className="text-xs uppercase tracking-wide">{wd.dayLabel}</div>
                      <div className="text-xs font-normal text-muted-foreground mt-0.5">
                        {wd.shortDate}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredCaregivers.map((cg) => {
                const utilizationPct =
                  cg.maxHoursPerWeek > 0
                    ? Math.min(100, Math.round((cg.bookedHours / cg.maxHoursPerWeek) * 100))
                    : 0;
                const isOverCapacity = cg.bookedHours > cg.maxHoursPerWeek;

                return (
                  <tr
                    key={cg.caregiverId}
                    onClick={() => navigate(`/caregivers/${cg.caregiverId}`)}
                    className="hover:bg-muted/30 cursor-pointer transition-colors"
                    data-testid={`caregiver-row-${cg.caregiverId}`}
                  >
                    {/* Caregiver Summary Cell */}
                    <td className="p-3 align-top sticky left-0 bg-card z-10">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground hover:text-primary">
                            {cg.name}
                          </span>
                          {(cg.credential || cg.role) && (
                            <span className="inline-flex items-center rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800">
                              {cg.credential ?? cg.role}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <ComplianceBadge status={cg.complianceStatus} />
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/scheduling/builder?caregiverId=${cg.caregiverId}`);
                            }}
                            className="h-auto p-0 text-[11px] font-medium text-primary hover:underline"
                          >
                            Schedule Builder
                          </Button>
                        </div>

                        {/* Weekly Utilization */}
                        <div className="pt-1 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">
                              {cg.bookedHours}h / {cg.maxHoursPerWeek}h
                            </span>
                            <span
                              className={`font-medium ${
                                cg.remainingHours <= 0
                                  ? 'text-red-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {cg.remainingHours}h remaining
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isOverCapacity
                                  ? 'bg-red-500'
                                  : utilizationPct >= 85
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                              }`}
                              style={{ width: `${utilizationPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 7 Day Cells */}
                    {weekDays.map((wd) => {
                      const day = cg.days[wd.iso];
                      const isPtoOrUnavailable = Boolean(
                        day?.isPto ||
                          day?.isUnavailable ||
                          day?.status === 'PTO' ||
                          day?.status === 'UNAVAILABLE'
                      );
                      const slots = day?.slots ?? [];
                      const visitCount = day?.bookedVisitCount ?? 0;

                      return (
                        <td
                          key={wd.iso}
                          className="p-2.5 align-top border-l border-border text-center"
                          data-testid={`cell-${cg.caregiverId}-${wd.iso}`}
                        >
                          <div className="flex flex-col items-center gap-1.5">
                            {isPtoOrUnavailable ? (
                              <span className="inline-flex items-center rounded-md bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
                                PTO / Unavailable
                              </span>
                            ) : slots.length > 0 ? (
                              <div className="flex flex-col gap-1 w-full">
                                {slots.map((slot, idx) => (
                                  <span
                                    key={`${slot.startTime}-${slot.endTime}-${idx}`}
                                    className="inline-flex items-center justify-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-xs font-medium text-emerald-800"
                                  >
                                    <Clock className="h-3 w-3 shrink-0" />
                                    {slot.startTime}–{slot.endTime}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                                Off
                              </span>
                            )}

                            {visitCount > 0 && (
                              <span className="text-[11px] font-medium text-muted-foreground">
                                {visitCount} {visitCount === 1 ? 'visit' : 'visits'}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default StaffAvailabilityPage;
