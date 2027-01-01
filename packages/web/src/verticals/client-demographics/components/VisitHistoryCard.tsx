import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Clock, User, Calendar, ChevronLeft, ChevronRight, UserPlus, ExternalLink } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { LoadingSpinner, ErrorMessage } from '@/core/components';
import { formatCalendarDate, formatTime } from '@/core/utils';
import { useApiClient } from '@/core/hooks/api';
import { createClientApiService } from '../services/client-api';
import type { ClientVisitHistoryEntry } from '../services/client-api';

interface VisitHistoryCardProps {
  clientId: string;
}

type VisitFilterTab = 'all' | 'unassigned' | 'scheduled' | 'completed';

/** Format a calendar date (YYYY-MM-DD or ISO) without timezone day-shift. */
const formatVisitDate = (value: string): string => formatCalendarDate(value);

/** Format a wall-clock time string ("HH:MM[:SS]"). */
const formatClockTime = (value: string): string => {
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return value;
  return formatTime(new Date(2000, 0, 1, Number(m[1]), Number(m[2])));
};

const STATUS_COLORS: Record<string, string> = {
  COMPLETED: 'bg-green-100 text-green-800',
  INCOMPLETE: 'bg-yellow-100 text-yellow-800',
  CANCELLED: 'bg-gray-100 text-gray-800',
  NO_SHOW_CLIENT: 'bg-red-100 text-red-800',
  NO_SHOW_CAREGIVER: 'bg-orange-100 text-orange-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  ASSIGNED: 'bg-purple-100 text-purple-800',
  SCHEDULED: 'bg-indigo-100 text-indigo-800',
  UNASSIGNED: 'bg-amber-100 text-amber-800',
};

const isUnassignedVisit = (visit: ClientVisitHistoryEntry): boolean => {
  if (visit.status === 'UNASSIGNED') return true;
  if (['CANCELLED', 'COMPLETED', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'].includes(visit.status)) {
    return false;
  }
  return !visit.caregiverFirstName && !visit.caregiverLastName;
};

const isScheduledVisit = (visit: ClientVisitHistoryEntry): boolean => {
  return ['SCHEDULED', 'ASSIGNED', 'IN_PROGRESS', 'UNASSIGNED'].includes(visit.status);
};

const FILTER_TABS: { key: VisitFilterTab; label: string }[] = [
  { key: 'all', label: 'All Visits' },
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'completed', label: 'Completed' },
];

export const VisitHistoryCard: React.FC<VisitHistoryCardProps> = ({ clientId }) => {
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState<VisitFilterTab>('all');
  const limit = 20;
  const apiClient = useApiClient();
  const clientApi = useMemo(() => createClientApiService(apiClient), [apiClient]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['client-visit-history', clientId, page],
    queryFn: () => clientApi.getClientVisitHistory(clientId, { page, limit }),
    retry: 1,
  });

  if (isLoading) {
    return (
      <Card data-testid="visit-history-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-medium">Visit History &amp; Caregiver Assignments</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex justify-center py-8" role="status" aria-label="Loading visit history">
            <LoadingSpinner size="md" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card data-testid="visit-history-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-medium">Visit History &amp; Caregiver Assignments</CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorMessage
            message={(error as Error).message || 'Failed to load visit history'}
            retry={() => {
              void refetch();
            }}
          />
        </CardContent>
      </Card>
    );
  }

  const allVisits = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const counts: Record<VisitFilterTab, number> = {
    all: allVisits.length,
    unassigned: allVisits.filter(isUnassignedVisit).length,
    scheduled: allVisits.filter(isScheduledVisit).length,
    completed: allVisits.filter((v) => v.status === 'COMPLETED').length,
  };

  const filteredVisits = allVisits.filter((visit) => {
    switch (activeTab) {
      case 'unassigned':
        return isUnassignedVisit(visit);
      case 'scheduled':
        return isScheduledVisit(visit);
      case 'completed':
        return visit.status === 'COMPLETED';
      default:
        return true;
    }
  });

  const activeTabLabel = activeTab === 'all' ? '' : `${activeTab} `;

  const getStatusBadgeClass = (status: string): string => {
    return STATUS_COLORS[status] ?? 'bg-gray-100 text-gray-800';
  };

  const formatDuration = (minutes?: number): string => {
    if (!minutes) return 'N/A';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  };

  return (
    <Card data-testid="visit-history-card">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg font-medium">
              Visit History &amp; Caregiver Assignments
            </CardTitle>
            {total > 0 && (
              <p className="text-xs text-gray-500 mt-0.5">
                {total} total visit{total !== 1 ? 's' : ''}
              </p>
            )}
          </div>
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-gray-100 p-1"
            role="tablist"
            aria-label="Filter visits"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <Button
                  key={tab.key}
                  type="button"
                  variant={isActive ? 'secondary' : 'ghost'}
                  size="sm"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.key)}
                  className={`h-8 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-gray-900 shadow-sm hover:bg-white'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                  <span
                    className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      tab.key === 'unassigned' && counts.unassigned > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {counts[tab.key]}
                  </span>
                </Button>
              );
            })}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filteredVisits.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <Calendar className="h-10 w-10 mx-auto mb-2 text-gray-400" />
            <p className="text-sm">
              {allVisits.length === 0
                ? 'No visit history found for this client.'
                : `No ${activeTabLabel}visits on this page.`}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto -mx-6 px-6">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-xs font-medium uppercase tracking-wider text-gray-500">
                    <th className="py-2.5 pr-4">Date &amp; Time</th>
                    <th className="py-2.5 pr-4">Visit / Service</th>
                    <th className="py-2.5 pr-4">Caregiver</th>
                    <th className="py-2.5 pr-4">Duration</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredVisits.map((visit) => {
                    const unassigned = isUnassignedVisit(visit);
                    return (
                      <tr key={visit.id} className="hover:bg-gray-50 transition-colors">
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <div className="font-medium text-gray-900">
                            {formatVisitDate(visit.scheduledDate)}
                          </div>
                          <div className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                            <Clock className="h-3 w-3" />
                            {formatClockTime(visit.scheduledStartTime)} –{' '}
                            {formatClockTime(visit.scheduledEndTime)}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-gray-900">{visit.serviceTypeName}</div>
                          <div className="text-xs text-gray-500">{visit.visitNumber}</div>
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">
                          {visit.caregiverFirstName && visit.caregiverLastName ? (
                            <span className="inline-flex items-center gap-1.5 text-gray-900">
                              <User className="h-3.5 w-3.5 text-gray-400" />
                              {visit.caregiverFirstName} {visit.caregiverLastName}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium text-xs">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap text-gray-700">
                          {formatDuration(visit.actualDuration ?? visit.scheduledDuration)}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <Badge className={getStatusBadgeClass(visit.status)} variant="secondary">
                            {visit.status.replace(/_/g, ' ')}
                          </Badge>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {unassigned && (
                              <Link
                                to={`/scheduling?clientId=${clientId}&assign=true&visitId=${visit.id}`}
                              >
                                <Button variant="outline" size="sm" className="h-8 text-xs">
                                  <UserPlus className="h-3.5 w-3.5 mr-1" />
                                  Assign Caregiver
                                </Button>
                              </Link>
                            )}
                            <Link to={`/scheduling/visits/${visit.id}`}>
                              <Button variant="ghost" size="sm" className="h-8 text-xs">
                                <ExternalLink className="h-3.5 w-3.5 mr-1" />
                                View/Edit
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex justify-between items-center pt-4 mt-2 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>
                <span className="text-sm text-gray-600">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};
