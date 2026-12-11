import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { toDateKey } from '@/core/utils';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Grid,
  List,
  Clock,
  CheckCircle,
  AlertCircle,
  Search,
  X,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Zap,
  Plus,
  ChevronDown,
  Repeat,
  Users,
  UserX,
} from 'lucide-react';
import { LoadingSpinner, EmptyState, ErrorMessage } from '@/core/components';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';
import { CreateVisitModal } from '@/core/components/forms/CreateVisitModal';
import { useVisits, useCaregiverAvailability } from '../hooks/useVisits';
import { useCaregivers } from '@/verticals/caregivers/hooks/useCaregivers';
import {
  VisitCard,
  SummaryCard,
  VisitFilters,
  AssignCaregiverDrawer,
  MatchAssignCaregiverModal,
  type AssignableCaregiver,
} from '../components';
import { VISIT_TYPES } from '../config/visitTypeConfig';
import type { VisitSearchFilters, Visit, VisitType } from '../types';
import { VISIT_STATUS_LABELS, VISIT_TYPE_LABELS, isVisitUnassigned } from '../types';

const getDefaultFilters = (): VisitSearchFilters => ({
  dateFrom: new Date(),
  dateTo: new Date(new Date().getTime() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
});

type SummaryFilterType = 'today' | 'upcoming' | 'unassigned' | 'completed';

const matchesSummaryFilter = (
  v: Visit,
  activeSummaryFilter: SummaryFilterType | null,
  scheduledDateStr: string,
  scheduledDateObj: Date,
  todayStr: string
): boolean => {
  if (activeSummaryFilter === 'today') {
    return scheduledDateStr === todayStr;
  }
  if (activeSummaryFilter === 'upcoming') {
    return (
      scheduledDateObj >= new Date() &&
      v.status !== 'COMPLETED' &&
      v.status !== 'CANCELLED'
    );
  }
  if (activeSummaryFilter === 'unassigned') {
    return isVisitUnassigned(v);
  }
  if (activeSummaryFilter === 'completed') {
    return v.status === 'COMPLETED';
  }
  return true;
};

const matchesSearchQuery = (v: Visit, debouncedSearch: string): boolean => {
  if (!debouncedSearch) return true;
  const clientName = `${v.clientFirstName ?? ''} ${v.clientLastName ?? ''}`.toLowerCase();
  const serviceName = v.serviceTypeName.toLowerCase();
  const visitNum = v.visitNumber.toLowerCase();
  const address = `${v.address.line1} ${v.address.city} ${v.address.state} ${v.address.postalCode}`.toLowerCase();

  return (
    clientName.includes(debouncedSearch) ||
    serviceName.includes(debouncedSearch) ||
    visitNum.includes(debouncedSearch) ||
    address.includes(debouncedSearch)
  );
};

export const VisitList: React.FC = () => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Visit creation modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedVisitType, setSelectedVisitType] = useState<VisitType>('REGULAR');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [assignDrawerVisit, setAssignDrawerVisit] = useState<Visit | null>(null);

  const { data: caregiversResult } = useCaregivers({}, 1, 100);
  const assignDate = useMemo(
    () => (assignDrawerVisit ? new Date(assignDrawerVisit.scheduledDate) : new Date()),
    [assignDrawerVisit]
  );
  const { data: caregiverAvailability } = useCaregiverAvailability(assignDate);
  const assignableCaregivers: AssignableCaregiver[] = useMemo(() => {
    const availIds =
      caregiverAvailability && caregiverAvailability.length > 0
        ? new Set(caregiverAvailability.map((c) => c.caregiver_id))
        : null;
    return (caregiversResult?.items ?? []).map((cg) => ({
      id: cg.id,
      name: `${cg.firstName} ${cg.lastName}`,
      role: cg.role,
      availableToday: availIds === null || availIds.has(cg.id),
    }));
  }, [caregiversResult, caregiverAvailability]);

  // Assign caregiver modal state (opened from continuity hint chip)
  const [assigningVisit, setAssigningVisit] = useState<{
    visit: Visit;
    caregiverId?: string;
  } | null>(null);

  const handleOpenCreateModal = (type: VisitType = 'REGULAR') => {
    setSelectedVisitType(type);
    setIsCreateModalOpen(true);
    setIsDropdownOpen(false);
  };

  // Search state with 300ms debounce
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Advanced dropdown filters
  const [advancedFilters, setAdvancedFilters] = useState<VisitSearchFilters>({});

  // Summary card active filter (synced with URL query params ?filter=unassigned or ?unassigned=true)
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeSummaryFilter, setActiveSummaryFilterState] = useState<SummaryFilterType | null>(
    () => {
      const filterParam = searchParams.get('filter');
      if (filterParam === 'unassigned' || searchParams.get('unassigned') === 'true') {
        return 'unassigned';
      }
      if (filterParam === 'today' || filterParam === 'upcoming' || filterParam === 'completed') {
        return filterParam;
      }
      return null;
    }
  );

  const setActiveSummaryFilter = useCallback(
    (next: SummaryFilterType | null) => {
      setActiveSummaryFilterState(next);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === 'unassigned') {
            updated.set('filter', 'unassigned');
            updated.delete('unassigned');
          } else if (next) {
            updated.set('filter', next);
            updated.delete('unassigned');
          } else {
            updated.delete('filter');
            updated.delete('unassigned');
          }
          return updated;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Backend query (gets default 30-day window)
  const [queryFilters] = useState<VisitSearchFilters>(getDefaultFilters);
  const { data: visits, isLoading, error, refetch } = useVisits(queryFilters);

  const visitList: Visit[] = useMemo(() => visits ?? [], [visits]);
  const totalVisits = visitList.length;

  // Compute today's date string YYYY-MM-DD in local calendar time
  const todayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  // Compute summary metrics across all visits
  const metrics = useMemo(() => {
    let todayCount = 0;
    let upcomingCount = 0;
    let unassignedCount = 0;
    let completedCount = 0;

    for (const v of visitList) {
      const scheduledDateStr = toDateKey(v.scheduledDate);

      if (scheduledDateStr === todayStr) {
        todayCount++;
      }
      if (
        scheduledDateStr >= todayStr &&
        v.status !== 'COMPLETED' &&
        v.status !== 'CANCELLED'
      ) {
        upcomingCount++;
      }
      if (isVisitUnassigned(v)) {
        unassignedCount++;
      }
      if (v.status === 'COMPLETED') {
        completedCount++;
      }
    }

    return { todayCount, upcomingCount, unassignedCount, completedCount };
  }, [visitList, todayStr]);

  // Filter visits by search, advanced filters, and active summary card filter
  const filteredVisits = useMemo(() => {
    return visitList.filter((v) => {
      const scheduledDateStr =
        v.scheduledDate instanceof Date
          ? v.scheduledDate.toISOString().split('T')[0]!
          : String(v.scheduledDate).split('T')[0]!;

      const scheduledDateObj =
        v.scheduledDate instanceof Date ? v.scheduledDate : new Date(v.scheduledDate);

      if (!matchesSummaryFilter(v, activeSummaryFilter, scheduledDateStr, scheduledDateObj, todayStr)) {
        return false;
      }

      if (!matchesSearchQuery(v, debouncedSearch)) {
        return false;
      }

      // 3. Status Filter
      if (advancedFilters.status && advancedFilters.status.length > 0) {
        const matchesStatus = advancedFilters.status.some((st) =>
          st === 'UNASSIGNED' ? isVisitUnassigned(v) : v.status === st
        );
        if (!matchesStatus) return false;
      }

      if (advancedFilters.isUnassigned) {
        if (!isVisitUnassigned(v)) return false;
      }

      // 4. Visit Type Filter
      if (advancedFilters.visitType && advancedFilters.visitType.length > 0) {
        if (!advancedFilters.visitType.includes(v.visitType)) return false;
      }

      // 5. Date Range Filter
      if (advancedFilters.dateFrom) {
        const fromDateStr =
          advancedFilters.dateFrom instanceof Date
            ? advancedFilters.dateFrom.toISOString().split('T')[0]!
            : String(advancedFilters.dateFrom).split('T')[0]!;
        if (scheduledDateStr < fromDateStr) return false;
      }
      if (advancedFilters.dateTo) {
        const toDateStr =
          advancedFilters.dateTo instanceof Date
            ? advancedFilters.dateTo.toISOString().split('T')[0]!
            : String(advancedFilters.dateTo).split('T')[0]!;
        if (scheduledDateStr > toDateStr) return false;
      }

      return true;
    });
  }, [visitList, activeSummaryFilter, debouncedSearch, advancedFilters, todayStr]);

  // Active filter count for dropdown badge
  const activeAdvancedFilterCount = useMemo(() => {
    return (
      (advancedFilters.status?.length ?? 0) +
      (advancedFilters.visitType?.length ?? 0) +
      (advancedFilters.dateFrom ? 1 : 0) +
      (advancedFilters.dateTo ? 1 : 0)
    );
  }, [advancedFilters]);

  const hasAnyFilterActive = useMemo(() => {
    return (
      Boolean(debouncedSearch) ||
      Boolean(activeSummaryFilter) ||
      activeAdvancedFilterCount > 0
    );
  }, [debouncedSearch, activeSummaryFilter, activeAdvancedFilterCount]);

  const clearAllFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setActiveSummaryFilter(null);
    setAdvancedFilters({});
    setPage(1);
  };

  // Pagination on filtered visits
  const filteredCount = filteredVisits.length;
  const isLargeDataset = filteredCount >= 500;
  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredCount);

  const visibleVisits = useMemo(() => {
    return filteredVisits.slice(startIndex, endIndex);
  }, [filteredVisits, startIndex, endIndex]);

  // Reset pagination to page 1 whenever filters change
  const filterKey = `${debouncedSearch}-${activeSummaryFilter ?? ''}-${JSON.stringify(advancedFilters)}-${pageSize}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorMessage
        message={(error as Error).message || 'Failed to load visits'}
        retry={() => {
          void refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">Scheduling & Visits</h1>
            {isLargeDataset && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                <Zap className="h-3 w-3" />
                500+ Visits (Optimized)
              </span>
            )}
          </div>
          <p className="text-gray-600 mt-1">
            {(() => {
              if (totalVisits === 0) return 'No visits scheduled';
              if (hasAnyFilterActive) {
                return `Showing ${filteredCount} of ${totalVisits} visits (${startIndex + 1}–${endIndex} shown)`;
              }
              return `${totalVisits} total visits (${startIndex + 1}–${endIndex} shown)`;
            })()}
          </p>
        </div>

        <div className="flex gap-3 items-center">
          <Popover open={isDropdownOpen} onOpenChange={setIsDropdownOpen}>
            <div className="relative inline-flex rounded-md shadow-sm">
              <Button
                variant="default"
                size="sm"
                onClick={() => handleOpenCreateModal('REGULAR')}
                className="rounded-r-none"
              >
                <Plus className="h-4 w-4 mr-2" />
                Schedule Visit
              </Button>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="default"
                  size="icon-sm"
                  className="rounded-l-none border-l border-primary-foreground/20"
                  aria-label="Select visit type to schedule"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
            </div>

            <PopoverContent
              align="end"
              collisionPadding={8}
              className="w-64 max-w-[calc(100vw-1rem)] p-0 py-1 max-h-80 overflow-y-auto"
            >
              <div className="px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider border-b border-border">
                Schedule by Visit Type
              </div>
              {Object.entries(VISIT_TYPES).map(([typeKey, config]) => {
                const type = typeKey as VisitType;
                const Icon = config.icon;
                return (
                  <Button
                    key={type}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenCreateModal(type)}
                    className="w-full justify-start h-auto px-3 py-2 text-sm font-normal text-left"
                  >
                    <Icon className={`h-4 w-4 flex-shrink-0 ${config.colorClass}`} />
                    <span className="truncate">{config.label}</span>
                  </Button>
                );
              })}
            </PopoverContent>
          </Popover>

          <Link to="/scheduling/patterns">
            <Button
              variant="outline"
              size="sm"
            >
              <Repeat className="h-4 w-4 mr-2 text-gray-600" />
              Recurring Patterns
            </Button>
          </Link>
          <Link to="/scheduling/builder">
            <Button
              variant="outline"
              size="sm"
            >
              <Calendar className="h-4 w-4 mr-2 text-gray-600" />
              Schedule Builder
            </Button>
          </Link>
          <Link to="/scheduling/availability">
            <Button
              variant="outline"
              size="sm"
            >
              <Users className="h-4 w-4 mr-2 text-gray-600" />
              Staff Availability
            </Button>
          </Link>
          <div className="flex border border-input rounded-md overflow-hidden">
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className="rounded-none h-8 w-8"
            >
              <Grid className="h-4 w-4 text-gray-700" />
            </Button>
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className="rounded-none h-8 w-8"
            >
              <List className="h-4 w-4 text-gray-700" />
            </Button>
          </div>
        </div>
      </div>

      {/* Interactive Summary Cards */}
      {totalVisits > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SummaryCard
            title="Today"
            count={metrics.todayCount}
            icon={<Calendar className="h-5 w-5" />}
            color="blue"
            subtitle="Scheduled for today"
            isActive={activeSummaryFilter === 'today'}
            onClick={() =>
              setActiveSummaryFilter(activeSummaryFilter === 'today' ? null : 'today')
            }
          />
          <SummaryCard
            title="Upcoming"
            count={metrics.upcomingCount}
            icon={<Clock className="h-5 w-5" />}
            color="indigo"
            subtitle="Active upcoming"
            isActive={activeSummaryFilter === 'upcoming'}
            onClick={() =>
              setActiveSummaryFilter(activeSummaryFilter === 'upcoming' ? null : 'upcoming')
            }
          />
          <SummaryCard
            title="Unassigned"
            count={metrics.unassignedCount}
            icon={<AlertCircle className="h-5 w-5" />}
            color="yellow"
            subtitle="Needs caregiver"
            dataTestId="summary-card-unassigned"
            isActive={activeSummaryFilter === 'unassigned'}
            onClick={() =>
              setActiveSummaryFilter(activeSummaryFilter === 'unassigned' ? null : 'unassigned')
            }
          />
          <SummaryCard
            title="Completed"
            count={metrics.completedCount}
            icon={<CheckCircle className="h-5 w-5" />}
            color="green"
            subtitle="Visits finished"
            isActive={activeSummaryFilter === 'completed'}
            onClick={() =>
              setActiveSummaryFilter(activeSummaryFilter === 'completed' ? null : 'completed')
            }
          />
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search by client, caregiver, service, address, or visit #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-9 bg-white"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 h-6 w-6"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Button
              type="button"
              variant={activeSummaryFilter === 'unassigned' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() =>
                setActiveSummaryFilter(activeSummaryFilter === 'unassigned' ? null : 'unassigned')
              }
              aria-pressed={activeSummaryFilter === 'unassigned'}
              data-testid="unassigned-visits-filter-toggle"
              className="gap-1.5"
            >
              <UserX className="w-4 h-4 text-amber-600" />
              <span>Unassigned</span>
              <span className="ml-0.5 px-1.5 py-0.2 text-xs rounded-full bg-amber-100 text-amber-800 font-semibold">
                {metrics.unassignedCount}
              </span>
            </Button>

            <VisitFilters
              filters={advancedFilters}
              onFiltersChange={setAdvancedFilters}
              activeCount={activeAdvancedFilterCount}
            />

            {hasAnyFilterActive && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                title="Clear all active filters"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                <span className="hidden sm:inline">Clear All</span>
              </Button>
            )}
          </div>
        </div>

        {/* Active Filter Chips */}
        {hasAnyFilterActive && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border text-xs">
            <span className="text-muted-foreground font-medium">Active filters:</span>

            {activeSummaryFilter && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium capitalize">
                Tab: {activeSummaryFilter}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setActiveSummaryFilter(null)}
                  className="hover:text-inherit ml-0.5 h-3.5 w-3.5 p-0 hover:bg-transparent"
                  aria-label="Remove tab filter"
                >
                  <X className="w-3 h-3" />
                </Button>
              </span>
            )}

            {debouncedSearch && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-foreground font-medium">
                Search: &quot;{debouncedSearch}&quot;
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setSearchQuery('')}
                  className="hover:text-inherit ml-0.5 h-3.5 w-3.5 p-0 hover:bg-transparent"
                  aria-label="Remove search filter"
                >
                  <X className="w-3 h-3" />
                </Button>
              </span>
            )}

            {advancedFilters.status?.map((st) => (
              <span
                key={st}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground font-medium"
              >
                Status: {VISIT_STATUS_LABELS[st] || st}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() =>
                    setAdvancedFilters({
                      ...advancedFilters,
                      status: advancedFilters.status?.filter((s) => s !== st),
                    })
                  }
                  className="hover:text-inherit ml-0.5 h-3.5 w-3.5 p-0 hover:bg-transparent"
                  aria-label={`Remove status ${st} filter`}
                >
                  <X className="w-3 h-3" />
                </Button>
              </span>
            ))}

            {advancedFilters.visitType?.map((vt) => (
              <span
                key={vt}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground font-medium"
              >
                Type: {VISIT_TYPE_LABELS[vt] || vt}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() =>
                    setAdvancedFilters({
                      ...advancedFilters,
                      visitType: advancedFilters.visitType?.filter((t) => t !== vt),
                    })
                  }
                  className="hover:text-inherit ml-0.5 h-3.5 w-3.5 p-0 hover:bg-transparent"
                  aria-label={`Remove type ${vt} filter`}
                >
                  <X className="w-3 h-3" />
                </Button>
              </span>
            ))}

            {(advancedFilters.dateFrom ?? advancedFilters.dateTo) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground font-medium">
                Date: {String(advancedFilters.dateFrom ?? 'Any')} to {String(advancedFilters.dateTo ?? 'Any')}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() =>
                    setAdvancedFilters({
                      ...advancedFilters,
                      dateFrom: undefined,
                      dateTo: undefined,
                    })
                  }
                  className="hover:text-inherit ml-0.5 h-3.5 w-3.5 p-0 hover:bg-transparent"
                  aria-label="Remove date filter"
                >
                  <X className="w-3 h-3" />
                </Button>
              </span>
            )}

            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={clearAllFilters}
              className="font-medium ml-1 h-auto p-0"
            >
              Reset all
            </Button>
          </div>
        )}
      </div>

      {/* Visits List or Empty State */}
      {totalVisits === 0 && (
        <EmptyState
          title="No visits scheduled"
          description="Visits will appear here once they are scheduled in the system. Check back later or contact your coordinator to schedule visits."
          icon={<Calendar className="h-12 w-12 text-gray-400" />}
        />
      )}
      {totalVisits > 0 && filteredVisits.length === 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4 text-gray-500">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-gray-900">No visits match your filter</h3>
          <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
            Try adjusting your search query, status filters, or date range to see more results.
          </p>
          <div className="mt-4">
            <Button variant="outline" size="sm" onClick={clearAllFilters}>
              Reset Filters
            </Button>
          </div>
        </div>
      )}
      {totalVisits > 0 && filteredVisits.length > 0 && (
        <>
          <div
            data-testid="visit-list"
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
                : 'space-y-4'
            }
          >
            {visibleVisits.map((visit) => (
              <VisitCard
                key={visit.id}
                visit={visit}
                compact={viewMode === 'list'}
                onAssignCaregiver={setAssignDrawerVisit}
                onLastCaregiverClick={(v, caregiverId) =>
                  setAssigningVisit({ visit: v, caregiverId })
                }
              />
            ))}
          </div>

          {/* Pagination Controls */}
          {filteredCount > pageSize && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-4 rounded-lg border border-gray-200">
              <div className="flex items-center gap-2 text-sm text-gray-700">
                <span>
                  Showing <span className="font-semibold">{startIndex + 1}</span> to{' '}
                  <span className="font-semibold">{endIndex}</span> of{' '}
                  <span className="font-semibold">{filteredCount}</span> visits
                </span>
                {isLargeDataset && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                    <Zap className="h-3 w-3" />
                    Windowing Active
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Label htmlFor="pageSizeSelect" className="text-sm text-muted-foreground whitespace-nowrap">
                    Per page:
                  </Label>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(val) => {
                      setPageSize(Number(val));
                      setPage(1);
                    }}
                  >
                    <SelectTrigger id="pageSizeSelect" className="w-[70px] h-8 text-sm">
                      <SelectValue placeholder={String(pageSize)} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="25">25</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                      <SelectItem value="100">100</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setPage(1)}
                    disabled={currentPage === 1}
                    aria-label="First page"
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>

                  <span className="px-3 py-1 text-sm text-gray-700">
                    Page {currentPage} of {totalPages}
                  </span>

                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setPage(totalPages)}
                    disabled={currentPage === totalPages}
                    aria-label="Last page"
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <CreateVisitModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        initialVisitType={selectedVisitType}
        onSuccess={() => {
          void refetch();
        }}
      />

      <AssignCaregiverDrawer
        open={assignDrawerVisit !== null}
        visit={
          assignDrawerVisit
            ? {
                id: assignDrawerVisit.id,
                clientName:
                  assignDrawerVisit.clientFirstName && assignDrawerVisit.clientLastName
                    ? `${assignDrawerVisit.clientFirstName} ${assignDrawerVisit.clientLastName}`
                    : 'Client',
                scheduledDate:
                  typeof assignDrawerVisit.scheduledDate === 'string'
                    ? assignDrawerVisit.scheduledDate.split('T')[0]
                    : assignDrawerVisit.scheduledDate.toISOString().split('T')[0],
                startTime: assignDrawerVisit.scheduledStartTime,
                endTime: assignDrawerVisit.scheduledEndTime,
              }
            : null
        }
        caregivers={assignableCaregivers}
        onClose={() => setAssignDrawerVisit(null)}
        onAssigned={() => {
          void refetch();
        }}
      />

      {assigningVisit && (
        <MatchAssignCaregiverModal
          visit={assigningVisit.visit}
          clientName={
            assigningVisit.visit.clientFirstName && assigningVisit.visit.clientLastName
              ? `${assigningVisit.visit.clientFirstName} ${assigningVisit.visit.clientLastName}`
              : undefined
          }
          isOpen={true}
          preselectedCaregiverId={assigningVisit.caregiverId}
          onClose={() => setAssigningVisit(null)}
          onAssigned={() => {
            setAssigningVisit(null);
            void refetch();
          }}
        />
      )}
    </div>
  );
};
