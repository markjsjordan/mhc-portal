/**
 * Nurse Dashboard (RN Clinical Command Center)
 *
 * Dedicated dashboard for Registered Nurses (RN) showing:
 * - Header with clinical subtitle and New Assessment primary CTA (RNDASH-06)
 * - 5-card Clinical Priorities triage row (RNDASH-02)
 * - Prioritized Clinical Alerts and Sign-Offs feed with severity pills (RNDASH-03)
 * - Today's RN Schedule panel with safe empty state (RNDASH-04)
 * - 2x2 Clinical Quick Actions grid (RNDASH-06)
 */

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/hooks';
import { EmptyState, DemoBadge } from '@/core/components';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import {
  Calendar,
  ClipboardList,
  Pill,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Users,
  Plus,
  Clock,
  ShieldCheck,
  Stethoscope,
  ArrowRight,
  Info,
} from 'lucide-react';

export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertFilter = 'all' | 'critical' | 'warning';

export interface ClinicalAlertItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'supervision' | 'care-plan' | 'medication' | 'sign-off';
  severity: AlertSeverity;
  dueLabel: string;
  actionLabel: string;
  route?: string;
}

export interface RnScheduleVisitItem {
  id: string;
  timeRange: string;
  clientLabel: string;
  visitType: string;
  location: string;
  status: 'scheduled' | 'in-progress' | 'completed';
  route?: string;
}

export interface WatchlistItem {
  id: string;
  clientLabel: string;
  category: 'fall-risk' | 'medication' | 'allergy' | 'clinical-risk';
  badgeLabel: string;
  severity: 'high' | 'moderate';
  summary: string;
  route?: string;
}

export interface NurseDashboardProps {
  /** Optional override for clinical alerts feed (useful for tests & future API wiring). */
  alerts?: ClinicalAlertItem[];
  /** Optional override for today's RN schedule panel (useful for tests & future API wiring). */
  todayVisits?: RnScheduleVisitItem[];
  /** Optional override for safety and medication watchlist (useful for tests & future API wiring). */
  watchlist?: WatchlistItem[];
}

const DEFAULT_ALERTS: ClinicalAlertItem[] = [
  {
    id: 'alert-1',
    title: '60-day supervision visit overdue',
    subtitle: 'Demo Client A · Last visit 64 days ago',
    category: 'supervision',
    severity: 'critical',
    dueLabel: 'Overdue 4 days',
    actionLabel: 'Schedule',
    route: '/scheduling',
  },
  {
    id: 'alert-2',
    title: 'Medication change awaiting RN sign-off',
    subtitle: 'Demo Client B · Metformin dosage update',
    category: 'medication',
    severity: 'warning',
    dueLabel: 'Due today',
    actionLabel: 'Review',
    route: '/care-plans',
  },
  {
    id: 'alert-3',
    title: 'Care plan requires 60-day review',
    subtitle: 'Demo Client C · Post-Surgical Recovery Plan',
    category: 'care-plan',
    severity: 'warning',
    dueLabel: 'Due in 2 days',
    actionLabel: 'Review',
    route: '/care-plans',
  },
  {
    id: 'alert-4',
    title: 'Quarterly clinical assessment note ready',
    subtitle: 'Demo Client D · Draft saved by care coordinator',
    category: 'sign-off',
    severity: 'info',
    dueLabel: 'Due in 5 days',
    actionLabel: 'Open',
    route: '/care-plans',
  },
];

const DEFAULT_TODAY_VISITS: RnScheduleVisitItem[] = [
  {
    id: 'visit-1',
    timeRange: '9:00 AM – 10:00 AM',
    clientLabel: 'Demo Client A',
    visitType: '60-day RN Supervision Visit',
    location: 'Home Visit · North Zone',
    status: 'completed',
    route: '/scheduling',
  },
  {
    id: 'visit-2',
    timeRange: '11:30 AM – 12:30 PM',
    clientLabel: 'Demo Client B',
    visitType: 'Medication Reconciliation',
    location: 'Home Visit · Central Zone',
    status: 'in-progress',
    route: '/scheduling',
  },
  {
    id: 'visit-3',
    timeRange: '2:00 PM – 3:00 PM',
    clientLabel: 'Demo Client C',
    visitType: 'Initial Nursing Assessment',
    location: 'Home Visit · West Zone',
    status: 'scheduled',
    route: '/scheduling',
  },
];

const DEFAULT_WATCHLIST: WatchlistItem[] = [
  {
    id: 'watch-1',
    clientLabel: 'Demo Client A',
    category: 'fall-risk',
    badgeLabel: 'Fall Risk',
    severity: 'high',
    summary: 'Recent gait instability noted; walker required for transfers.',
    route: '/clients',
  },
  {
    id: 'watch-2',
    clientLabel: 'Demo Client B',
    category: 'medication',
    badgeLabel: 'High-Alert Med',
    severity: 'high',
    summary: 'Anticoagulant therapy monitoring; verify INR check scheduled.',
    route: '/care-plans',
  },
  {
    id: 'watch-3',
    clientLabel: 'Demo Client C',
    category: 'allergy',
    badgeLabel: 'Allergy Flag',
    severity: 'moderate',
    summary: 'Documented penicillin allergy; confirm MAR banner before orders.',
    route: '/clients',
  },
];

function getWatchlistBadgeStyles(category: WatchlistItem['category']) {
  switch (category) {
    case 'fall-risk':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'medication':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    case 'allergy':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'clinical-risk':
      return 'bg-sky-100 text-sky-800 border-sky-200';
  }
}

const SEVERITY_RANK: Record<AlertSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

function getSeverityStyles(severity: AlertSeverity) {
  switch (severity) {
    case 'critical':
      return {
        pill: 'bg-red-100 text-red-800 border-red-200',
        border: 'border-l-red-500',
        label: 'Critical',
        icon: <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0" />,
      };
    case 'warning':
      return {
        pill: 'bg-amber-100 text-amber-800 border-amber-200',
        border: 'border-l-amber-500',
        label: 'Warning',
        icon: <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />,
      };
    case 'info':
      return {
        pill: 'bg-sky-100 text-sky-800 border-sky-200',
        border: 'border-l-sky-500',
        label: 'Sign-off',
        icon: <Info className="h-4 w-4 text-sky-600 flex-shrink-0" />,
      };
  }
}

function getVisitStatusStyles(status: RnScheduleVisitItem['status']) {
  switch (status) {
    case 'completed':
      return {
        pill: 'bg-green-100 text-green-800',
        label: 'Completed',
      };
    case 'in-progress':
      return {
        pill: 'bg-blue-100 text-blue-800',
        label: 'In Progress',
      };
    case 'scheduled':
      return {
        pill: 'bg-slate-100 text-slate-700',
        label: 'Scheduled',
      };
  }
}

interface PriorityCardProps {
  label: string;
  value: number;
  helperText: string;
  icon: React.ReactNode;
  iconBg: string;
  accent?: 'default' | 'danger' | 'warning';
  onClick?: () => void;
}

const PriorityCard: React.FC<PriorityCardProps> = ({
  label,
  value,
  helperText,
  icon,
  iconBg,
  accent = 'default',
  onClick,
}) => {
  let accentClass = 'border-gray-200/80 hover:border-primary/40';
  if (accent === 'danger' && value > 0) {
    accentClass = 'border-red-200/90 hover:border-red-300';
  } else if (accent === 'warning' && value > 0) {
    accentClass = 'border-amber-200/90 hover:border-amber-300';
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <Card
      className={`p-4 border shadow-sm transition-all duration-200 ${accentClass} ${
        onClick
          ? 'cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50'
          : ''
      }`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? handleKeyDown : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-gray-600 leading-snug">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-gray-900">{value}</p>
          <p className="mt-1 text-xs text-gray-500">{helperText}</p>
        </div>
        <div className={`p-2 rounded-lg flex-shrink-0 ${iconBg}`}>{icon}</div>
      </div>
    </Card>
  );
};

export const NurseDashboard: React.FC<NurseDashboardProps> = ({
  alerts = DEFAULT_ALERTS,
  todayVisits = DEFAULT_TODAY_VISITS,
  watchlist = DEFAULT_WATCHLIST,
}) => {
  useAuth();
  const navigate = useNavigate();
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');

  const safeNavigate = (path: string) => {
    Promise.resolve(navigate(path)).catch(() => {});
  };

  const sortedAlerts = useMemo(
    () => [...alerts].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]),
    [alerts],
  );

  const filteredAlerts = useMemo(() => {
    if (alertFilter === 'all') return sortedAlerts;
    return sortedAlerts.filter((item) => item.severity === alertFilter);
  }, [alertFilter, sortedAlerts]);

  const counts = useMemo(() => {
    const critical = alerts.filter((a) => a.severity === 'critical').length;
    const warning = alerts.filter((a) => a.severity === 'warning').length;
    const supervision = alerts.filter((a) => a.category === 'supervision').length;
    const carePlans = alerts.filter((a) => a.category === 'care-plan').length;
    const medications = alerts.filter((a) => a.category === 'medication').length;
    const signOffs = alerts.filter((a) => a.category === 'sign-off').length;
    return { critical, warning, supervision, carePlans, medications, signOffs };
  }, [alerts]);

  const priorityCards: PriorityCardProps[] = [
    {
      label: 'Overdue Supervisions',
      value: counts.supervision,
      helperText: counts.supervision > 0 ? 'Needs scheduling' : 'All up to date',
      icon: <Calendar className="h-4 w-4 text-red-600" />,
      iconBg: 'bg-red-50',
      accent: 'danger',
      onClick: () => setAlertFilter('critical'),
    },
    {
      label: 'Care Plans Due',
      value: counts.carePlans,
      helperText: '60-day RN reviews',
      icon: <ClipboardList className="h-4 w-4 text-amber-600" />,
      iconBg: 'bg-amber-50',
      accent: 'warning',
      onClick: () => safeNavigate('/care-plans?filter=review-due'),
    },
    {
      label: 'Med Approvals',
      value: counts.medications,
      helperText: 'Pending order review',
      icon: <Pill className="h-4 w-4 text-purple-600" />,
      iconBg: 'bg-purple-50',
      accent: 'warning',
      onClick: () => setAlertFilter('warning'),
    },
    {
      label: 'Pending Sign-Offs',
      value: counts.signOffs,
      helperText: 'Assessment notes',
      icon: <ShieldCheck className="h-4 w-4 text-sky-600" />,
      iconBg: 'bg-sky-50',
      onClick: () => setAlertFilter('all'),
    },
    {
      label: 'Visits Today',
      value: todayVisits.length,
      helperText: todayVisits.length > 0 ? 'On RN schedule' : 'Clear schedule',
      icon: <Users className="h-4 w-4 text-emerald-600" />,
      iconBg: 'bg-emerald-50',
      onClick: () => safeNavigate('/scheduling'),
    },
  ];

  const quickActions = [
    {
      label: 'Schedule Supervision Visit',
      description: 'Assign 60-day or quarterly RN visit',
      icon: <Calendar className="h-5 w-5 text-primary-600" />,
      onClick: () => safeNavigate('/scheduling'),
    },
    {
      label: 'Create Care Plan',
      description: 'Start a new client plan of care',
      icon: <ClipboardList className="h-5 w-5 text-emerald-600" />,
      onClick: () => safeNavigate('/care-plans/new'),
    },
    {
      label: 'Clinical Assessments',
      description: 'Review active client assessments',
      icon: <Stethoscope className="h-5 w-5 text-sky-600" />,
      onClick: () => safeNavigate('/care-plans'),
    },
    {
      label: 'Clinical Reports',
      description: 'Quality metrics & compliance exports',
      icon: <FileText className="h-5 w-5 text-indigo-600" />,
      onClick: () => safeNavigate('/analytics/reports'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header with New Assessment primary CTA (RNDASH-06) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">
              Nurse Dashboard
            </h1>
            <span
              data-testid="nurse-role-badge"
              className="inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-100 text-teal-700 border border-teal-200"
            >
              Nurse
            </span>
            <DemoBadge size="sm" />
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Clinical priorities, alerts &amp; sign-offs, and today&apos;s RN schedule
          </p>
        </div>
        <Button onClick={() => safeNavigate('/care-plans/new')} className="self-start sm:self-auto">
          <Plus className="h-4 w-4 mr-2" />
          New Assessment
        </Button>
      </div>

      {/* 5-card Clinical Priorities triage row (RNDASH-02) */}
      <section aria-label="Clinical Priorities">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-gray-900">Clinical Priorities</h2>
          <span className="text-xs text-gray-500">Click any card to triage</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {priorityCards.map((card) => (
            <PriorityCard key={card.label} {...card} />
          ))}
        </div>
      </section>

      {/* Main content split: Clinical Alerts feed (RNDASH-03) + Today's RN Schedule (RNDASH-04) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Prioritized Clinical Alerts and Sign-Offs feed */}
        <Card className="lg:col-span-2 border border-gray-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base font-semibold text-gray-900">
                  Clinical Alerts and Sign-Offs
                </CardTitle>
                <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-100 text-slate-700">
                  {filteredAlerts.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5" role="group" aria-label="Filter clinical alerts">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'critical', label: `Critical (${counts.critical})` },
                    { key: 'warning', label: `Warning (${counts.warning})` },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.key}
                    variant={alertFilter === tab.key ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setAlertFilter(tab.key)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredAlerts.length > 0 ? (
              <div className="space-y-2.5">
                {filteredAlerts.map((alert) => {
                  const styles = getSeverityStyles(alert.severity);
                  return (
                    <div
                      key={alert.id}
                      className={`p-3.5 rounded-lg border border-gray-200/80 border-l-4 ${styles.border} bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5">{styles.icon}</div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-gray-900">{alert.title}</p>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full border ${styles.pill}`}
                            >
                              {styles.label}
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 mt-0.5">{alert.subtitle}</p>
                          <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {alert.dueLabel}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="self-start sm:self-center flex-shrink-0"
                        onClick={() => safeNavigate(alert.route ?? '/care-plans')}
                      >
                        {alert.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="All caught up"
                description={
                  alertFilter === 'all'
                    ? 'There are no open clinical alerts or pending sign-offs right now.'
                    : `No ${alertFilter} clinical alerts require your attention right now.`
                }
                icon={<CheckCircle2 className="h-10 w-10 text-emerald-600" />}
              />
            )}
          </CardContent>
        </Card>

        {/* Today's RN Schedule panel (RNDASH-04) */}
        <Card className="border border-gray-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold text-gray-900">
                Today&apos;s RN Schedule
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-primary-700"
                onClick={() => safeNavigate('/scheduling')}
              >
                View All
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {todayVisits.length > 0 ? (
              <div className="space-y-3">
                {todayVisits.map((visit) => {
                  const statusStyles = getVisitStatusStyles(visit.status);
                  return (
                    <div
                      key={visit.id}
                      className="p-3 rounded-lg border border-gray-200/80 bg-slate-50/50 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-gray-600 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {visit.timeRange}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${statusStyles.pill}`}
                        >
                          {statusStyles.label}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-gray-900">
                        {visit.visitType}
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        {visit.clientLabel} · {visit.location}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No RN visits scheduled today"
                description="Your calendar is clear for today. Schedule a supervision visit or assessment when ready."
                icon={<Calendar className="h-10 w-10 text-slate-400" />}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Safety and Medication Watchlist card (RNDASH-05) */}
      <Card className="border border-gray-200/80 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base font-semibold text-gray-900">
                Safety and Medication Watchlist
              </CardTitle>
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-100 text-slate-700">
                {watchlist.length}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-primary-700"
              onClick={() => safeNavigate('/clients')}
            >
              View Clients
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {watchlist.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {watchlist.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-gray-200/80 bg-white hover:bg-slate-50/70 transition-colors flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900">{item.clientLabel}</p>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full border ${getWatchlistBadgeStyles(item.category)}`}
                      >
                        {item.badgeLabel}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 mt-1.5">{item.summary}</p>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span
                      className={`text-[11px] font-medium ${
                        item.severity === 'high' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {item.severity === 'high' ? 'High Priority' : 'Monitor'}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => safeNavigate(item.route ?? '/clients')}
                    >
                      Review
                      <ArrowRight className="h-3 w-3 ml-1" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No active safety or medication flags"
              description="Clients with fall risks, high-alert medications, or allergy flags will appear here for RN monitoring."
              icon={<ShieldCheck className="h-10 w-10 text-teal-600" />}
            />
          )}
        </CardContent>
      </Card>

      {/* 2x2 Clinical Quick Actions grid (RNDASH-06) */}
      <Card className="border border-gray-200/80 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-gray-900">
            Clinical Quick Actions
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {quickActions.map((action) => (
              <Button
                key={action.label}
                variant="outline"
                className="h-auto justify-start p-4 text-left hover:border-primary/40"
                onClick={action.onClick}
              >
                <div className="mr-3 flex-shrink-0">{action.icon}</div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900">{action.label}</div>
                  <div className="text-xs font-normal text-gray-500 mt-0.5">
                    {action.description}
                  </div>
                </div>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
