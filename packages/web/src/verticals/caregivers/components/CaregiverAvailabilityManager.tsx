/* eslint-disable @typescript-eslint/no-unnecessary-condition, @typescript-eslint/prefer-optional-chain, sonarjs/no-nested-conditional */
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Clock, Plus, RefreshCw, Save, Trash2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { Badge } from '@/components/ui/badge.js';
import { LoadingSpinner, ErrorMessage } from '@/core/components/index.js';
import { useApiClient } from '@/core/hooks/index.js';
import type { WeeklyAvailability, DayAvailability } from '../types/index.js';
import type { BookedVisitConflict } from '../services/caregiver-availability-api.js';
import { getMondayOfCurrentWeek } from '../utils/schedule-helpers.js';
import { DayAvailabilityEditor } from './DayAvailabilityEditor.js';
import { WeekPicker } from './WeekPicker.js';
import { ConflictBanner } from './ConflictBanner.js';

export interface BlackoutDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason?: string;
}

export interface CaregiverAvailabilityPayload {
  schedule?: WeeklyAvailability;
  templateSchedule?: WeeklyAvailability;
  maxHoursPerWeek?: number | null;
  blackoutDates?: BlackoutDateRange[];
  weekStart?: string;
  expectedVersion?: number;
}

export interface CaregiverAvailabilityResponse {
  schedule: WeeklyAvailability;
  maxHoursPerWeek?: number | null;
  blackoutDates?: BlackoutDateRange[];
  source?: 'TEMPLATE' | 'OVERRIDE';
  weekStart?: string;
  version?: number;
  conflicts?: BookedVisitConflict[];
}

export interface CaregiverAvailabilityManagerProps {
  caregiverId: string;
  readOnly?: boolean;
}

type EditorMode = 'template' | 'override';

const DAYS: Array<{ key: keyof WeeklyAvailability; label: string }> = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

const DEFAULT_SCHEDULE: WeeklyAvailability = {
  monday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
  tuesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
  wednesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
  thursday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
  friday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
  saturday: { available: false, timeSlots: [] },
  sunday: { available: false, timeSlots: [] },
};

function normalizeDateInput(value: string): string {
  if (!value) return '';
  return value.includes('T') ? value.split('T')[0]! : value;
}

interface DraftState {
  scopeKey: string;
  schedule: WeeklyAvailability;
  maxHoursPerWeek: string;
  blackoutDates: BlackoutDateRange[];
}

export const CaregiverAvailabilityManager: React.FC<CaregiverAvailabilityManagerProps> = ({
  caregiverId,
  readOnly = false,
}) => {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<EditorMode>('template');
  const [weekStart, setWeekStart] = useState<string>(getMondayOfCurrentWeek);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [conflicts, setConflicts] = useState<BookedVisitConflict[]>([]);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  // New blackout / PTO entry form state
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [newReason, setNewReason] = useState('');
  const [blackoutError, setBlackoutError] = useState<string | null>(null);

  const scopeKey = mode === 'template' ? 'template' : `override:${weekStart}`;
  const queryKey = ['caregiver-availability', caregiverId, mode, mode === 'override' ? weekStart : 'default'];

  const {
    data: serverData,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery<CaregiverAvailabilityResponse>({
    queryKey,
    queryFn: async () => {
      const endpoint =
        mode === 'override'
          ? `/api/caregivers/${caregiverId}/availability?${new URLSearchParams({ weekStart }).toString()}`
          : `/api/caregivers/${caregiverId}/availability`;
      return apiClient.get<CaregiverAvailabilityResponse>(endpoint);
    },
    enabled: Boolean(caregiverId),
    staleTime: 30000,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: CaregiverAvailabilityPayload) => {
      return apiClient.put<CaregiverAvailabilityResponse>(
        `/api/caregivers/${caregiverId}/availability`,
        payload
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['caregiver-availability', caregiverId],
      });
    },
  });

  const baseSchedule = serverData?.schedule ?? DEFAULT_SCHEDULE;
  const baseMaxHours =
    serverData?.maxHoursPerWeek !== undefined && serverData?.maxHoursPerWeek !== null
      ? String(serverData.maxHoursPerWeek)
      : '';
  const baseBlackoutDates: BlackoutDateRange[] = (serverData?.blackoutDates ?? []).map((b) => ({
    startDate: normalizeDateInput(b.startDate),
    endDate: normalizeDateInput(b.endDate),
    ...(b.reason ? { reason: b.reason } : {}),
  }));

  const isDraftActive = draft?.scopeKey === scopeKey;
  const currentSchedule = isDraftActive ? draft.schedule : baseSchedule;
  const currentMaxHours = isDraftActive ? draft.maxHoursPerWeek : baseMaxHours;
  const currentBlackoutDates = isDraftActive ? draft.blackoutDates : baseBlackoutDates;

  const ensureDraft = (): DraftState => {
    if (draft && draft.scopeKey === scopeKey) {
      return draft;
    }
    return {
      scopeKey,
      schedule: baseSchedule,
      maxHoursPerWeek: baseMaxHours,
      blackoutDates: baseBlackoutDates,
    };
  };

  const handleModeChange = (nextMode: EditorMode) => {
    setMode(nextMode);
    setDraft(null);
    setConflicts([]);
    setStatusNotice(null);
  };

  const handleWeekChange = (nextWeek: string) => {
    setWeekStart(nextWeek);
    setDraft(null);
    setConflicts([]);
    setStatusNotice(null);
  };

  const handleDayChange = (dayKey: keyof WeeklyAvailability, updated: DayAvailability) => {
    const current = ensureDraft();
    setDraft({
      ...current,
      schedule: {
        ...current.schedule,
        [dayKey]: updated,
      },
    });
  };

  const handleMaxHoursChange = (value: string) => {
    const current = ensureDraft();
    setDraft({
      ...current,
      maxHoursPerWeek: value,
    });
  };

  const handleAddBlackoutDate = () => {
    setBlackoutError(null);
    if (!newStartDate || !newEndDate) {
      setBlackoutError('Both start date and end date are required.');
      return;
    }
    if (newStartDate > newEndDate) {
      setBlackoutError('Start date must be on or before end date.');
      return;
    }

    const trimmedReason = newReason.trim();
    const nextEntry: BlackoutDateRange = {
      startDate: newStartDate,
      endDate: newEndDate,
      ...(trimmedReason ? { reason: trimmedReason } : {}),
    };

    const current = ensureDraft();
    setDraft({
      ...current,
      blackoutDates: [...current.blackoutDates, nextEntry],
    });
    setNewStartDate('');
    setNewEndDate('');
    setNewReason('');
  };

  const handleRemoveBlackoutDate = (index: number) => {
    const current = ensureDraft();
    setDraft({
      ...current,
      blackoutDates: current.blackoutDates.filter((_, i) => i !== index),
    });
  };

  const parsedMaxHours =
    currentMaxHours.trim() === '' ? null : Number(currentMaxHours);
  const hasMaxHoursError =
    parsedMaxHours !== null &&
    (Number.isNaN(parsedMaxHours) || parsedMaxHours < 0 || parsedMaxHours > 168);

  const hasSlotErrors = DAYS.some(({ key }) => {
    const day = currentSchedule[key];
    if (!day?.available || !day.timeSlots) return false;
    return day.timeSlots.some((s) => Boolean(s.startTime && s.endTime && s.startTime >= s.endTime));
  });

  const handleSave = async () => {
    if (readOnly || hasSlotErrors || hasMaxHoursError) return;
    setStatusNotice(null);

    const maxHoursChanged = currentMaxHours !== baseMaxHours;
    const blackoutDatesChanged =
      JSON.stringify(currentBlackoutDates) !== JSON.stringify(baseBlackoutDates);

    const payload: CaregiverAvailabilityPayload = {
      ...(mode === 'override'
        ? {
            schedule: currentSchedule,
            weekStart,
            ...(maxHoursChanged ? { maxHoursPerWeek: parsedMaxHours } : {}),
            ...(blackoutDatesChanged ? { blackoutDates: currentBlackoutDates } : {}),
          }
        : {
            templateSchedule: currentSchedule,
            maxHoursPerWeek: parsedMaxHours,
            blackoutDates: currentBlackoutDates,
          }),
      ...(serverData?.version !== undefined ? { expectedVersion: serverData.version } : {}),
    };

    try {
      await saveMutation.mutateAsync(payload);
      setConflicts([]);
      setDraft(null);
      setStatusNotice({
        type: 'success',
        message:
          mode === 'override'
            ? `Weekly override for ${weekStart} saved successfully.`
            : 'Default availability and PTO saved successfully.',
      });
      toast.success('Caregiver availability saved');
    } catch (err: unknown) {
      const errorObj = err as {
        code?: string;
        message?: string;
        status?: number;
        response?: { data?: { code?: string; message?: string; conflicts?: BookedVisitConflict[] } };
      };
      const apiData = errorObj.response?.data;
      const code = apiData?.code ?? errorObj.code;

      if (code === 'AVAILABILITY_CONFLICT_BOOKED_VISITS') {
        setConflicts(apiData?.conflicts ?? []);
        setStatusNotice({
          type: 'error',
          message: 'Availability changes conflict with existing booked visits.',
        });
      } else if (code === 'VERSION_MISMATCH' || errorObj.status === 409) {
        setDraft(null);
        setStatusNotice({
          type: 'info',
          message: 'Availability was updated elsewhere. The latest schedule has been reloaded.',
        });
        void refetch();
      } else {
        const message = apiData?.message ?? errorObj.message ?? 'Failed to save caregiver availability.';
        setStatusNotice({ type: 'error', message });
        toast.error(message);
      }
    }
  };

  return (
    <div className="space-y-6" data-testid="caregiver-availability-manager">
      {/* Mode selector & Save controls */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-4">
          <div>
            <CardTitle className="text-lg font-medium">Weekly Availability</CardTitle>
            <CardDescription>
              Manage default recurring hours or set an override for a specific week.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-1" role="group" aria-label="Availability scope">
              <Button
                type="button"
                variant={mode === 'template' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => handleModeChange('template')}
                data-testid="mode-template-btn"
              >
                Default Template
              </Button>
              <Button
                type="button"
                variant={mode === 'override' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => handleModeChange('override')}
                data-testid="mode-override-btn"
              >
                Week Override
              </Button>
            </div>
            {!readOnly && (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                disabled={isLoading || saveMutation.isPending || hasSlotErrors || hasMaxHoursError}
                data-testid="save-availability-btn"
              >
                {saveMutation.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-1.5" />
                    Save Changes
                  </>
                )}
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {mode === 'override' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
              <WeekPicker
                currentWeekStart={weekStart}
                onWeekChange={handleWeekChange}
                disabled={isLoading || saveMutation.isPending}
              />
              {serverData?.source && (
                <Badge variant={serverData.source === 'OVERRIDE' ? 'default' : 'secondary'}>
                  {serverData.source === 'OVERRIDE' ? 'Custom Override' : 'Using Default Template'}
                </Badge>
              )}
            </div>
          )}

          {statusNotice && (
            <div
              role="status"
              className={`rounded-md border px-3 py-2 text-sm flex items-center gap-2 ${
                statusNotice.type === 'success'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : statusNotice.type === 'info'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-red-50 border-red-200 text-red-800'
              }`}
              data-testid="availability-status-notice"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{statusNotice.message}</span>
            </div>
          )}

          {conflicts.length > 0 && <ConflictBanner conflicts={conflicts} />}

          {isLoading ? (
            <div className="flex justify-center py-8">
              <LoadingSpinner size="md" />
            </div>
          ) : loadError ? (
            <ErrorMessage
              message={loadError instanceof Error ? loadError.message : 'Failed to load availability'}
              retry={() => {
                void refetch();
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {DAYS.map(({ key, label }) => (
                <DayAvailabilityEditor
                  key={key}
                  dayName={key}
                  dayLabel={label}
                  availability={currentSchedule[key] ?? { available: false, timeSlots: [] }}
                  disabled={readOnly || saveMutation.isPending}
                  onChange={(updated) => handleDayChange(key, updated)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weekly Hour Cap */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-medium flex items-center gap-2">
            <Clock className="h-4 w-4 text-gray-500" />
            Weekly Hour Limit
          </CardTitle>
          <CardDescription>
            Maximum scheduled hours per week for overtime prevention and workload balancing.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="max-hours-per-week">Max Hours Per Week</Label>
            <Input
              id="max-hours-per-week"
              type="number"
              min={0}
              max={168}
              step={1}
              placeholder="e.g., 40"
              value={currentMaxHours}
              disabled={readOnly || isLoading || saveMutation.isPending}
              onChange={(e) => handleMaxHoursChange(e.target.value)}
              aria-label="Max Hours Per Week"
              data-testid="max-hours-input"
            />
            {hasMaxHoursError && (
              <p className="text-xs text-red-600" role="alert">
                Max hours per week must be between 0 and 168.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Blackout Dates / PTO */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-medium flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-gray-500" />
            Blackout Dates / PTO
          </CardTitle>
          <CardDescription>
            Record planned time off or unavailable date ranges. Use operational labels only (no PHI).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!readOnly && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end p-3 rounded-lg border border-gray-200 bg-gray-50">
              <div className="space-y-1">
                <Label htmlFor="blackout-start-date" className="text-xs">
                  Start Date
                </Label>
                <Input
                  id="blackout-start-date"
                  type="date"
                  value={newStartDate}
                  onChange={(e) => setNewStartDate(e.target.value)}
                  disabled={isLoading || saveMutation.isPending}
                  data-testid="blackout-start-input"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="blackout-end-date" className="text-xs">
                  End Date
                </Label>
                <Input
                  id="blackout-end-date"
                  type="date"
                  value={newEndDate}
                  onChange={(e) => setNewEndDate(e.target.value)}
                  disabled={isLoading || saveMutation.isPending}
                  data-testid="blackout-end-input"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="blackout-reason" className="text-xs">
                  Reason (optional)
                </Label>
                <Input
                  id="blackout-reason"
                  type="text"
                  placeholder="e.g., PTO, Training"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  disabled={isLoading || saveMutation.isPending}
                  data-testid="blackout-reason-input"
                />
              </div>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleAddBlackoutDate}
                  disabled={isLoading || saveMutation.isPending}
                  data-testid="add-blackout-btn"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add PTO
                </Button>
              </div>
            </div>
          )}

          {blackoutError && (
            <p className="text-xs text-red-600" role="alert" data-testid="blackout-error">
              {blackoutError}
            </p>
          )}

          {currentBlackoutDates.length === 0 ? (
            <p className="text-sm text-gray-500" data-testid="blackout-empty">
              No blackout dates or PTO scheduled.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 border rounded-lg" data-testid="blackout-list">
              {currentBlackoutDates.map((item, index) => (
                <li
                  key={`${item.startDate}-${item.endDate}-${index}`}
                  className="flex items-center justify-between px-3 py-2.5 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {item.startDate} &ndash; {item.endDate}
                    </span>
                    {item.reason && (
                      <Badge variant="secondary" className="text-xs">
                        {item.reason}
                      </Badge>
                    )}
                  </div>
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveBlackoutDate(index)}
                      disabled={saveMutation.isPending}
                      aria-label={`Remove PTO ${item.startDate} to ${item.endDate}`}
                      className="text-gray-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
