import React, { useState } from 'react';
import { CalendarClock, Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useClientPreferredSchedule,
  useUpdateClientPreferredSchedule,
} from '../hooks/useClients';
import type {
  PreferredScheduleDay,
  PreferredScheduleWindow,
} from '../types';

const DAYS_OF_WEEK: { value: PreferredScheduleDay; label: string }[] = [
  { value: 'SUN', label: 'Sunday' },
  { value: 'MON', label: 'Monday' },
  { value: 'TUE', label: 'Tuesday' },
  { value: 'WED', label: 'Wednesday' },
  { value: 'THU', label: 'Thursday' },
  { value: 'FRI', label: 'Friday' },
  { value: 'SAT', label: 'Saturday' },
];

const DAY_LABEL_MAP: Record<PreferredScheduleDay, string> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
  SAT: 'Sat',
  SUN: 'Sun',
};

interface ClientPreferredScheduleCardProps {
  clientId: string;
  readOnly?: boolean;
  compact?: boolean;
}

export const ClientPreferredScheduleCard: React.FC<ClientPreferredScheduleCardProps> = ({
  clientId,
  readOnly = false,
  compact = false,
}) => {
  const { data: schedule, isLoading } = useClientPreferredSchedule(clientId);
  const updateMutation = useUpdateClientPreferredSchedule();

  const [isEditing, setIsEditing] = useState(false);
  const [windows, setWindows] = useState<PreferredScheduleWindow[]>([]);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const startEditing = () => {
    setWindows(schedule?.windows ? [...schedule.windows] : []);
    setNotes(schedule?.notes ?? '');
    setValidationError(null);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setValidationError(null);
  };

  const addWindow = () => {
    setWindows((prev) => [
      ...prev,
      { dayOfWeek: 'MON', startTime: '09:00', endTime: '12:00' },
    ]);
  };

  const removeWindow = (index: number) => {
    setWindows((prev) => prev.filter((_, i) => i !== index));
  };

  const updateWindow = (
    index: number,
    patch: Partial<PreferredScheduleWindow>
  ) => {
    setWindows((prev) =>
      prev.map((w, i) => (i === index ? { ...w, ...patch } : w))
    );
  };

  const handleSave = async () => {
    for (const w of windows) {
      if (!w.startTime || !w.endTime || w.startTime >= w.endTime) {
        setValidationError('Each time window must have an end time after start time.');
        return;
      }
    }
    setValidationError(null);
    await updateMutation.mutateAsync({
      clientId,
      input: {
        windows,
        notes: notes.trim() || undefined,
      },
    });
    setIsEditing(false);
  };

  const savedWindows = schedule?.windows ?? [];
  const savedNotes = schedule?.notes;

  if (compact && readOnly) {
    if (isLoading || (savedWindows.length === 0 && !savedNotes)) {
      return null;
    }
    return (
      <div
        className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-950"
        data-testid="preferred-schedule-reference"
      >
        <div className="mb-2 flex items-center gap-2 font-medium">
          <CalendarClock className="h-4 w-4 text-blue-600" />
          <span>Client Preferred Schedule (Reference Only)</span>
        </div>
        {savedWindows.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {savedWindows.map((w, idx) => (
              <Badge
                key={`${w.dayOfWeek}-${w.startTime}-${w.endTime}-${idx}`}
                variant="secondary"
                className="bg-white text-blue-900 border border-blue-200"
              >
                {DAY_LABEL_MAP[w.dayOfWeek]} {w.startTime}–{w.endTime}
              </Badge>
            ))}
          </div>
        )}
        {savedNotes && (
          <p className="mt-2 text-xs text-blue-800">{savedNotes}</p>
        )}
      </div>
    );
  }

  return (
    <Card data-testid="client-preferred-schedule-card">
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg font-medium">
            <CalendarClock className="h-5 w-5 text-blue-600" />
            Preferred Schedule
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Reference only — saving does not create visits.
          </p>
        </div>
        {!readOnly && !isEditing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={startEditing}
            disabled={isLoading}
          >
            <Pencil className="mr-1 h-4 w-4" />
            Edit
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {(() => {
          if (isLoading) {
            return <p className="text-sm text-muted-foreground">Loading preferred schedule...</p>;
          }
          if (isEditing) {
            return (
          <div className="space-y-4">
            <div className="space-y-2">
              {windows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No preferred time windows added yet.
                </p>
              ) : (
                windows.map((w, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <Select
                      value={w.dayOfWeek}
                      onValueChange={(value) =>
                        updateWindow(idx, {
                          dayOfWeek: value as PreferredScheduleDay,
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label={`Preferred day ${idx + 1}`}
                        className="h-9 w-[140px]"
                      >
                        <SelectValue placeholder="Day" />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS_OF_WEEK.map((d) => (
                          <SelectItem key={d.value} value={d.value}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="time"
                      aria-label={`Start time ${idx + 1}`}
                      value={w.startTime}
                      onChange={(e) =>
                        updateWindow(idx, { startTime: e.target.value })
                      }
                      className="w-32"
                    />
                    <span className="text-sm text-muted-foreground">to</span>
                    <Input
                      type="time"
                      aria-label={`End time ${idx + 1}`}
                      value={w.endTime}
                      onChange={(e) =>
                        updateWindow(idx, { endTime: e.target.value })
                      }
                      className="w-32"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeWindow(idx)}
                      aria-label={`Remove window ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addWindow}
              >
                <Plus className="mr-1 h-4 w-4" />
                Add Window
              </Button>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="preferred-schedule-notes"
                className="text-sm font-medium"
              >
                Scheduling Preference Notes
              </label>
              <Textarea
                id="preferred-schedule-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional reference notes for schedulers (e.g., prefers morning visits)"
                maxLength={500}
                rows={2}
              />
            </div>

            {validationError && (
              <p className="text-sm text-destructive">{validationError}</p>
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => { void handleSave(); }}
                disabled={updateMutation.isPending}
              >
                <Check className="mr-1 h-4 w-4" />
                Save Schedule
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={cancelEditing}
                disabled={updateMutation.isPending}
              >
                <X className="mr-1 h-4 w-4" />
                Cancel
              </Button>
            </div>
          </div>
            );
          }
          if (savedWindows.length === 0 && !savedNotes) {
            return (
              <p className="text-sm text-muted-foreground">
                No preferred schedule recorded.
              </p>
            );
          }
          return (
          <div className="space-y-2">
            {savedWindows.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedWindows.map((w, idx) => (
                  <Badge
                    key={`${w.dayOfWeek}-${w.startTime}-${w.endTime}-${idx}`}
                    variant="secondary"
                  >
                    {DAY_LABEL_MAP[w.dayOfWeek]} {w.startTime}–{w.endTime}
                  </Badge>
                ))}
              </div>
            )}
            {savedNotes && (
              <p className="text-sm text-muted-foreground">{savedNotes}</p>
            )}
          </div>
          );
        })()}
      </CardContent>
    </Card>
  );
};
