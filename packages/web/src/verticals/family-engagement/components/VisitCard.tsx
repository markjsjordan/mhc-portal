/**
 * Visit Card Component
 *
 * Display individual visit information for family members
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { Clock, CheckCircle, XCircle, AlertCircle, User } from 'lucide-react';
import type { VisitSummary } from '@folkcare/family-engagement';

interface VisitCardProps {
  visit: VisitSummary;
  onClick?: () => void;
}

export const VisitCard: React.FC<VisitCardProps> = ({ visit, onClick }) => {
  const startTime = new Date(visit.scheduledStartTime);
  const endTime = new Date(visit.scheduledEndTime);

  const dateStr = startTime.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  });

  const timeStr = `${startTime.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/New_York',
  })} - ${endTime.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/New_York',
  })} ET`;

  const statusConfig = {
    UNASSIGNED: {
      color: 'bg-amber-100 text-amber-800',
      icon: AlertCircle,
      iconColor: 'text-amber-600',
    },
    SCHEDULED: {
      color: 'bg-blue-100 text-blue-800',
      icon: Clock,
      iconColor: 'text-blue-600',
    },
    IN_PROGRESS: {
      color: 'bg-green-100 text-green-800',
      icon: CheckCircle,
      iconColor: 'text-green-600',
    },
    COMPLETED: {
      color: 'bg-gray-100 text-gray-800',
      icon: CheckCircle,
      iconColor: 'text-gray-600',
    },
    CANCELLED: {
      color: 'bg-red-100 text-red-800',
      icon: XCircle,
      iconColor: 'text-red-600',
    },
    NO_SHOW: {
      color: 'bg-orange-100 text-orange-800',
      icon: AlertCircle,
      iconColor: 'text-orange-600',
    },
  };

  const config = statusConfig[visit.status] ?? statusConfig.SCHEDULED;
  const StatusIcon = config.icon;
  const trimmedCaregiverName = visit.caregiverName?.trim() ?? '';
  const hasCaregiver = trimmedCaregiverName.length > 0;
  const caregiverDisplayName = hasCaregiver ? trimmedCaregiverName : 'Unassigned';
  const caregiverInitial = hasCaregiver ? trimmedCaregiverName.charAt(0).toUpperCase() : '';
  const familyNotes = visit.familyNotes ?? [];
  const hasFamilySummaryNotes = familyNotes.length > 0 || Boolean(visit.visitNotes);

  const completedTasks = visit.tasksCompleted?.filter(t => t.status === 'COMPLETED').length || 0;
  const totalTasks = visit.tasksCompleted?.length || 0;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <Card
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : undefined}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={`hover:shadow-md transition-shadow ${
        onClick
          ? 'cursor-pointer hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500'
          : ''
      }`}
    >
      <CardContent className="p-4 flex items-start gap-4">
        {/* Caregiver Photo */}
        <div className="flex-shrink-0">
          {visit.caregiverPhotoUrl ? (
            <img
              src={visit.caregiverPhotoUrl}
              alt={caregiverDisplayName}
              className="h-14 w-14 rounded-full object-cover"
            />
          ) : hasCaregiver ? (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-100 text-lg font-semibold text-primary-700">
              {caregiverInitial}
            </div>
          ) : (
            <div
              data-testid="unassigned-caregiver-avatar"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-gray-500"
            >
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Visit Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-base font-semibold text-gray-900">
              {caregiverDisplayName}
            </h3>
            <Badge variant="outline" className={`text-xs font-medium ${config.color}`}>
              {(visit.status || 'SCHEDULED').replace('_', ' ')}
            </Badge>
          </div>

          <div className="space-y-1 text-sm text-gray-600">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4" />
              <span>{dateStr}</span>
            </div>
            <div className="flex items-center gap-2">
              <StatusIcon className={`h-4 w-4 ${config.iconColor}`} />
              <span>{timeStr}</span>
            </div>
          </div>

          {/* Tasks Summary */}
          {totalTasks > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                <span>Tasks completed</span>
                <span className="font-medium">{completedTasks}/{totalTasks}</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-primary-600 h-2 rounded-full transition-all"
                  style={{ width: `${(completedTasks / totalTasks) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Visit Summary Notes */}
          {hasFamilySummaryNotes && (
            <div
              data-testid="family-visit-summary-notes"
              className="mt-3 p-3 bg-gray-50 rounded-lg border border-gray-100 space-y-2"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Visit Summary
              </p>
              {familyNotes.length > 0 ? (
                <ul className="space-y-2">
                  {familyNotes.map((note) => (
                    <li key={note.id} className="text-sm text-gray-700">
                      <p className="whitespace-pre-wrap">{note.noteText}</p>
                      {note.authorName && (
                        <p className="text-xs text-gray-500 mt-0.5">— {note.authorName}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{visit.visitNotes}</p>
              )}
            </div>
          )}

          {/* Cancellation Reason */}
          {visit.cancellationReason && (visit.status === 'CANCELLED' || visit.status === 'NO_SHOW') && (
            <div className="mt-3 p-3 bg-red-50 rounded-lg">
              <p className="text-sm text-red-700">
                <span className="font-medium">Reason: </span>
                {visit.cancellationReason}
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
