/* eslint-disable @typescript-eslint/prefer-nullish-coalescing, sonarjs/no-nested-conditional */
import React, { useState, useEffect } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { SHOW_CAREGIVER_CREDENTIALS } from '@/core/constants/feature-flags.js';

export interface CaregiverCardItem {
  id: string;
  name: string;
  role?: string;
  avatarUrl?: string;
  color: string;
  visitCount: number;
  scheduledHours: number;
  availabilityWindow?: string | null;
  isBlackout?: boolean;
  bookedHours?: number;
  maxHoursPerWeek?: number;
  overtimeRisk?: boolean;
  complianceStatus?: 'COMPLIANT' | 'EXPIRING_SOON' | 'NON_COMPLIANT' | string;
}

export interface CaregiverAvailabilityRailProps {
  isOpen: boolean;
  onClose: () => void;
  caregivers: CaregiverCardItem[];
  selectedCaregiverIds: string[];
  onToggleCaregiver: (caregiverId: string) => void;
  onAssignVisitToCaregiver?: (visitId: string, caregiverId: string) => void;
  onAllUnavailableChange?: (allUnavailable: boolean) => void;
  isLoading?: boolean;
}

const getCardBorderClass = (isDragOver: boolean, isSelected: boolean): string => {
  if (isDragOver) return 'border-blue-500 bg-blue-50 ring-2 ring-blue-400';
  if (isSelected) return 'border-teal-500 bg-teal-50/20 ring-2 ring-teal-500 shadow-sm';
  return 'border-gray-200 hover:border-gray-300 hover:shadow-sm bg-white';
};

const getCompactCardBorderClass = (isDragOver: boolean, isSelected: boolean): string => {
  if (isDragOver) return 'border-blue-500 bg-blue-50 ring-1 ring-blue-400';
  if (isSelected) return 'border-teal-500 bg-teal-50/20 ring-1 ring-teal-500';
  return 'border-gray-150 hover:bg-gray-50';
};

const getComplianceBadge = (status?: string): { label: string; className: string } | null => {
  if (!status) return null;
  const normalized = status.toUpperCase();
  if (normalized === 'COMPLIANT') {
    return { label: 'Compliant', className: 'bg-emerald-100 text-emerald-800' };
  }
  if (normalized === 'EXPIRING_SOON') {
    return { label: 'Expiring Soon', className: 'bg-amber-100 text-amber-800' };
  }
  if (normalized === 'NON_COMPLIANT') {
    return { label: 'Non-Compliant', className: 'bg-red-100 text-red-800' };
  }
  return { label: status, className: 'bg-gray-100 text-gray-700' };
};

export const CaregiverAvailabilityRail: React.FC<CaregiverAvailabilityRailProps> = ({
  isOpen,
  onClose,
  caregivers,
  selectedCaregiverIds,
  onToggleCaregiver,
  onAssignVisitToCaregiver,
  onAllUnavailableChange,
  isLoading = false,
}) => {
  const [inactiveExpanded, setInactiveExpanded] = useState(false);
  const [dragOverCaregiverId, setDragOverCaregiverId] = useState<string | null>(null);

  const allUnavailable =
    !isLoading &&
    caregivers.length > 0 &&
    caregivers.every(
      (cg) =>
        Boolean(cg.isBlackout) ||
        Boolean(cg.availabilityWindow?.includes('Off')) ||
        cg.availabilityWindow === 'Unavailable'
    );

  useEffect(() => {
    onAllUnavailableChange?.(allUnavailable);
  }, [allUnavailable, onAllUnavailableChange]);

  if (!isOpen) {
    return null;
  }

  const activeCaregivers = caregivers.filter((c) => c.visitCount > 0);
  const inactiveCaregivers = caregivers.filter((c) => c.visitCount === 0);

  const handleDragOver = (e: React.DragEvent, caregiverId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOverCaregiverId(caregiverId);
  };

  const handleDragLeave = () => {
    setDragOverCaregiverId(null);
  };

  const handleDrop = (e: React.DragEvent, caregiverId: string) => {
    e.preventDefault();
    setDragOverCaregiverId(null);
    const visitId = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('application/json');
    if (visitId && onAssignVisitToCaregiver) {
      onAssignVisitToCaregiver(visitId, caregiverId);
    }
  };

  return (
    <div className="w-[300px] flex-shrink-0 border-l border-gray-200 bg-white flex flex-col h-full overflow-hidden shadow-sm z-10">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50/50">
        <h3 className="font-semibold text-gray-900 text-sm">
          Caregiver Availability
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          title="Collapse Availability Panel"
          className="inline-flex items-center gap-1 flex-shrink-0"
        >
          <span>Collapse</span>
          <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
          </div>
        )}

        {!isLoading && caregivers.length === 0 && (
          <div className="text-center py-8 text-xs text-gray-500">
            No caregivers found
          </div>
        )}

        {/* Active caregivers with visits in range */}
        {!isLoading &&
          activeCaregivers.map((cg) => {
            const isSelected = selectedCaregiverIds.includes(cg.id);
            const isDragOver = dragOverCaregiverId === cg.id;

            return (
              <div
                key={cg.id}
                onClick={() => onToggleCaregiver(cg.id)}
                onDragOver={(e) => handleDragOver(e, cg.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, cg.id)}
                className={`p-3 rounded-xl border transition-all cursor-pointer relative ${getCardBorderClass(isDragOver, isSelected)}`}
              >
                <div className="flex items-center gap-2.5">
                  {/* Avatar */}
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold text-white flex-shrink-0"
                    style={{ backgroundColor: cg.color || '#3B82F6' }}
                  >
                    {cg.avatarUrl ? (
                      <img
                        src={cg.avatarUrl}
                        alt={cg.name}
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      cg.name.slice(0, 2).toUpperCase()
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-gray-900 text-xs truncate">
                        {cg.name}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] font-semibold text-teal-700 bg-teal-100 px-1.5 py-0.5 rounded">
                          FILTERED
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      {cg.visitCount} {cg.visitCount === 1 ? 'visit' : 'visits'} |{' '}
                      {cg.scheduledHours.toFixed(1)} hrs
                    </div>
                    {(cg.availabilityWindow || (SHOW_CAREGIVER_CREDENTIALS && cg.complianceStatus)) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {cg.availabilityWindow && (
                          <span
                            data-testid={`rail-availability-window-${cg.id}`}
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                              cg.isBlackout || cg.availabilityWindow.includes('Off')
                                ? 'bg-red-100 text-red-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {cg.availabilityWindow}
                          </span>
                        )}
                        {SHOW_CAREGIVER_CREDENTIALS && (() => {
                          const badge = getComplianceBadge(cg.complianceStatus);
                          if (!badge) return null;
                          return (
                            <span
                              data-testid={`rail-compliance-badge-${cg.id}`}
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          );
                        })()}
                      </div>
                    )}
                    {cg.maxHoursPerWeek != null && cg.maxHoursPerWeek > 0 && (() => {
                      const booked = cg.bookedHours ?? cg.scheduledHours;
                      const pct = Math.min(100, Math.round((booked / cg.maxHoursPerWeek) * 100));
                      const isOver = Boolean(cg.overtimeRisk) || booked > cg.maxHoursPerWeek;
                      const barColor = isOver
                        ? 'bg-red-500'
                        : pct >= 85
                          ? 'bg-amber-500'
                          : 'bg-teal-500';
                      return (
                        <div className="mt-1.5" data-testid={`rail-capacity-bar-${cg.id}`}>
                          <div className="flex items-center justify-between text-[10px] text-gray-500 mb-0.5">
                            <span>Weekly capacity</span>
                            <span className={isOver ? 'font-semibold text-red-700' : 'font-medium text-gray-700'}>
                              {Number.isInteger(booked) ? booked : booked.toFixed(1)} / {cg.maxHoursPerWeek} hrs
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {isDragOver && (
                  <div className="mt-2 text-center text-xs font-semibold text-blue-700 py-1 bg-blue-100 rounded">
                    Drop to assign visit
                  </div>
                )}
              </div>
            );
          })}

        {/* Collapsible Accordion for Caregivers with No Visits */}
        {!isLoading && inactiveCaregivers.length > 0 && (
          <div className="pt-2 border-t border-gray-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setInactiveExpanded((prev) => !prev)}
              className="flex items-center justify-between w-full h-auto py-1.5 font-normal text-muted-foreground hover:text-foreground"
            >
              <span>No visits in range ({inactiveCaregivers.length})</span>
              {inactiveExpanded ? (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              )}
            </Button>

            {inactiveExpanded && (
              <div className="mt-2 space-y-1.5 pl-1">
                {inactiveCaregivers.map((cg) => {
                  const isSelected = selectedCaregiverIds.includes(cg.id);
                  const isDragOver = dragOverCaregiverId === cg.id;

                  return (
                    <div
                      key={cg.id}
                      onClick={() => onToggleCaregiver(cg.id)}
                      onDragOver={(e) => handleDragOver(e, cg.id)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, cg.id)}
                      className={`p-2 rounded-lg border text-xs cursor-pointer transition-colors ${getCompactCardBorderClass(isDragOver, isSelected)}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-gray-800 truncate">
                          {cg.name}
                        </span>
                        <span className="text-[10px] text-gray-400">0 visits</span>
                      </div>
                      {(cg.availabilityWindow || (SHOW_CAREGIVER_CREDENTIALS && cg.complianceStatus)) && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {cg.availabilityWindow && (
                            <span
                              data-testid={`rail-availability-window-${cg.id}`}
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                cg.isBlackout || cg.availabilityWindow.includes('Off')
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-blue-50 text-blue-700'
                              }`}
                            >
                              {cg.availabilityWindow}
                            </span>
                          )}
                          {SHOW_CAREGIVER_CREDENTIALS && (() => {
                            const badge = getComplianceBadge(cg.complianceStatus);
                            if (!badge) return null;
                            return (
                              <span
                                data-testid={`rail-compliance-badge-${cg.id}`}
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
