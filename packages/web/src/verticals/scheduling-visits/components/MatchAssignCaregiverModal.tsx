import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  UserCheck,
  Calendar,
  Clock,
  Phone,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog.js';
import { Button } from '@/components/ui/button.js';
import { isRoleEligibleForVisitType } from '../utils/visitRoleEligibility.js';
import { Input } from '@/components/ui/input.js';
import { Badge } from '@/components/ui/badge.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import { Label } from '@/components/ui/label.js';
import { formatCalendarDate, toDateKey } from '@/core/utils';
import { useApiClient } from '@/core/hooks/index.js';
import { useCaregivers } from '@/verticals/caregivers/hooks/useCaregivers.js';
import type { CaregiverListItem } from '@/verticals/caregivers/types/caregiver.js';
import { useVisits, useAssignCaregiver } from '../hooks/useVisits.js';
import type { Visit } from '../types/index.js';
import {
  extractAvailabilityRecords,
  evaluateCaregiverAvailabilityStatus,
  getAvailabilitySortRank,
  type CaregiverAvailabilityRecord,
  type CaregiverAvailabilityStatus,
} from '../utils/caregiverAvailabilityStatus.js';

export interface MatchAssignCaregiverModalProps {
  visit: Visit;
  clientName?: string;
  isOpen: boolean;
  onClose: () => void;
  onAssigned?: (updatedVisit: Visit) => void;
  preselectedCaregiverId?: string;
}

function parseTimeToMinutes(timeStr: string | undefined): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function formatTimeDisplay(timeStr: string | undefined): string {
  if (!timeStr) return '--:--';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const hour = Number(parts[0]);
  const minute = parts[1];
  if (Number.isNaN(hour)) return timeStr;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${minute} ${period}`;
}

function hasTimeOverlap(
  startA: number | null,
  endA: number | null,
  startB: number | null,
  endB: number | null
): boolean {
  if (startA === null || endA === null || startB === null || endB === null) {
    return false;
  }
  return startA < endB && startB < endA;
}

interface CaregiverMatchRow {
  caregiver: CaregiverListItem;
  conflictingVisits: Visit[];
  hasConflict: boolean;
  availabilityStatus: CaregiverAvailabilityStatus | null;
}

export const MatchAssignCaregiverModal: React.FC<MatchAssignCaregiverModalProps> = ({
  visit,
  clientName,
  isOpen,
  onClose,
  onAssigned,
  preselectedCaregiverId,
}) => {
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [availableOnly, setAvailableOnly] = useState(!preselectedCaregiverId);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const visitDateKey = useMemo(() => {
    if (!visit.scheduledDate) return;
    return toDateKey(visit.scheduledDate);
  }, [visit.scheduledDate]);

  const {
    data: caregiversData,
    isLoading: isLoadingCaregivers,
    isError: isCaregiversError,
  } = useCaregivers({ status: ['ACTIVE'] }, 1, 100);

  const { data: dayVisitsData, isLoading: isLoadingVisits } = useVisits(
    visitDateKey
      ? {
          dateFrom: visitDateKey,
          dateTo: visitDateKey,
        }
      : undefined
  );

  const assignCaregiverMutation = useAssignCaregiver();

  const { data: availabilityMap = new Map<string, CaregiverAvailabilityRecord>() } = useQuery<
    Map<string, CaregiverAvailabilityRecord>
  >({
    queryKey: ['visits', 'caregiver-availability-range', visitDateKey],
    queryFn: async () => {
      if (!visitDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(visitDateKey)) {
        return new Map<string, CaregiverAvailabilityRecord>();
      }
      try {
        const response = await apiClient.get<unknown>(
          `/api/visits/caregivers/availability/range?startDate=${encodeURIComponent(visitDateKey)}&endDate=${encodeURIComponent(visitDateKey)}`
        );
        return extractAvailabilityRecords(response);
      } catch (err) {
        console.warn('Could not fetch caregiver availability range', err);
        return new Map<string, CaregiverAvailabilityRecord>();
      }
    },
    enabled: isOpen && Boolean(visitDateKey),
  });

  const visitStartMinutes = useMemo(
    () => parseTimeToMinutes(visit.scheduledStartTime),
    [visit.scheduledStartTime]
  );
  const visitEndMinutes = useMemo(
    () => parseTimeToMinutes(visit.scheduledEndTime),
    [visit.scheduledEndTime]
  );
  const visitDurationMinutes = useMemo(() => {
    if (visit.scheduledDuration && visit.scheduledDuration > 0) {
      return visit.scheduledDuration;
    }
    if (visitStartMinutes !== null && visitEndMinutes !== null) {
      let diff = visitEndMinutes - visitStartMinutes;
      if (diff <= 0) diff += 24 * 60;
      return diff;
    }
    return 60;
  }, [visit.scheduledDuration, visitStartMinutes, visitEndMinutes]);

  const candidates = useMemo<CaregiverMatchRow[]>(() => {
    const caregivers = caregiversData?.items ?? [];
    const dayVisits = (dayVisitsData ?? []).filter(
      (v) =>
        v.id !== visit.id &&
        v.status !== 'CANCELLED' &&
        Boolean(v.assignedCaregiverId)
    );

    const conflictsByCaregiver = new Map<string, Visit[]>();
    for (const v of dayVisits) {
      if (!v.assignedCaregiverId) continue;
      const otherStart = parseTimeToMinutes(v.scheduledStartTime);
      const otherEnd = parseTimeToMinutes(v.scheduledEndTime);
      if (hasTimeOverlap(visitStartMinutes, visitEndMinutes, otherStart, otherEnd)) {
        const list = conflictsByCaregiver.get(v.assignedCaregiverId) ?? [];
        list.push(v);
        conflictsByCaregiver.set(v.assignedCaregiverId, list);
      }
    }

    const normalizedQuery = searchQuery.trim().toLowerCase();

    return caregivers
      .map((caregiver) => {
        const conflictingVisits = conflictsByCaregiver.get(caregiver.id) ?? [];
        const hasConflict = conflictingVisits.length > 0;
        const availabilityStatus = evaluateCaregiverAvailabilityStatus({
          record: availabilityMap.get(caregiver.id),
          scheduledDate: visitDateKey ?? '',
          startTime: visit.scheduledStartTime,
          endTime: visit.scheduledEndTime,
          durationMinutes: visitDurationMinutes,
          hasVisitConflict: hasConflict,
        });
        return {
          caregiver,
          conflictingVisits,
          hasConflict,
          availabilityStatus,
        };
      })
      .filter((row) => {
        if (!isRoleEligibleForVisitType(visit?.visitType, row.caregiver.role)) {
          return false;
        }
        if (
          availableOnly &&
          (row.hasConflict ||
            (row.availabilityStatus !== null && row.availabilityStatus !== 'Available'))
        ) {
          return false;
        }
        if (!normalizedQuery) return true;
        const fullName = `${row.caregiver.firstName} ${row.caregiver.lastName}`.toLowerCase();
        const preferred = (row.caregiver.preferredName ?? '').toLowerCase();
        const email = row.caregiver.email.toLowerCase();
        const empNum = row.caregiver.employeeNumber.toLowerCase();
        const role = row.caregiver.role.toLowerCase();
        return (
          fullName.includes(normalizedQuery) ||
          preferred.includes(normalizedQuery) ||
          email.includes(normalizedQuery) ||
          empNum.includes(normalizedQuery) ||
          role.includes(normalizedQuery)
        );
      })
      .sort((a, b) => {
        if (preselectedCaregiverId) {
          const aMatch = a.caregiver.id === preselectedCaregiverId;
          const bMatch = b.caregiver.id === preselectedCaregiverId;
          if (aMatch && !bMatch) return -1;
          if (!aMatch && bMatch) return 1;
        }
        const rankDiff =
          getAvailabilitySortRank(a.availabilityStatus) -
          getAvailabilitySortRank(b.availabilityStatus);
        if (rankDiff !== 0) return rankDiff;
        const nameA = `${a.caregiver.firstName} ${a.caregiver.lastName}`;
        const nameB = `${b.caregiver.firstName} ${b.caregiver.lastName}`;
        return nameA.localeCompare(nameB);
      });
  }, [
    caregiversData,
    dayVisitsData,
    availabilityMap,
    visit.id,
    visitDateKey,
    visit.scheduledStartTime,
    visit.scheduledEndTime,
    visitStartMinutes,
    visitEndMinutes,
    visitDurationMinutes,
    searchQuery,
    availableOnly,
    preselectedCaregiverId,
  ]);

  const handleAssign = async (row: CaregiverMatchRow) => {
    setAssigningId(row.caregiver.id);
    setAssignError(null);
    try {
      const updated = await assignCaregiverMutation.mutateAsync({
        visitId: visit.id,
        caregiverId: row.caregiver.id,
        checkConflicts: !row.hasConflict,
      });
      toast.success(
        `Assigned ${row.caregiver.firstName} ${row.caregiver.lastName} to this visit`
      );
      onAssigned?.(updated);
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to assign caregiver';
      setAssignError(message);
      toast.error(message);
    } finally {
      setAssigningId(null);
    }
  };

  const handleOpenShiftMatching = () => {
    onClose();
    Promise.resolve(navigate('/shift-matching')).catch(() => {});
  };

  const isLoading = isLoadingCaregivers || isLoadingVisits;

  const renderCandidateList = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-12 text-sm text-gray-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Finding caregivers...
        </div>
      );
    }

    if (isCaregiversError) {
      return (
        <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-sm text-red-600">
          <AlertTriangle className="w-6 h-6 mb-2" />
          Failed to load caregivers. Please try again.
        </div>
      );
    }

    if (candidates.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
          <Users className="w-8 h-8 text-gray-300 mb-2" />
          <p className="text-sm font-medium text-gray-900">
            No matching caregivers found
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {availableOnly
              ? 'Try unchecking "Available only" or adjusting your search.'
              : 'Try adjusting your search query.'}
          </p>
        </div>
      );
    }

    return (
      <>
        {candidates.map((row) => {
          const { caregiver, hasConflict, conflictingVisits, availabilityStatus } = row;
          const isAssigning = assigningId === caregiver.id;
          const fullName = `${caregiver.firstName} ${caregiver.lastName}`;
          const buttonLabel = hasConflict ? 'Assign Anyway' : 'Assign';

          let statusBadge: React.ReactNode;
          if (hasConflict) {
            statusBadge = (
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-800 border-amber-200 text-[11px] flex items-center gap-1"
              >
                <AlertTriangle className="w-3 h-3" />
                Schedule Conflict
              </Badge>
            );
          } else if (availabilityStatus && availabilityStatus !== 'Available') {
            statusBadge = (
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-800 border-amber-200 text-[11px] flex items-center gap-1"
              >
                <AlertTriangle className="w-3 h-3" />
                {availabilityStatus}
              </Badge>
            );
          } else {
            statusBadge = (
              <Badge
                variant="outline"
                className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] flex items-center gap-1"
              >
                <CheckCircle2 className="w-3 h-3" />
                Available
              </Badge>
            );
          }

          const isPreselected =
            Boolean(preselectedCaregiverId) && caregiver.id === preselectedCaregiverId;

          return (
            <div
              key={caregiver.id}
              data-preselected={isPreselected ? 'true' : undefined}
              className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                isPreselected
                  ? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
                  : 'hover:bg-gray-50/80'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-gray-900 truncate">
                    {fullName}
                  </span>
                  {caregiver.role && (
                    <Badge variant="outline" className="text-[11px] font-normal">
                      {caregiver.role}
                    </Badge>
                  )}
                  {statusBadge}
                </div>
                <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
                  {caregiver.primaryPhone.number && (
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3 text-gray-400" />
                      {caregiver.primaryPhone.number}
                    </span>
                  )}
                  {caregiver.employmentType && (
                    <span>{caregiver.employmentType.replace(/_/g, ' ')}</span>
                  )}
                  {hasConflict && conflictingVisits[0] && (
                    <span className="text-amber-700">
                      Conflicts with{' '}
                      {formatTimeDisplay(conflictingVisits[0].scheduledStartTime)} –{' '}
                      {formatTimeDisplay(conflictingVisits[0].scheduledEndTime)}
                    </span>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                variant={hasConflict ? 'outline' : 'default'}
                disabled={assigningId !== null}
                onClick={() => {
                  void handleAssign(row);
                }}
              >
                {isAssigning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Assigning...
                  </>
                ) : (
                  buttonLabel
                )}
              </Button>
            </div>
          );
        })}
      </>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <UserCheck className="w-5 h-5 text-blue-600" />
            Match & Assign Caregiver
          </DialogTitle>
          <DialogDescription>
            Select an available caregiver to assign directly to this visit.
          </DialogDescription>
        </DialogHeader>

        {/* Visit Context Summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-900">
              {clientName ?? 'Client Visit'}
            </span>
            <span className="flex items-center gap-1 text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {visit.scheduledDate ? formatCalendarDate(visit.scheduledDate) : 'TBD'}
            </span>
            <span className="flex items-center gap-1 text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {formatTimeDisplay(visit.scheduledStartTime)} –{' '}
              {formatTimeDisplay(visit.scheduledEndTime)}
            </span>
          </div>
          {visit.serviceTypeName && (
            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
              {visit.serviceTypeName}
            </Badge>
          )}
        </div>

        {/* Search & Availability Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search caregivers by name, role, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
              aria-label="Search caregivers"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Checkbox
              id="match-available-only"
              checked={availableOnly}
              onCheckedChange={(checked) => setAvailableOnly(checked === true)}
            />
            <Label
              htmlFor="match-available-only"
              className="text-sm text-gray-700 cursor-pointer select-none"
            >
              Available only
            </Label>
          </div>
        </div>

        {/* Inline Assignment Error */}
        {assignError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{assignError}</span>
          </div>
        )}

        {/* Caregiver List */}
        <div className="flex-1 overflow-y-auto min-h-[240px] max-h-[400px] border border-gray-200 rounded-lg divide-y divide-gray-100">
          {renderCandidateList()}
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-blue-600 hover:text-blue-700"
            onClick={handleOpenShiftMatching}
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Open Shift Matching
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={assigningId !== null}
          >
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
