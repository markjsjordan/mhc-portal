/**
 * Family Schedule Page
 *
 * Shows upcoming care visits and appointments with detailed timeline
 */

import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { useFamilyDashboard } from '../hooks';
import { useAuth } from '@/core/hooks';
import { VisitCard, VisitTimeline } from '../components';
import { Calendar, Clock, ChevronLeft, ChevronRight, User, AlertCircle } from 'lucide-react';
import type { UUID } from '@folkcare/core/browser';
import type { VisitSummary } from '@folkcare/family-engagement';

export const SchedulePage: React.FC = () => {
  const { user } = useAuth();
  const familyMemberId = (user?.familyMemberIds?.[0] ?? user?.id ?? null) as UUID | null;
  const { data: dashboardData, isLoading, error, refetch } = useFamilyDashboard(familyMemberId);

  const [selectedVisit, setSelectedVisit] = useState<VisitSummary | null>(null);
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());

  const visits = dashboardData?.upcomingVisits || [];
  const clientName = dashboardData?.client?.name || 'your loved one';

  const getDateRange = (date: Date, mode: 'week' | 'month'): { start: Date; end: Date } => {
    if (mode === 'week') {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - start.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    const start = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  };

  const { start: rangeStart, end: rangeEnd } = getDateRange(currentDate, viewMode);

  const filteredVisits = visits.filter((visit) => {
    const visitTime = new Date(visit.scheduledStartTime).getTime();
    return visitTime >= rangeStart.getTime() && visitTime <= rangeEnd.getTime();
  });

  const handlePrevious = () => {
    setCurrentDate((prev) => {
      if (viewMode === 'week') {
        const next = new Date(prev);
        next.setDate(next.getDate() - 7);
        return next;
      }
      return new Date(prev.getFullYear(), prev.getMonth() - 1, 1);
    });
  };

  const handleNext = () => {
    setCurrentDate((prev) => {
      if (viewMode === 'week') {
        const next = new Date(prev);
        next.setDate(next.getDate() + 7);
        return next;
      }
      return new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
    });
  };

  const handleResetToday = () => {
    setCurrentDate(new Date());
  };

  // Group filtered visits by date
  const groupedVisits = filteredVisits.reduce((acc, visit) => {
    const date = new Date(visit.scheduledStartTime).toLocaleDateString();
    if (!acc[date]) {
      acc[date] = [];
    }
    acc[date].push(visit);
    return acc;
  }, {} as Record<string, VisitSummary[]>);

  const sortedDates = Object.keys(groupedVisits).sort((a, b) =>
    new Date(a).getTime() - new Date(b).getTime()
  );

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-16 bg-gray-200 rounded-lg" />
        <div className="h-96 bg-gray-200 rounded-lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Care Schedule</h1>
          <p className="text-gray-600 mt-1">
            Upcoming visits and appointments for {clientName}
          </p>
        </div>
        <Card role="alert">
          <CardContent className="text-center py-12">
            <AlertCircle className="h-12 w-12 mx-auto mb-3 text-red-500" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              Unable to Load Care Schedule
            </h3>
            <p className="text-gray-600 mb-4">
              Something went wrong while loading upcoming visits. Please try again.
            </p>
            <Button variant="outline" onClick={() => refetch()}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Care Schedule</h1>
          <p className="text-gray-600 mt-1">
            Upcoming visits and appointments for {clientName}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={handlePrevious}
            aria-label={viewMode === 'week' ? 'Previous week' : 'Previous month'}
          >
            <ChevronLeft className="h-5 w-5 text-gray-600" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex items-center gap-2"
            onClick={handleResetToday}
          >
            <Calendar className="h-4 w-4" />
            <span>{viewMode === 'week' ? 'This Week' : 'This Month'}</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={handleNext}
            aria-label={viewMode === 'week' ? 'Next week' : 'Next month'}
          >
            <ChevronRight className="h-5 w-5 text-gray-600" />
          </Button>
        </div>
      </div>

      {/* View Mode Toggle */}
      <div className="flex items-center gap-2">
        <Button
          onClick={() => setViewMode('week')}
          variant={viewMode === 'week' ? 'default' : 'secondary'}
          size="sm"
        >
          Week View
        </Button>
        <Button
          onClick={() => setViewMode('month')}
          variant={viewMode === 'month' ? 'default' : 'secondary'}
          size="sm"
        >
          Month View
        </Button>
      </div>

      {filteredVisits.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <Calendar className="h-16 w-16 mx-auto mb-4 text-gray-300" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              {visits.length === 0
                ? 'No Upcoming Visits'
                : viewMode === 'week'
                  ? 'No Visits This Week'
                  : 'No Visits This Month'}
            </h3>
            <p className="text-gray-600">
              {visits.length === 0
                ? 'There are no scheduled visits at this time.'
                : `There are no scheduled visits for this ${viewMode}.`}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Visits List */}
          <div className="space-y-6">
            <h2 className="text-lg font-semibold text-gray-900">
              Upcoming Visits ({filteredVisits.length})
            </h2>

            {sortedDates.map((date) => (
              <div key={date}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                    <Clock className="h-4 w-4" />
                    <span>
                      {new Date(date).toLocaleDateString('en-US', {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                  <div className="flex-1 h-px bg-gray-200" />
                </div>

                <div className="space-y-3">
                  {groupedVisits[date]?.map((visit) => (
                    <div
                      key={visit.id}
                      className={`transition-all ${
                        selectedVisit?.id === visit.id ? 'ring-2 ring-primary-500 rounded-lg' : ''
                      }`}
                    >
                      <VisitCard visit={visit} onClick={() => setSelectedVisit(visit)} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Visit Details / Timeline */}
          <div className="lg:sticky lg:top-6 lg:self-start">
            <Card>
              <CardContent className="p-6">
                {selectedVisit ? (
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900 mb-4">
                      Visit Details
                    </h3>

                    {/* Visit Info */}
                    <div className="mb-6 p-4 bg-muted/50 rounded-lg">
                      <div className="flex items-center gap-3 mb-3">
                        {(() => {
                          const trimmedName = selectedVisit.caregiverName?.trim() ?? '';
                          const hasCaregiver = trimmedName.length > 0;
                          const displayName = hasCaregiver ? trimmedName : 'Unassigned';
                          return (
                            <>
                              {selectedVisit.caregiverPhotoUrl ? (
                                <img
                                  src={selectedVisit.caregiverPhotoUrl}
                                  alt={displayName}
                                  className="h-12 w-12 rounded-full object-cover"
                                />
                              ) : hasCaregiver ? (
                                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-100 text-lg font-semibold text-primary-700">
                                  {trimmedName.charAt(0).toUpperCase()}
                                </div>
                              ) : (
                                <div
                                  data-testid="detail-unassigned-caregiver-avatar"
                                  className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500"
                                >
                                  <User className="h-5 w-5" aria-hidden="true" />
                                </div>
                              )}
                              <div>
                                <div className="font-semibold text-gray-900">
                                  {displayName}
                                </div>
                                <div className="text-sm text-gray-600">
                                  {hasCaregiver ? 'Caregiver' : 'Not yet assigned'}
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                      <div className="text-sm text-gray-700">
                        <div className="flex items-center justify-between py-2 border-t border-gray-200">
                          <span className="text-gray-600">Date</span>
                          <span className="font-medium">
                            {new Date(selectedVisit.scheduledStartTime).toLocaleDateString('en-US', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              timeZone: 'America/New_York',
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-t border-gray-200">
                          <span className="text-gray-600">Time</span>
                          <span className="font-medium">
                            {new Date(selectedVisit.scheduledStartTime).toLocaleTimeString('en-US', {
                              hour: 'numeric',
                              minute: '2-digit',
                              hour12: true,
                              timeZone: 'America/New_York',
                            })}{' '}
                            -{' '}
                            {new Date(selectedVisit.scheduledEndTime).toLocaleTimeString('en-US', {
                              hour: 'numeric',
                              minute: '2-digit',
                              hour12: true,
                              timeZone: 'America/New_York',
                            })}{' '}
                            ET
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-t border-gray-200">
                          <span className="text-gray-600">Status</span>
                          <Badge variant="outline" className="capitalize">
                            {selectedVisit.status.replace('_', ' ').toLowerCase()}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    {/* Visit Summary Notes */}
                    <div
                      className="mb-6"
                      data-testid="family-schedule-visit-notes"
                    >
                      <h4 className="font-semibold text-gray-900 mb-3">Visit Summary Notes</h4>
                      {selectedVisit.familyNotes && selectedVisit.familyNotes.length > 0 ? (
                        <ul className="space-y-2.5">
                          {selectedVisit.familyNotes.map((note) => (
                            <li
                              key={note.id}
                              className="p-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-800 space-y-1"
                            >
                              <p className="whitespace-pre-wrap">{note.noteText}</p>
                              {note.authorName && (
                                <p className="text-xs text-gray-500">— {note.authorName}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : selectedVisit.visitNotes ? (
                        <div className="p-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-800 whitespace-pre-wrap">
                          {selectedVisit.visitNotes}
                        </div>
                      ) : (
                        <p className="text-sm text-gray-500">
                          No family-visible summary notes have been shared for this visit yet.
                        </p>
                      )}
                    </div>

                    {/* Visit Timeline */}
                    <div>
                      <h4 className="font-semibold text-gray-900 mb-4">Visit Timeline</h4>
                      <VisitTimeline visit={selectedVisit} />
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <Calendar className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">
                      Select a visit to view details
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
