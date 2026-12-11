import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, UserCheck, User, Search, CheckCircle2, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { useVisitApi } from '../hooks/useVisits';

export interface AssignableCaregiver {
  id: string;
  name: string;
  role?: string;
  availableToday: boolean;
}

export interface AssignableVisitSummary {
  id: string;
  clientName: string;
  scheduledDate?: string;
  startTime?: string;
  endTime?: string;
}

export interface AssignCaregiverDrawerProps {
  open: boolean;
  visit: AssignableVisitSummary | null;
  caregivers: AssignableCaregiver[];
  isLoadingCaregivers?: boolean;
  onClose: () => void;
  onAssign?: (visitId: string, caregiverId: string) => Promise<void>;
  onAssigned?: (visitId: string, caregiverId: string) => void | Promise<void>;
}

/**
 * Sorts caregivers with available-today first, then alphabetically by name.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function sortCaregiversForAssignment(
  caregivers: AssignableCaregiver[]
): AssignableCaregiver[] {
  return [...caregivers].sort((a, b) => {
    if (a.availableToday !== b.availableToday) {
      return a.availableToday ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

export const AssignCaregiverDrawer: React.FC<AssignCaregiverDrawerProps> = ({
  open,
  visit,
  caregivers,
  isLoadingCaregivers = false,
  onClose,
  onAssign,
  onAssigned,
}) => {
  const visitApi = useVisitApi();
  const [searchQuery, setSearchQuery] = useState('');
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const sortedCaregivers = useMemo(() => {
    const sorted = sortCaregiversForAssignment(caregivers);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (cg) =>
        cg.name.toLowerCase().includes(q) ||
        Boolean(cg.role?.toLowerCase().includes(q))
    );
  }, [caregivers, searchQuery]);

  // Reset search when drawer opens/closes and move focus into the drawer
  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setAssigningId(null);
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, visit?.id]);

  // Keyboard navigation: Escape closes, Tab/Shift+Tab traps focus within drawer
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;

        if (e.shiftKey) {
          if (document.activeElement === first || !drawerRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !drawerRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !visit) {
    return null;
  }

  const handleSelectCaregiver = async (caregiver: AssignableCaregiver) => {
    if (assigningId) return;
    setAssigningId(caregiver.id);
    try {
      if (onAssign) {
        await onAssign(visit.id, caregiver.id);
      } else {
        await visitApi.assignCaregiver(visit.id, caregiver.id, false);
      }
      toast.success(`Assigned ${caregiver.name} to ${visit.clientName}`);
      await onAssigned?.(visit.id, caregiver.id);
      onClose();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to assign caregiver';
      toast.error(msg);
    } finally {
      setAssigningId(null);
    }
  };

  const renderStatusBadge = (isAssigning: boolean, availableToday: boolean) => {
    if (isAssigning) {
      return (
        <span className="text-xs font-medium text-blue-600">
          Assigning...
        </span>
      );
    }
    if (availableToday) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 border border-green-200">
          <CheckCircle2 className="h-3 w-3" />
          Available today
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
        <Clock className="h-3 w-3" />
        Unavailable
      </span>
    );
  };

  const renderCaregiverList = () => {
    if (isLoadingCaregivers) {
      return (
        <div className="py-8 text-center text-sm text-gray-500">
          Loading caregivers...
        </div>
      );
    }
    if (sortedCaregivers.length === 0) {
      return (
        <div className="py-8 text-center text-sm text-gray-500">
          No caregivers found.
        </div>
      );
    }
    return (
      <ul
        role="list"
        aria-label="Available caregivers"
        data-testid="assign-caregiver-list"
        className="space-y-2"
      >
        {sortedCaregivers.map((caregiver) => {
          const isAssigning = assigningId === caregiver.id;
          return (
            <li key={caregiver.id}>
              <Button
                type="button"
                variant="outline"
                disabled={assigningId !== null}
                data-testid={`assign-caregiver-option-${caregiver.id}`}
                data-caregiver-name={caregiver.name}
                data-available-today={String(caregiver.availableToday)}
                onClick={() => void handleSelectCaregiver(caregiver)}
                className="flex h-auto w-full items-center justify-between rounded-lg border-gray-200 bg-white px-3.5 py-3 text-left font-normal hover:border-blue-400 hover:bg-blue-50/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600">
                    <User className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-gray-900">
                      {caregiver.name}
                    </div>
                    {caregiver.role && (
                      <div className="truncate text-xs text-gray-500">
                        {caregiver.role}
                      </div>
                    )}
                  </div>
                </div>
                <div className="ml-3 flex items-center gap-2 flex-shrink-0">
                  {renderStatusBadge(isAssigning, caregiver.availableToday)}
                </div>
              </Button>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      data-testid="assign-caregiver-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-caregiver-drawer-title"
        data-testid="assign-caregiver-drawer"
        className="relative flex h-full w-full max-w-md flex-col bg-white shadow-xl border-l border-gray-200"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-gray-200 px-5 py-4">
          <div className="min-w-0 pr-2">
            <h2
              id="assign-caregiver-drawer-title"
              className="text-base font-semibold text-gray-900 flex items-center gap-2"
            >
              <UserCheck className="h-4 w-4 text-blue-600 flex-shrink-0" />
              Assign Caregiver
            </h2>
            <p className="mt-1 text-xs text-gray-600 truncate">
              {visit.clientName}
              {visit.scheduledDate ? ` • ${visit.scheduledDate}` : ''}
              {visit.startTime && visit.endTime ? ` • ${visit.startTime} - ${visit.endTime}` : ''}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close assign caregiver drawer"
            data-testid="assign-caregiver-drawer-close"
            className="h-8 w-8 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Search */}
        <div className="border-b border-gray-100 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter caregivers by name..."
              aria-label="Filter caregivers"
              data-testid="assign-caregiver-search"
              className="w-full pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        {/* Caregiver List */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {renderCaregiverList()}
        </div>
      </div>
    </div>
  );
};
