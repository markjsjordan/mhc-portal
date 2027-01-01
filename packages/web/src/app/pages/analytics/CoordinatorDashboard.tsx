/**
 * Coordinator Dashboard Page
 * Real-time operational dashboard for care coordinators
 */


import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Users,
  Clock,
  AlertCircle,
  CheckCircle,
  Activity,
  UserPlus,
  ClipboardList,
  ArrowRight,
  CalendarPlus,
  FileText,
  CalendarClock,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingSpinner, ErrorMessage } from '@/core/components';
import { KPICard } from './components/KPICard';
import { AlertsList } from './components/charts/AlertsList';
import {
  useDashboardStats,
  useComplianceAlerts,
} from '@/verticals/analytics-reporting/hooks/useAnalytics';
import { useClients } from '@/verticals/client-demographics/hooks/useClients';
import type { ComplianceAlert } from '@/types/analytics-types';

const REAL_TIME_REFRESH_INTERVAL = 60000; // 60 seconds

type AlertFilter = 'ALL' | 'HIGH' | 'MEDIUM' | 'INFO';

export interface VisitNoteHighlight {
  id: string;
  author: string;
  timestamp: string;
  summary: string;
  clientLabel?: string;
}

export interface CareMilestone {
  id: string;
  title: string;
  dueDate: string;
  category?: string;
  clientLabel?: string;
}

export interface CoordinatorDashboardProps {
  recentVisitNotes?: VisitNoteHighlight[];
  upcomingMilestones?: CareMilestone[];
}

const ALERT_FILTER_OPTIONS: ReadonlyArray<{ value: AlertFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'HIGH', label: 'Critical / High' },
  { value: 'MEDIUM', label: 'Warning' },
  { value: 'INFO', label: 'Info' },
];

function matchesAlertFilter(alert: ComplianceAlert, filter: AlertFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'HIGH') return alert.severity === 'CRITICAL' || alert.severity === 'HIGH';
  if (filter === 'MEDIUM') return alert.severity === 'MEDIUM' || alert.severity === 'WARNING';
  return alert.severity === 'INFO';
}

export function CoordinatorDashboard({
  recentVisitNotes = [],
  upcomingMilestones = [],
}: CoordinatorDashboardProps = {}) {
  const navigate = useNavigate();
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('ALL');

  // Memoize filter to prevent infinite re-renders
  const todayFilter = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      dateRange: {
        startDate: today,
        endDate: today,
      },
    };
  }, []);

  // Fetch data with real-time polling
  const {
    data: dashboardStats,
    isLoading: statsLoading,
    error: statsError,
  } = useDashboardStats({ refetchInterval: REAL_TIME_REFRESH_INTERVAL });

  const {
    data: alerts,
    isLoading: alertsLoading,
    error: alertsError,
  } = useComplianceAlerts(todayFilter, { refetchInterval: REAL_TIME_REFRESH_INTERVAL });

  // Active Clients count comes from the real GET /api/clients endpoint,
  // filtered to ACTIVE status. pageSize=1 since only the `total` count is
  // needed here, not the item list.
  const { data: activeClientsResult, isLoading: activeClientsLoading } = useClients({
    status: ['ACTIVE'],
    pageSize: 1,
  });
  const activeClientsCount = activeClientsResult?.total;

  const filteredAlerts = useMemo(() => {
    if (!alerts) return [];
    return alerts.filter((alert) => matchesAlertFilter(alert, alertFilter));
  }, [alerts, alertFilter]);

  const inProgressCount = dashboardStats?.inProgress ?? 0;
  const completedTodayCount = dashboardStats?.completedToday ?? 0;
  const upcomingCount = dashboardStats?.upcoming ?? 0;
  const needsReviewCount = dashboardStats?.needsReview ?? 0;
  const totalTodayActivity = inProgressCount + completedTodayCount + upcomingCount + needsReviewCount;
  const completionPct =
    totalTodayActivity > 0 ? Math.round((completedTodayCount / totalTodayActivity) * 100) : 0;

  const safeNavigate = (path: string) => {
    Promise.resolve(navigate(path)).catch(() => {});
  };

  const isLoading = statsLoading || alertsLoading;
  const error = statsError ?? alertsError;

  if (error) {
    return (
      <div className="p-6">
        <ErrorMessage message="Failed to load dashboard data. Please try again." />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header with Intake CTA (CDASH-06) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Coordinator Dashboard</h1>
          <p className="mt-1 text-sm text-gray-600">
            Real-time operational overview
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Activity className="h-4 w-4 animate-pulse text-green-600" />
            <span>Auto-refreshing (60s)</span>
          </div>
          <Button
            type="button"
            onClick={() => safeNavigate('/clients/new')}
            className="gap-2"
          >
            <UserPlus className="h-4 w-4" />
            <span>New Client Intake</span>
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      ) : (
        <>
          {/* CDASH-01: Consolidated Client Caseload & Needs Triage Row */}
          <section aria-label="Client Caseload and Triage">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard
                title="Active Clients"
                value={activeClientsLoading || activeClientsCount === undefined ? '—' : activeClientsCount}
                subtitle="Your caseload"
                icon={<Users className="h-8 w-8 text-primary-600" />}
                onClick={() => safeNavigate('/clients')}
              />
              <KPICard
                title="Needs Review"
                value={needsReviewCount}
                subtitle="Requires attention"
                icon={<AlertCircle className="h-8 w-8 text-red-600" />}
                onClick={() => safeNavigate('/visits')}
              />
              <KPICard
                title="In Progress"
                value={inProgressCount}
                subtitle="Visits happening now"
                icon={<Clock className="h-8 w-8 text-blue-600" />}
                onClick={() => safeNavigate('/visits')}
              />
              <KPICard
                title="Upcoming"
                value={upcomingCount}
                subtitle="Next 24 hours"
                icon={<Calendar className="h-8 w-8 text-purple-600" />}
                onClick={() => safeNavigate('/schedule')}
              />
            </div>
          </section>

          {/* Main Grid: Today's Client Activity (CDASH-03) + Client Alerts (CDASH-02) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* CDASH-03: Today's Client Activity */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-lg font-semibold text-gray-900">
                    Today&apos;s Client Activity
                  </CardTitle>
                  <CardDescription className="text-sm text-gray-600">
                    Daily visit progress and caseload status
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => safeNavigate('/schedule')}
                  className="gap-1 text-sm"
                >
                  <span>Schedule</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {totalTodayActivity === 0 ? (
                  <div className="text-center py-6 text-gray-500">
                    <Calendar className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">No client visit activity recorded for today yet</p>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="flex items-center justify-between text-xs text-gray-600 mb-1.5">
                        <span>Completion progress</span>
                        <span className="font-medium text-gray-900">{completionPct}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-green-500 transition-all"
                          style={{ width: `${completionPct}%` }}
                          role="progressbar"
                          aria-valuenow={completionPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label="Today's visit completion progress"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-gray-200 p-3">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <CheckCircle className="h-4 w-4 text-green-600" />
                          <span>Completed Today</span>
                        </div>
                        <p className="mt-1 text-2xl font-bold text-gray-900">
                          {completedTodayCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 p-3">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Clock className="h-4 w-4 text-blue-600" />
                          <span>In Progress</span>
                        </div>
                        <p className="mt-1 text-2xl font-bold text-gray-900">
                          {inProgressCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 p-3">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Calendar className="h-4 w-4 text-purple-600" />
                          <span>Upcoming</span>
                        </div>
                        <p className="mt-1 text-2xl font-bold text-gray-900">
                          {upcomingCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 p-3">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <AlertCircle className="h-4 w-4 text-red-600" />
                          <span>Needs Review</span>
                        </div>
                        <p className="mt-1 text-2xl font-bold text-gray-900">
                          {needsReviewCount}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* CDASH-02: Compact Client Alerts Feed with Filter & Empty State */}
            <Card>
              <CardHeader className="pb-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg font-semibold text-gray-900">
                      Client Alerts
                    </CardTitle>
                    <CardDescription className="text-sm text-gray-600">
                      High-priority client issues
                    </CardDescription>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      alerts && alerts.length > 0
                        ? 'bg-red-100 text-red-800 border-red-200'
                        : 'bg-green-100 text-green-800 border-green-200'
                    }
                  >
                    {filteredAlerts.length} {filteredAlerts.length === 1 ? 'Alert' : 'Alerts'}
                  </Badge>
                </div>

                {/* Severity Filter Pills */}
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter alerts by severity">
                  {ALERT_FILTER_OPTIONS.map((option) => {
                    const isActive = alertFilter === option.value;
                    return (
                      <Button
                        key={option.value}
                        type="button"
                        variant="ghost"
                        onClick={() => setAlertFilter(option.value)}
                        aria-pressed={isActive}
                        className={`h-auto px-2.5 py-1 rounded-full text-xs font-medium transition-colors border ${
                          isActive
                            ? 'bg-gray-900 text-white border-gray-900 hover:bg-gray-900 hover:text-white'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {option.label}
                      </Button>
                    );
                  })}
                </div>
              </CardHeader>
              <CardContent>
                {(() => {
                  if (!alerts || alerts.length === 0) {
                    return (
                      <div className="text-center py-6 text-gray-500">
                        <CheckCircle className="h-10 w-10 mx-auto mb-2 text-green-400" />
                        <p className="text-sm">No client alerts at this time</p>
                      </div>
                    );
                  }
                  if (filteredAlerts.length === 0) {
                    return (
                      <div className="text-center py-6 text-gray-500 space-y-2">
                        <p className="text-sm">No alerts match the selected filter</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setAlertFilter('ALL')}
                        >
                          Show all alerts
                        </Button>
                      </div>
                    );
                  }
                  return (
                    <div className="max-h-80 overflow-y-auto pr-1">
                      <AlertsList
                        alerts={filteredAlerts}
                        onAlertClick={() => safeNavigate('/compliance')}
                      />
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>

          {/* Highlights & Lookahead: Recent Visit Notes (CDASH-04) + Upcoming Care Milestones (CDASH-05) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* CDASH-04: Recent Visit Notes (48 hrs) */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-lg font-semibold text-gray-900">
                    Recent Visit Notes (48 hrs)
                  </CardTitle>
                  <CardDescription className="text-sm text-gray-600">
                    Latest shift highlights and observations
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => safeNavigate('/visits')}
                  className="gap-1 text-sm"
                >
                  <span>Visits</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent>
                {recentVisitNotes.length === 0 ? (
                  <div className="text-center py-6 text-gray-500">
                    <FileText className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">No visit notes recorded in the past 48 hours</p>
                  </div>
                ) : (
                  <ul className="space-y-3" aria-label="Recent visit notes">
                    {recentVisitNotes.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-lg border border-gray-200 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-gray-900">
                            {note.author}
                            {note.clientLabel ? (
                              <span className="font-normal text-gray-500">
                                {' '}· {note.clientLabel}
                              </span>
                            ) : null}
                          </span>
                          <span className="text-xs text-gray-500 whitespace-nowrap">
                            {note.timestamp}
                          </span>
                        </div>
                        <p className="text-sm text-gray-700">{note.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* CDASH-05: Upcoming Care Milestones (14 days) */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-lg font-semibold text-gray-900">
                    Upcoming Care Milestones (14 days)
                  </CardTitle>
                  <CardDescription className="text-sm text-gray-600">
                    Two-week lookahead for care plan checkpoints
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => safeNavigate('/care-plans')}
                  className="gap-1 text-sm"
                >
                  <span>Care Plans</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent>
                {upcomingMilestones.length === 0 ? (
                  <div className="text-center py-6 text-gray-500">
                    <CalendarClock className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">No upcoming care milestones in the next 14 days</p>
                  </div>
                ) : (
                  <ul className="space-y-3" aria-label="Upcoming care milestones">
                    {upcomingMilestones.map((milestone) => (
                      <li
                        key={milestone.id}
                        className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 p-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {milestone.title}
                          </p>
                          {(milestone.clientLabel ?? milestone.category) && (
                            <p className="text-xs text-gray-500">
                              {[milestone.clientLabel, milestone.category]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                        <Badge
                          variant="outline"
                          className="shrink-0 bg-blue-50 text-blue-800 border-blue-200"
                        >
                          {milestone.dueDate}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* CDASH-06: Client Quick Actions Grid */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-semibold text-gray-900">
                Client Quick Actions
              </CardTitle>
              <CardDescription className="text-sm text-gray-600">
                Common coordinator workflows
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => safeNavigate('/clients/new')}
                  className="h-auto justify-start flex items-center gap-3 rounded-lg border border-gray-200 p-3.5 text-left hover:bg-gray-50 hover:border-gray-300 transition-colors font-normal"
                >
                  <div className="rounded-md bg-primary-50 p-2 text-primary-600">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">Add New Client</p>
                    <p className="text-xs text-gray-500 truncate">Start intake form</p>
                  </div>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => safeNavigate('/clients')}
                  className="h-auto justify-start flex items-center gap-3 rounded-lg border border-gray-200 p-3.5 text-left hover:bg-gray-50 hover:border-gray-300 transition-colors font-normal"
                >
                  <div className="rounded-md bg-blue-50 p-2 text-blue-600">
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">Client Directory</p>
                    <p className="text-xs text-gray-500 truncate">Browse active caseload</p>
                  </div>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => safeNavigate('/schedule')}
                  className="h-auto justify-start flex items-center gap-3 rounded-lg border border-gray-200 p-3.5 text-left hover:bg-gray-50 hover:border-gray-300 transition-colors font-normal"
                >
                  <div className="rounded-md bg-purple-50 p-2 text-purple-600">
                    <CalendarPlus className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">Schedule Visits</p>
                    <p className="text-xs text-gray-500 truncate">Open calendar view</p>
                  </div>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => safeNavigate('/care-plans')}
                  className="h-auto justify-start flex items-center gap-3 rounded-lg border border-gray-200 p-3.5 text-left hover:bg-gray-50 hover:border-gray-300 transition-colors font-normal"
                >
                  <div className="rounded-md bg-green-50 p-2 text-green-600">
                    <ClipboardList className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">Care Plans</p>
                    <p className="text-xs text-gray-500 truncate">Review &amp; update plans</p>
                  </div>
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
