import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Play, Square, Pencil, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';

export interface TimeInOutBarProps {
  visitId: string;
  initialTimeIn?: string | Date | null;
  initialTimeOut?: string | Date | null;
  staffName?: string | null;
  disabled?: boolean;
  onTimeChange?: (payload: {
    timeIn: Date | null;
    timeOut: Date | null;
    staffInitials: string;
  }) => void;
}

function parseDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a Date in 12-hour non-military time (e.g. "9:05 AM", "2:30 PM").
 */
export function formatTime12Hour(date: Date): string {
  let hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const paddedMinutes = String(minutes).padStart(2, '0');
  return `${hours}:${paddedMinutes} ${ampm}`;
}

export function formatDurationMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function deriveStaffInitials(name?: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 4);
}

function toTimeInputValue(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function applyTimeInputValue(base: Date, value: string): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const next = new Date(base.getTime());
  next.setHours(hours, minutes, 0, 0);
  return next;
}

export const TimeInOutBar: React.FC<TimeInOutBarProps> = ({
  visitId,
  initialTimeIn,
  initialTimeOut,
  staffName,
  disabled = false,
  onTimeChange,
}) => {
  const [timeIn, setTimeIn] = useState<Date | null>(() => parseDate(initialTimeIn));
  const [timeOut, setTimeOut] = useState<Date | null>(() => parseDate(initialTimeOut));
  const [staffInitials, setStaffInitials] = useState<string>(() =>
    deriveStaffInitials(staffName)
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [draftTimeIn, setDraftTimeIn] = useState('');
  const [draftTimeOut, setDraftTimeOut] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);

  useEffect(() => {
    setTimeIn(parseDate(initialTimeIn));
    setTimeOut(parseDate(initialTimeOut));
    setIsAdjusting(false);
    setAdjustError(null);
  }, [visitId, initialTimeIn, initialTimeOut]);

  useEffect(() => {
    if (!staffInitials && staffName) {
      setStaffInitials(deriveStaffInitials(staffName));
    }
  }, [staffName, staffInitials]);

  const isActive = Boolean(timeIn && !timeOut);
  const isCompleted = Boolean(timeIn && timeOut);

  useEffect(() => {
    if (!isActive) return;
    setNow(new Date());
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(interval);
  }, [isActive]);

  const elapsedMinutes = useMemo(() => {
    if (!timeIn) return 0;
    return Math.max(0, Math.floor((now.getTime() - timeIn.getTime()) / 60000));
  }, [timeIn, now]);

  const completedDurationMinutes = useMemo(() => {
    if (!timeIn || !timeOut) return 0;
    return Math.max(0, Math.round((timeOut.getTime() - timeIn.getTime()) / 60000));
  }, [timeIn, timeOut]);

  const emitChange = (nextIn: Date | null, nextOut: Date | null, nextInitials: string) => {
    onTimeChange?.({ timeIn: nextIn, timeOut: nextOut, staffInitials: nextInitials });
  };

  const handleTimeIn = () => {
    const captured = new Date();
    setTimeIn(captured);
    setTimeOut(null);
    setNow(captured);
    setIsAdjusting(false);
    setAdjustError(null);
    emitChange(captured, null, staffInitials);
  };

  const handleTimeOut = () => {
    if (!timeIn) return;
    const captured = new Date();
    const resolvedOut = captured.getTime() >= timeIn.getTime() ? captured : new Date(timeIn.getTime());
    const resolvedInitials = staffInitials || deriveStaffInitials(staffName);
    setTimeOut(resolvedOut);
    setStaffInitials(resolvedInitials);
    setIsAdjusting(false);
    setAdjustError(null);
    emitChange(timeIn, resolvedOut, resolvedInitials);
  };

  const handleOpenAdjust = () => {
    if (!timeIn) return;
    setDraftTimeIn(toTimeInputValue(timeIn));
    setDraftTimeOut(timeOut ? toTimeInputValue(timeOut) : '');
    setAdjustError(null);
    setIsAdjusting(true);
  };

  const handleSaveAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeIn) return;
    const nextIn = applyTimeInputValue(timeIn, draftTimeIn);
    if (!nextIn) {
      setAdjustError('Enter a valid time in.');
      return;
    }
    if (isCompleted && timeOut) {
      const nextOut = applyTimeInputValue(timeOut, draftTimeOut);
      if (!nextOut) {
        setAdjustError('Enter a valid time out.');
        return;
      }
      if (nextOut.getTime() < nextIn.getTime()) {
        setAdjustError('Time out must be after time in.');
        return;
      }
      setTimeIn(nextIn);
      setTimeOut(nextOut);
      setIsAdjusting(false);
      setAdjustError(null);
      emitChange(nextIn, nextOut, staffInitials);
      return;
    }
    setTimeIn(nextIn);
    setIsAdjusting(false);
    setAdjustError(null);
    emitChange(nextIn, timeOut, staffInitials);
  };

  const handleInitialsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value.toUpperCase().slice(0, 6);
    setStaffInitials(next);
    emitChange(timeIn, timeOut, next);
  };

  let barState: 'idle' | 'active' | 'completed' = 'idle';
  if (isCompleted) barState = 'completed';
  else if (isActive) barState = 'active';

  return (
    <div
      data-testid="time-in-out-bar"
      data-state={barState}
      className="rounded-xl border border-gray-200 bg-white px-5 py-3.5 shadow-sm"
    >
      {/* Idle State */}
      {!timeIn && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-gray-600">
            <Clock className="w-4 h-4 text-gray-400" />
            <span>Not checked in yet. Tap Time In when you arrive.</span>
          </div>
          <Button
            type="button"
            onClick={handleTimeIn}
            disabled={disabled}
            data-testid="time-in-button"
            className="min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6"
          >
            <Play className="w-4 h-4 mr-2" />
            Time In
          </Button>
        </div>
      )}

      {/* Active State */}
      {isActive && timeIn && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                <Clock className="w-4 h-4 text-indigo-600" />
                Checked in at {formatTime12Hour(timeIn)}
              </span>
              <span
                data-testid="live-elapsed-timer"
                className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
                Live · {formatDurationMinutes(elapsedMinutes)}
              </span>
              {!isAdjusting && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleOpenAdjust}
                  data-testid="adjust-time-link"
                  className="h-auto p-0 text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  <Pencil className="w-3 h-3 mr-1" />
                  Adjust time
                </Button>
              )}
            </div>

            <Button
              type="button"
              onClick={handleTimeOut}
              disabled={disabled}
              data-testid="time-out-button"
              className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6"
            >
              <Square className="w-4 h-4 mr-2" />
              Time Out
            </Button>
          </div>

          {isAdjusting && (
            <form
              onSubmit={handleSaveAdjust}
              data-testid="adjust-time-form"
              className="flex flex-wrap items-end gap-3 pt-2 border-t border-gray-100"
            >
              <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
                Time In
                <Input
                  type="time"
                  value={draftTimeIn}
                  onChange={(e) => setDraftTimeIn(e.target.value)}
                  data-testid="adjust-time-in-input"
                  className="h-9 w-36"
                  required
                />
              </label>
              <Button type="submit" size="sm" data-testid="save-adjusted-time-button">
                <Check className="w-3.5 h-3.5 mr-1" />
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsAdjusting(false)}
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Cancel
              </Button>
              {adjustError && (
                <span className="text-xs text-red-600 font-medium">{adjustError}</span>
              )}
            </form>
          )}
        </div>
      )}

      {/* Completed State */}
      {isCompleted && timeIn && timeOut && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span
                data-testid="completed-time-summary"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900"
              >
                <Clock className="w-4 h-4 text-emerald-600" />
                {formatTime12Hour(timeIn)} to {formatTime12Hour(timeOut)} (
                {formatDurationMinutes(completedDurationMinutes)})
              </span>
              {!isAdjusting && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleOpenAdjust}
                  data-testid="adjust-times-link"
                  className="h-auto p-0 text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  <Pencil className="w-3 h-3 mr-1" />
                  Adjust times
                </Button>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-gray-600">
              <span>Staff Initials</span>
              <Input
                type="text"
                value={staffInitials}
                onChange={handleInitialsChange}
                aria-label="Staff Initials"
                placeholder="Initials"
                data-testid="staff-initials-input"
                className="h-9 w-24 text-center font-semibold uppercase"
                maxLength={6}
              />
            </label>
          </div>

          {isAdjusting && (
            <form
              onSubmit={handleSaveAdjust}
              data-testid="adjust-times-form"
              className="flex flex-wrap items-end gap-3 pt-2 border-t border-gray-100"
            >
              <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
                Time In
                <Input
                  type="time"
                  value={draftTimeIn}
                  onChange={(e) => setDraftTimeIn(e.target.value)}
                  data-testid="adjust-time-in-input"
                  className="h-9 w-36"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
                Time Out
                <Input
                  type="time"
                  value={draftTimeOut}
                  onChange={(e) => setDraftTimeOut(e.target.value)}
                  data-testid="adjust-time-out-input"
                  className="h-9 w-36"
                  required
                />
              </label>
              <Button type="submit" size="sm" data-testid="save-adjusted-time-button">
                <Check className="w-3.5 h-3.5 mr-1" />
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsAdjusting(false)}
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Cancel
              </Button>
              {adjustError && (
                <span className="text-xs text-red-600 font-medium">{adjustError}</span>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
};
