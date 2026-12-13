import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Clock, MapPin, User, AlertCircle, ChevronRight, UserPlus } from 'lucide-react';
import type { Visit } from '../types';
import { VISIT_STATUS_LABELS, VISIT_STATUS_COLORS, hasInvalidCaregiverRecord, isVisitUnassigned } from '../types';
import { getVisitTypeConfig } from '../config/visitTypeConfig';
import { formatCalendarDate } from '@/core/utils';
import { Button } from '@/components/ui/button.js';

interface VisitCardProps {
  visit: Visit;
  compact?: boolean;
  onClick?: () => void;
  onAssignCaregiver?: (visit: Visit) => void;
  onLastCaregiverClick?: (visit: Visit, caregiverId?: string) => void;
}

export const VisitCard: React.FC<VisitCardProps> = ({
  visit,
  compact = false,
  onClick,
  onAssignCaregiver,
  onLastCaregiverClick,
}) => {
  const navigate = useNavigate();
  const statusColor = VISIT_STATUS_COLORS[visit.status];
  const isUrgent = visit.isUrgent || visit.isPriority;
  const hasInvalidCaregiver = hasInvalidCaregiverRecord(visit);

  const visitConfig = getVisitTypeConfig(visit.visitType);
  const TypeIcon = visitConfig.icon;

  const isUnassigned =
    !visit.assignedCaregiverId &&
    visit.status !== 'CANCELLED' &&
    visit.status !== 'COMPLETED';

  const handleAssignClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onAssignCaregiver) {
      onAssignCaregiver(visit);
    } else {
      Promise.resolve(navigate(`/scheduling/visits/${visit.id}`)).catch(() => {});
    }
  };

  const handleCardClick = () => {
    if (onClick) {
      onClick();
    } else {
      Promise.resolve(navigate(`/scheduling/visits/${visit.id}`)).catch(() => {});
    }
  };

  const formatDate = (date: Date | string) =>
    formatCalendarDate(date, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  const getClientName = () => {
    if (visit.clientFirstName && visit.clientLastName) {
      return `${visit.clientFirstName} ${visit.clientLastName}`;
    }
    return 'Client';
  };

  const getCaregiverName = () => {
    if (visit.caregiverFirstName && visit.caregiverLastName) {
      return `${visit.caregiverFirstName} ${visit.caregiverLastName}`;
    }
    if (visit.caregiverName) {
      return visit.caregiverName;
    }
    if (visit.assignedCaregiverName) {
      return visit.assignedCaregiverName;
    }
    return null;
  };

  const getStatusBadgeClasses = () => {
    const baseClasses = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium flex-shrink-0';
    const colorClasses: Record<string, string> = {
      gray: 'bg-gray-100 text-gray-800',
      blue: 'bg-blue-100 text-blue-800',
      yellow: 'bg-yellow-100 text-yellow-800',
      cyan: 'bg-cyan-100 text-cyan-800',
      green: 'bg-green-100 text-green-800',
      indigo: 'bg-indigo-100 text-indigo-800',
      purple: 'bg-purple-100 text-purple-800',
      orange: 'bg-orange-100 text-orange-800',
      red: 'bg-red-100 text-red-800',
    };
    return `${baseClasses} ${colorClasses[statusColor] ?? colorClasses.gray}`;
  };

  const trimmedLastCaregiver = visit.lastCaregiverName?.trim();
  const lastCaregiverName =
    trimmedLastCaregiver && trimmedLastCaregiver.length > 0 ? trimmedLastCaregiver : undefined;
  const showLastCaregiverHint = !visit.assignedCaregiverId && Boolean(lastCaregiverName);

  const handleLastCaregiverChipClick = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    onLastCaregiverClick?.(visit, visit.lastCaregiverId);
  };

  const getStatusBorderClasses = () => {
    const statusStr = (visit.status as string) || '';
    if (isVisitUnassigned(visit)) {
      return 'border-2 border-dashed border-[#E67700] bg-[#FFF3BF]';
    }
    if (visit.status === 'CANCELLED') {
      return 'border-2 border-dotted border-[#868E96] bg-[#F1F3F5]';
    }
    if (statusStr === 'NEEDS_REVIEW' || visit.requiresSupervision) {
      return 'border-2 border-solid border-[#7048E8] bg-[#EDE9FE]';
    }
    return 'border-2 border-solid border-[#2F9E44] bg-[#D3F9D8]';
  };

  const focusRingClasses =
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3B5BDB] focus-visible:outline-offset-2';
  if (compact) {
    return (
      <div
        role="button"
        tabIndex={0}
        data-testid="visit-card"
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardClick();
          }
        }}
        className={`flex items-center justify-between p-4 text-card-foreground rounded-lg shadow-sm hover:shadow-md transition-all cursor-pointer group ${getStatusBorderClasses()} ${focusRingClasses}`}
      >
        <div className="flex items-center space-x-4 flex-1 min-w-0">
          <div className="flex-shrink-0">
            <div className={`p-2 rounded-lg ${visitConfig.bgClass} ${visitConfig.colorClass}`}>
              <TypeIcon className="h-5 w-5" />
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-semibold text-gray-900 group-hover:text-blue-600 transition-colors truncate">
                {getClientName()}
              </h3>
              {isUrgent && <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0" />}
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${visitConfig.badgeClass}`}>
                {visitConfig.label}
              </span>
              {hasInvalidCaregiver && (
                <span
                  data-testid="invalid-caregiver-badge"
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 flex-shrink-0"
                >
                  Invalid record
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 truncate mt-0.5">
              {visit.serviceTypeName} • {visit.visitNumber}
            </p>
          </div>
          <div className="text-xs text-gray-600 flex-shrink-0">
            {visit.scheduledStartTime} - {visit.scheduledEndTime}
            {Boolean(visit.scheduledDuration) && (
              <span className="text-gray-400 ml-1">({visit.scheduledDuration} min)</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {showLastCaregiverHint && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="last-caregiver-chip"
                aria-label={`Last caregiver: ${lastCaregiverName}`}
                title={`Last caregiver: ${lastCaregiverName}`}
                onClick={handleLastCaregiverChipClick}
                className="h-auto px-2 py-0.5 rounded text-[11px] font-normal bg-muted text-muted-foreground hover:bg-muted/80 hover:text-muted-foreground border border-border/60 transition-colors max-w-[140px]"
              >
                <span className="truncate">Last: {lastCaregiverName}</span>
              </Button>
            )}
            {isUnassigned && (
              <Button
                type="button"
                size="xs"
                data-testid="assign-caregiver-btn"
                onClick={handleAssignClick}
                onKeyDown={(e) => e.stopPropagation()}
                className="flex-shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Assign Caregiver
              </Button>
            )}
            <span className={getStatusBadgeClasses()}>
              {VISIT_STATUS_LABELS[visit.status]}
            </span>
          </div>
          <ChevronRight className="h-4 w-4 text-gray-400 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="visit-card"
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardClick();
        }
      }}
      className={`text-card-foreground rounded-xl shadow-sm hover:shadow-md transition-all cursor-pointer group text-left ${getStatusBorderClasses()} ${focusRingClasses}`}
    >
      <div className="p-5">
        {/* Header Badges & Status */}
        <div className="flex justify-between items-start gap-2 mb-3.5">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            {/* Visit Type Badge with Icon */}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${visitConfig.bgClass} ${visitConfig.colorClass} border ${visitConfig.borderClass}`}>
              <TypeIcon className="h-3.5 w-3.5 flex-shrink-0" />
              <span className="truncate">{visitConfig.label}</span>
            </span>

            {/* Visit Number */}
            <span className="text-xs text-gray-500 font-mono">
              {visit.visitNumber}
            </span>
          </div>

          <span className={getStatusBadgeClasses()}>
            {VISIT_STATUS_LABELS[visit.status]}
          </span>
        </div>

        {/* Client Name & Service */}
        <div className="mb-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-base font-bold text-gray-900 group-hover:text-blue-600 transition-colors truncate">
              {getClientName()}
            </h3>
            {isUrgent && <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0" />}
          </div>
          <p className="text-xs text-gray-500 font-medium truncate mt-0.5">
            {visit.serviceTypeName}
          </p>
        </div>

        {/* Details Grid */}
        <div className="space-y-2 text-xs text-gray-600">
          {/* Date */}
          <div className="flex items-center text-gray-600">
            <Calendar className="h-3.5 w-3.5 mr-2 text-gray-400 flex-shrink-0" />
            <span className="truncate">{formatDate(visit.scheduledDate)}</span>
          </div>

          {/* Time & Duration */}
          <div className="flex items-center text-gray-600">
            <Clock className="h-3.5 w-3.5 mr-2 text-gray-400 flex-shrink-0" />
            <span className="truncate font-medium text-gray-700">
              {visit.scheduledStartTime} - {visit.scheduledEndTime}
              {Boolean(visit.scheduledDuration) && (
                <span className="text-gray-500 font-normal ml-1">
                  ({visit.scheduledDuration} min)
                </span>
              )}
            </span>
          </div>

          {/* Address */}
          <div className="flex items-start text-gray-600 min-w-0">
            <MapPin className="h-3.5 w-3.5 mr-2 mt-0.5 text-gray-400 flex-shrink-0" />
            <span className="truncate">
              {visit.address.line1}
              {visit.address.city ? `, ${visit.address.city}` : ''}
              {visit.address.state ? `, ${visit.address.state}` : ''}
            </span>
          </div>

          {/* Caregiver */}
          <div className="flex items-center justify-between gap-2 text-gray-600 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <User className="h-3.5 w-3.5 mr-0.5 text-gray-400 flex-shrink-0" />
              {visit.assignedCaregiverId ? (
                <span
                  data-testid="visit-caregiver-status"
                  className="text-gray-700 font-medium truncate"
                >
                  {getCaregiverName() ?? 'Caregiver Assigned'}
                </span>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span
                    data-testid="visit-caregiver-status"
                    className="text-amber-700 font-medium bg-amber-50 px-1.5 py-0.2 rounded text-[11px]"
                  >
                    Unassigned
                  </span>
                  {showLastCaregiverHint && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid="last-caregiver-chip"
                      aria-label={`Last caregiver: ${lastCaregiverName}`}
                      title={`Last caregiver: ${lastCaregiverName}`}
                      onClick={handleLastCaregiverChipClick}
                      className="h-auto px-1.5 py-0.5 rounded text-[11px] font-normal bg-muted text-muted-foreground hover:bg-muted/80 hover:text-muted-foreground border border-border/60 transition-colors max-w-[150px]"
                    >
                      <span className="truncate">Last: {lastCaregiverName}</span>
                    </Button>
                  )}
                </div>
              )}
              {hasInvalidCaregiver && (
                <span
                  data-testid="invalid-caregiver-badge"
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 flex-shrink-0"
                >
                  Invalid record
                </span>
              )}
            </div>
            {isUnassigned && (
              <Button
                type="button"
                size="xs"
                data-testid="assign-caregiver-btn"
                onClick={handleAssignClick}
                onKeyDown={(e) => e.stopPropagation()}
                className="flex-shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Assign Caregiver
              </Button>
            )}
          </div>
        </div>

        {/* Tasks Progress & View details link */}
        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
          {visit.tasksTotal !== undefined && visit.tasksTotal > 0 ? (
            <div className="flex items-center gap-2 flex-1 min-w-0 mr-3">
              <span className="text-gray-500 text-[11px] flex-shrink-0">
                Tasks: {visit.tasksCompleted ?? 0}/{visit.tasksTotal}
              </span>
              <div className="flex-1 max-w-[80px] bg-gray-200 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-1.5 rounded-full transition-all"
                  style={{
                    width: `${((visit.tasksCompleted ?? 0) / visit.tasksTotal) * 100}%`,
                  }}
                />
              </div>
            </div>
          ) : (
            <span className="text-gray-400 text-[11px]">Standard Visit</span>
          )}

          <span className="text-blue-600 group-hover:text-blue-700 font-medium inline-flex items-center gap-0.5 ml-auto flex-shrink-0">
            View Details
            <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </div>
      </div>
    </div>
  );
};
