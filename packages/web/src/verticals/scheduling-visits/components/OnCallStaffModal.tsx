import React, { useState, useEffect, useCallback } from 'react';
import { PhoneCall, RefreshCw, Calendar, Clock, ShieldAlert } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog.js';
import { Button } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { useAuth } from '@/core/hooks';

export interface OnCallShiftSummary {
  id: string;
  caregiverId: string;
  caregiverName?: string;
  backupCaregiverId?: string | null;
  backupCaregiverName?: string | null;
  periodType: 'WEEKDAY' | 'WEEKEND' | 'HOLIDAY' | 'OVERNIGHT' | 'CUSTOM';
  startDateTime: string;
  endDateTime: string;
  status: string;
  notes?: string | null;
}

interface OnCallStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getAuthHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const OnCallStaffModal: React.FC<OnCallStaffModalProps> = ({ isOpen, onClose }) => {
  const { token } = useAuth();
  const [currentOnCall, setCurrentOnCall] = useState<OnCallShiftSummary | null>(null);
  const [shifts, setShifts] = useState<OnCallShiftSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchOnCallData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const now = new Date();
      const startDate = now.toISOString();
      const endDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const headers = getAuthHeaders(token);

      const [currentRes, shiftsRes] = await Promise.all([
        fetch('/api/scheduling/on-call/current', { headers, credentials: 'include' }),
        fetch(
          `/api/scheduling/on-call/shifts?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
          { headers, credentials: 'include' }
        ),
      ]);

      if (!currentRes.ok && !shiftsRes.ok) {
        throw new Error(`Failed to load on-call staff (${currentRes.status})`);
      }

      if (currentRes.ok) {
        const currentJson = (await currentRes.json()) as {
          currentOnCall?: OnCallShiftSummary | null;
        };
        setCurrentOnCall(currentJson.currentOnCall ?? null);
      }

      if (shiftsRes.ok) {
        const shiftsJson = (await shiftsRes.json()) as {
          shifts?: OnCallShiftSummary[];
        };
        setShifts(shiftsJson.shifts ?? []);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load on-call staff roster'
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isOpen) {
      void fetchOnCallData();
    }
  }, [isOpen, fetchOnCallData]);

  const renderCurrentOnCall = () => {
    if (isLoading) {
      return <p className="text-sm text-slate-500">Loading current on-call coverage...</p>;
    }
    if (!currentOnCall) {
      return (
        <p className="text-sm text-slate-500">No active on-call caregiver scheduled right now.</p>
      );
    }
    return (
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-900">
            {currentOnCall.caregiverName ?? `Caregiver ${currentOnCall.caregiverId.slice(0, 8)}`}
          </p>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
            <Clock className="h-3.5 w-3.5" />
            {formatDateTime(currentOnCall.startDateTime)} –{' '}
            {formatDateTime(currentOnCall.endDateTime)}
          </p>
        </div>
        <Badge variant="outline">{currentOnCall.periodType}</Badge>
      </div>
    );
  };

  const renderUpcomingShifts = () => {
    if (isLoading) {
      return <p className="text-sm text-slate-500">Loading upcoming shifts...</p>;
    }
    if (shifts.length === 0) {
      return (
        <p className="text-sm text-slate-500 rounded-lg border border-dashed p-4 text-center">
          No on-call shifts scheduled for the next 7 days.
        </p>
      );
    }
    return (
      <div className="space-y-2">
        {shifts.map((shift) => (
          <div
            key={shift.id}
            className="rounded-lg border p-3 flex items-center justify-between gap-3"
            data-testid="on-call-shift-row"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                {shift.caregiverName ?? `Caregiver ${shift.caregiverId.slice(0, 8)}`}
              </p>
              <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                <Calendar className="h-3.5 w-3.5" />
                {formatDateTime(shift.startDateTime)} – {formatDateTime(shift.endDateTime)}
              </p>
            </div>
            <Badge variant="secondary">{shift.periodType}</Badge>
          </div>
        ))}
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-2xl max-h-[85vh] overflow-y-auto"
        data-testid="on-call-staff-modal"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PhoneCall className="h-5 w-5 text-emerald-600" />
            On-Call Staff
          </DialogTitle>
          <DialogDescription>
            View current on-call caregiver coverage and upcoming on-call shifts for the next 7 days.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchOnCallData();
            }}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {errorMessage && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-4">
          <div className="rounded-lg border bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-800 mb-2">Current On-Call Coverage</h3>
            {renderCurrentOnCall()}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-800 mb-2">
              Upcoming On-Call Shifts (Next 7 Days)
            </h3>
            {renderUpcomingShifts()}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
