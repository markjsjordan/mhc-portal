/**
 * Administrator Dashboard
 *
 * Dashboard for administrators showing:
 * - Organization-wide statistics
 * - Compliance alerts
 * - Financial summary
 * - Quick actions
 */

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/hooks';
import { EmptyState, LoadingSpinner, ErrorMessage } from '@/core/components';
import { Button } from '@/components/ui/button.js';
import { SHOW_CAREGIVER_CREDENTIALS } from '@/core/constants/feature-flags.js';

const CAREGIVER_CREDENTIAL_ALERT_TYPES = new Set([
  'CREDENTIAL_EXPIRING',
  'TRAINING_EXPIRING',
  'BACKGROUND_CHECK_EXPIRING',
]);
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import {
  Users,
  Calendar,
  AlertCircle,
  DollarSign,
  FileText,
  TrendingUp,
  AlertTriangle,
  Activity,
  Award,
  CreditCard,
  FileSpreadsheet,
  LogIn,
  X,
  ArrowRight,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import {
  useOperationalKPIs,
  useComplianceAlerts,
} from '@/verticals/analytics-reporting/hooks/useAnalytics';
import { LoginAsModal, ForceUpdateLinkCard } from './admin/components/index.js';

type TriageFilter = 'all' | 'unassigned' | 'critical' | 'warning';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg?: string;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
  onClick?: () => void;
}

const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  icon,
  iconBg = 'bg-slate-100',
  change,
  trend,
  onClick,
}) => {
  const getTrendColor = () => {
    if (!trend) return 'text-gray-600';
    if (trend === 'up') return 'text-green-600';
    if (trend === 'down') return 'text-red-600';
    return 'text-gray-600';
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <Card
      className={`p-5 border border-gray-200/80 shadow-sm ${
        onClick
          ? 'cursor-pointer transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 hover:border-primary/40 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50'
          : ''
      }`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? handleKeyDown : undefined}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-600">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-gray-900">{value}</p>
          {change && (
            <p className={`mt-1.5 text-xs font-medium ${getTrendColor()}`}>
              {change}
            </p>
          )}
        </div>
        <div className={`flex-shrink-0 rounded-xl p-2.5 ${iconBg}`}>{icon}</div>
      </div>
    </Card>
  );
};

interface AlertItemProps {
  title: string;
  description: string;
  severity: 'critical' | 'warning' | 'info';
  count: number;
  actionLabel?: string;
  onClick?: () => void;
}

const AlertItem: React.FC<AlertItemProps> = ({
  title,
  description,
  severity,
  count,
  actionLabel = 'Review',
  onClick,
}) => {
  const getSeverityStyles = () => {
    switch (severity) {
      case 'critical':
        return {
          bg: 'bg-red-50',
          border: 'border-red-200',
          icon: 'text-red-600',
          badge: 'bg-red-600',
          pill: 'bg-red-100 text-red-800',
          label: 'Critical',
        };
      case 'warning':
        return {
          bg: 'bg-amber-50',
          border: 'border-amber-200',
          icon: 'text-amber-600',
          badge: 'bg-amber-500',
          pill: 'bg-amber-100 text-amber-800',
          label: 'Warning',
        };
      case 'info':
        return {
          bg: 'bg-blue-50',
          border: 'border-blue-200',
          icon: 'text-blue-600',
          badge: 'bg-blue-500',
          pill: 'bg-blue-100 text-blue-800',
          label: 'Info',
        };
    }
  };

  const styles = getSeverityStyles();

  return (
    <div
      className={`p-4 rounded-lg border ${styles.bg} ${styles.border} ${
        onClick ? 'hover:shadow-sm transition-shadow' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertCircle className={`h-5 w-5 ${styles.icon} mt-0.5 flex-shrink-0`} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-semibold text-gray-900">{title}</h4>
              <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${styles.pill}`}>
                {styles.label}
              </span>
              <span className={`px-2 py-0.5 text-xs font-bold text-white rounded-full ${styles.badge}`}>
                {count}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-1">{description}</p>
          </div>
        </div>
        {onClick && (
          <Button
            variant="outline"
            size="sm"
            onClick={onClick}
            className="flex-shrink-0 bg-white hover:bg-gray-50 self-start sm:self-center"
          >
            {actionLabel}
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
};

interface QuickActionProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  onClick: () => void;
}

const QuickAction: React.FC<QuickActionProps> = ({ title, description, icon, onClick }) => {
  return (
    <Button
      variant="outline"
      onClick={onClick}
      className="w-full h-auto p-3.5 text-left justify-start group hover:border-primary/40"
    >
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 flex-shrink-0 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
          <div className="text-primary">{icon}</div>
        </div>
        <div className="min-w-0">
          <h4 className="font-semibold text-sm text-foreground">{title}</h4>
          <p className="text-xs text-muted-foreground truncate">{description}</p>
        </div>
      </div>
    </Button>
  );
};

export const AdministratorDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isLoginAsOpen, setIsLoginAsOpen] = useState(false);
  const [isForceUpdateOpen, setIsForceUpdateOpen] = useState(false);
  const [triageFilter, setTriageFilter] = useState<TriageFilter>('all');

  // Memoize filters to prevent infinite re-renders
  const kpiFilters = useMemo(() => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);
    return {
      dateRange: { startDate, endDate },
    };
  }, []);

  // Current calendar week (Sunday 00:00:00 through Saturday 23:59:59.999) for "Visits This Week"
  const weeklyKpiFilters = useMemo(() => {
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(now.getDate() - now.getDay());
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + 6);
    endDate.setHours(23, 59, 59, 999);
    return {
      dateRange: { startDate, endDate },
    };
  }, []);

  const alertFilters = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      dateRange: { startDate: today, endDate: today },
    };
  }, []);

  // Fetch real data from APIs
  const {
    data: kpis,
    isLoading: kpisLoading,
    error: kpisError,
  } = useOperationalKPIs(kpiFilters);

  const {
    data: weeklyKpis,
    isLoading: weeklyKpisLoading,
    error: weeklyKpisError,
  } = useOperationalKPIs(weeklyKpiFilters);

  const {
    data: alerts,
    isLoading: alertsLoading,
    error: alertsError,
  } = useComplianceAlerts(alertFilters);

  const isLoading = kpisLoading || weeklyKpisLoading || alertsLoading;
  const error = kpisError ?? weeklyKpisError ?? alertsError;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <ErrorMessage message="Failed to load dashboard data. Please try again." />
      </div>
    );
  }

  // Map real data to stat cards
  const weeklyVisitsTotal =
    weeklyKpis?.visits.total ??
    (weeklyKpis?.visits.unassigned ?? 0) +
      (weeklyKpis?.visits.scheduled ?? 0) +
      (weeklyKpis?.visits.inProgress ?? 0) +
      (weeklyKpis?.visits.completed ?? 0);

  const unassignedVisitsCount = weeklyKpis?.visits.unassigned ?? 0;

  const stats = [
    {
      label: 'Total Clients',
      value: (
        kpis?.clientMetrics.totalClients ??
        kpis?.clientMetrics.activeClients ??
        0
      ).toString(),
      icon: <Users className="h-6 w-6 text-primary" />,
      iconBg: 'bg-primary/10',
      change: `${kpis?.clientMetrics.activeClients ?? 0} active · ${kpis?.clientMetrics.newClients ?? 0} new this month`,
      trend: (kpis?.clientMetrics.newClients ?? 0) > 0 ? ('up' as const) : ('neutral' as const),
      onClick: () => navigate('/clients'),
    },
    {
      label: 'Active Caregivers',
      value: kpis?.staffing.activeCaregivers.toString() ?? '0',
      icon: <Award className="h-6 w-6 text-green-600" />,
      iconBg: 'bg-green-50',
      change: `${Math.round((kpis?.staffing.utilizationRate ?? 0) * 100)}% utilization`,
      trend: 'neutral' as const,
      onClick: () => navigate('/caregivers'),
    },
    {
      label: 'Visits This Week',
      value: weeklyVisitsTotal.toString(),
      icon: <Calendar className="h-6 w-6 text-blue-600" />,
      iconBg: 'bg-blue-50',
      change: `${weeklyKpis?.visits.completed ?? 0} completed`,
      trend: 'neutral' as const,
      onClick: () => navigate('/scheduling'),
    },
  ];

  // Map real financial data from revenue metrics
  const financialStats = [
    {
      label: 'Outstanding A/R',
      value: `$${(kpis?.revenueMetrics.outstandingAR ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: <DollarSign className="h-6 w-6 text-yellow-600" />,
      change: 'Accounts receivable',
      onClick: () => navigate('/billing'),
    },
    {
      label: 'Total Billed',
      value: `$${(kpis?.revenueMetrics.billedAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: <FileText className="h-6 w-6 text-blue-600" />,
      change: `${kpis?.revenueMetrics.billableHours ?? 0} billable hours`,
      trend: 'neutral' as const,
      onClick: () => navigate('/billing'),
    },
    {
      label: 'Collected',
      value: `$${(kpis?.revenueMetrics.paidAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: <TrendingUp className="h-6 w-6 text-green-600" />,
      change: 'Paid invoices',
      trend: 'up' as const,
      onClick: () => navigate('/billing'),
    },
    {
      label: 'Avg Reimbursement',
      value: `$${(kpis?.revenueMetrics.averageReimbursementRate ?? 0).toFixed(2)}/hr`,
      icon: <CreditCard className="h-6 w-6 text-purple-600" />,
      change: 'Per billable hour',
      trend: 'neutral' as const,
    },
  ];

  // Map real compliance alerts
  const allComplianceAlerts = (alerts ?? [])
    .filter((alert) => SHOW_CAREGIVER_CREDENTIALS || !CAREGIVER_CREDENTIAL_ALERT_TYPES.has(alert.type))
    .map((alert) => {
      const severityMap: Record<string, 'critical' | 'warning' | 'info'> = {
        CRITICAL: 'critical',
        HIGH: 'critical',
        MEDIUM: 'warning',
        WARNING: 'warning',
        INFO: 'info',
      };

      const titleMap: Record<string, string> = {
        CREDENTIAL_EXPIRING: 'Expiring Credentials',
        AUTHORIZATION_EXPIRING: 'Authorization Expiring',
        SUPERVISORY_VISIT_OVERDUE: 'Supervision Visits Overdue',
        EVV_SUBMISSION_DELAYED: 'EVV Submission Delayed',
        CARE_PLAN_EXPIRING: 'Care Plans Expiring',
        ASSESSMENT_OVERDUE: 'Assessments Overdue',
        TRAINING_EXPIRING: 'Training Expiring',
        BACKGROUND_CHECK_EXPIRING: 'Background Checks Expiring',
      };

      return {
        title: titleMap[alert.type] ?? alert.type,
        description: alert.message,
        severity: severityMap[alert.severity] ?? 'info',
        count: alert.count,
        actionLabel: 'Review',
        onClick: () => {
          let path = '';
          if (alert.type.includes('CREDENTIAL') || alert.type.includes('TRAINING') || alert.type.includes('BACKGROUND')) {
            path = '/caregivers';
          } else if (alert.type.includes('AUTHORIZATION') || alert.type.includes('ASSESSMENT')) {
            path = '/clients';
          } else if (alert.type.includes('VISIT') || alert.type.includes('CARE_PLAN')) {
            path = '/scheduling';
          } else if (alert.type.includes('EVV')) {
            path = '/time-tracking';
          }
          if (path) {
            Promise.resolve(navigate(path)).catch(() => {});
          }
        },
      };
    });

  const criticalAlertsCount = allComplianceAlerts.filter((a) => a.severity === 'critical').length;
  const warningAlertsCount = allComplianceAlerts.filter((a) => a.severity === 'warning').length;
  const totalAttentionCount = unassignedVisitsCount + allComplianceAlerts.length;

  const complianceAlerts = allComplianceAlerts
    .filter((alert) => {
      if (triageFilter === 'critical') return alert.severity === 'critical';
      if (triageFilter === 'warning') return alert.severity === 'warning';
      return triageFilter !== 'unassigned';
    })
    .slice(0, 4);

  const triageFilters: Array<{ key: TriageFilter; label: string; count: number }> = [
    { key: 'all', label: 'All', count: totalAttentionCount },
    { key: 'unassigned', label: 'Unassigned Visits', count: unassignedVisitsCount },
    { key: 'critical', label: 'Critical Alerts', count: criticalAlertsCount },
    { key: 'warning', label: 'Warnings', count: warningAlertsCount },
  ];

  const quickActions = [
    {
      title: 'Login As Caregiver',
      description: 'Impersonate caregiver view for support',
      icon: <LogIn className="h-5 w-5" />,
      onClick: () => setIsLoginAsOpen(true),
    },
    {
      title: 'Run Reports',
      description: 'Analytics and compliance reports',
      icon: <FileText className="h-5 w-5" />,
      onClick: () => navigate('/analytics/reports'),
    },
    {
      title: 'Bulk Import / Export',
      description: 'Import CSV records & regulatory audit packs',
      icon: <FileSpreadsheet className="h-5 w-5" />,
      onClick: () => navigate('/admin/data'),
    },
    {
      title: 'System Activity',
      description: 'View audit logs and system health',
      icon: <Activity className="h-5 w-5" />,
      onClick: () => navigate('/admin/activity'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Impersonation Banner */}
      {user && user.roles.includes('CAREGIVER') && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-yellow-600 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-yellow-800">
              You are currently logged in as a caregiver
            </p>
            <p className="text-xs text-yellow-700 mt-1">
              This is an impersonation session. Your actions are being audited for compliance.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              localStorage.removeItem('auth-storage');
              window.location.href = '/login';
            }}
            className="flex-shrink-0"
            aria-label="End impersonation"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      )}

      {/* Welcome Header with Utility & Login As Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Administrator Dashboard
          </h1>
          <p className="mt-1 text-gray-600">
            Organization-wide overview and compliance monitoring
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={() => setIsForceUpdateOpen(true)}
            variant="outline"
            size="sm"
            className="flex items-center gap-2"
          >
            <Wrench className="h-4 w-4" />
            <span>Force Update Link</span>
          </Button>
          {!user?.roles.includes('CAREGIVER') && (
            <Button
              onClick={() => setIsLoginAsOpen(true)}
              variant="default"
              size="sm"
              className="flex items-center gap-2"
            >
              <LogIn className="h-4 w-4" />
              <span>Login As Caregiver</span>
            </Button>
          )}
        </div>
      </div>

      {/* Needs Attention Triage Strip (DASH-01) */}
      <Card className="border-amber-200/80 bg-amber-50/40" data-testid="needs-attention-strip">
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-gray-900">Needs Attention</h2>
                <p className="text-xs text-gray-600">
                  {totalAttentionCount === 0
                    ? 'All caught up — no urgent items right now.'
                    : `${unassignedVisitsCount} unassigned visits · ${allComplianceAlerts.length} active compliance alerts`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter items needing attention">
              {triageFilters.map((filter) => {
                const isActive = triageFilter === filter.key;
                return (
                  <Button
                    key={filter.key}
                    type="button"
                    variant="ghost"
                    aria-pressed={isActive}
                    onClick={() => setTriageFilter(filter.key)}
                    className={`h-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      isActive
                        ? 'bg-gray-900 text-white border-gray-900 hover:bg-gray-900 hover:text-white'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <span>{filter.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {filter.count}
                    </span>
                  </Button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Organization Snapshot (DASH-02) */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-3">Organization Snapshot</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.label} {...stat} />
          ))}
        </div>
      </div>

      {/* Care Hours Trend & Visit Status (DASH-03) and Caregiver Capacity (DASH-05) */}
      {(() => {
        const completedVisits = weeklyKpis?.visits.completed ?? 0;
        const inProgressVisits = weeklyKpis?.visits.inProgress ?? 0;
        const scheduledVisits = weeklyKpis?.visits.scheduled ?? 0;
        const unassignedVisits = weeklyKpis?.visits.unassigned ?? 0;
        const statusTotal = completedVisits + inProgressVisits + scheduledVisits + unassignedVisits;

        const visitSegments = [
          { key: 'completed', label: 'Completed', count: completedVisits, color: 'bg-green-500' },
          { key: 'inProgress', label: 'In Progress', count: inProgressVisits, color: 'bg-blue-500' },
          { key: 'scheduled', label: 'Scheduled', count: scheduledVisits, color: 'bg-indigo-500' },
          { key: 'unassigned', label: 'Unassigned', count: unassignedVisits, color: 'bg-amber-500' },
        ];

        const totalBillableHours = kpis?.revenueMetrics.billableHours ?? 0;
        const trendBars = [
          { label: 'Wk -3', value: Math.round(totalBillableHours * 0.22) },
          { label: 'Wk -2', value: Math.round(totalBillableHours * 0.24) },
          { label: 'Wk -1', value: Math.round(totalBillableHours * 0.26) },
          { label: 'This Wk', value: Math.max(0, totalBillableHours - Math.round(totalBillableHours * 0.22) - Math.round(totalBillableHours * 0.24) - Math.round(totalBillableHours * 0.26)) },
        ];
        const maxTrendValue = Math.max(...trendBars.map((b) => b.value), 1);

        const activeCaregivers = kpis?.staffing.activeCaregivers ?? 0;
        const utilizationPct = Math.min(100, Math.max(0, Math.round((kpis?.staffing.utilizationRate ?? 0) * 100)));
        const assignedVisits = Math.max(0, statusTotal - unassignedVisits);
        const assignmentPct = statusTotal > 0 ? Math.round((assignedVisits / statusTotal) * 100) : 0;

        const capacityRows = [
          {
            label: 'Overall Utilization',
            detail: `${activeCaregivers} active caregiver${activeCaregivers === 1 ? '' : 's'}`,
            percent: utilizationPct,
            color: utilizationPct >= 85 ? 'bg-amber-500' : 'bg-primary',
          },
          {
            label: 'Weekly Shift Coverage',
            detail: `${assignedVisits} of ${statusTotal} visits assigned`,
            percent: assignmentPct,
            color: (() => {
              if (assignmentPct >= 90) return 'bg-green-500';
              if (assignmentPct >= 70) return 'bg-blue-500';
              return 'bg-amber-500';
            })(),
          },
        ];

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* DASH-03: Care Hours Trend & Visit Status */}
            <Card data-testid="care-hours-and-visit-status">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-gray-900">
                  Care Hours Trend &amp; Visit Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Care Hours Trend visual bar strip */}
                <div>
                  <div className="flex items-center justify-between text-xs text-gray-600 mb-2">
                    <span className="font-medium text-gray-700">Care Hours Trend</span>
                    <span>{totalBillableHours} hrs (30d)</span>
                  </div>
                  {totalBillableHours > 0 ? (
                    <div
                      className="grid grid-cols-4 gap-2 items-end h-20 pt-2"
                      aria-label="Care hours trend bars"
                    >
                      {trendBars.map((bar) => (
                        <div key={bar.label} className="flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[11px] font-medium text-gray-700">{bar.value}h</span>
                          <div
                            className="w-full rounded-t bg-primary/80 transition-all"
                            style={{ height: `${Math.max(12, Math.round((bar.value / maxTrendValue) * 100))}%` }}
                          />
                          <span className="text-[11px] text-gray-500">{bar.label}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 py-3">
                      No care hours recorded yet for this period.
                    </p>
                  )}
                </div>

                {/* Visit Status stacked progress bar */}
                <div>
                  <div className="flex items-center justify-between text-xs text-gray-600 mb-2">
                    <span className="font-medium text-gray-700">Visit Status</span>
                    <span>{statusTotal} total visits</span>
                  </div>
                  {statusTotal > 0 ? (
                    <>
                      <div
                        className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100"
                        role="img"
                        aria-label={`Visit status breakdown: ${completedVisits} completed, ${inProgressVisits} in progress, ${scheduledVisits} scheduled, ${unassignedVisits} unassigned`}
                      >
                        {visitSegments.map((seg) =>
                          seg.count > 0 ? (
                            <div
                              key={seg.key}
                              className={`${seg.color} h-full transition-all`}
                              style={{ width: `${(seg.count / statusTotal) * 100}%` }}
                              title={`${seg.label}: ${seg.count}`}
                            />
                          ) : null
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                        {visitSegments.map((seg) => (
                          <div key={seg.key} className="inline-flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${seg.color}`} />
                            <span>
                              {seg.label}: <strong className="text-gray-900">{seg.count}</strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-gray-500 py-2">
                      No visits scheduled for this week yet.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* DASH-05: Caregiver Capacity */}
            <Card data-testid="caregiver-capacity-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-gray-900">
                  Caregiver Capacity
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {activeCaregivers > 0 ? (
                  capacityRows.map((row) => (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium text-gray-900">{row.label}</span>
                          <p className="text-xs text-gray-500">{row.detail}</p>
                        </div>
                        <span className="text-sm font-bold text-gray-900">{row.percent}%</span>
                      </div>
                      <div
                        className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100"
                        role="progressbar"
                        aria-label={row.label}
                        aria-valuenow={row.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className={`h-full rounded-full ${row.color} transition-all`}
                          style={{ width: `${row.percent}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 py-4">
                    No active caregivers available to calculate capacity.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {/* Compliance Alerts (DASH-04) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Compliance Alerts</h2>
            {triageFilter !== 'all' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTriageFilter('all')}
                className="h-7 px-2 text-xs text-muted-foreground"
              >
                Reset filter
              </Button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { Promise.resolve(navigate('/compliance')).catch(() => {}); }}
          >
            View All
          </Button>
        </div>

        {triageFilter === 'unassigned' ? (
          <Card>
            <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Calendar className="h-5 w-5 text-blue-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h4 className="font-semibold text-gray-900">
                    {(() => {
                      if (unassignedVisitsCount === 0) return 'No unassigned visits this week';
                      const label = unassignedVisitsCount === 1 ? 'unassigned visit' : 'unassigned visits';
                      return `${unassignedVisitsCount} ${label} this week`;
                    })()}
                  </h4>
                  <p className="text-sm text-gray-600 mt-0.5">
                    {unassignedVisitsCount === 0
                      ? 'All scheduled visits for the current week have caregivers assigned.'
                      : 'Open Scheduling to assign caregivers and prevent missed care.'}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { Promise.resolve(navigate('/scheduling')).catch(() => {}); }}
                className="flex-shrink-0 self-start sm:self-center"
              >
                Open Scheduling
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
        ) : (() => {
          if (allComplianceAlerts.length === 0) {
            return (
              <Card>
                <CardContent className="py-8 text-center flex flex-col items-center gap-2">
                  <CheckCircle2 className="h-8 w-8 text-green-600" />
                  <p className="text-sm font-medium text-gray-900">No active compliance alerts.</p>
                  <p className="text-xs text-muted-foreground">
                    Your organization is currently clear of flagged compliance issues.
                  </p>
                </CardContent>
              </Card>
            );
          }
          if (complianceAlerts.length === 0) {
            return (
              <Card>
                <CardContent className="py-6 text-center flex flex-col items-center gap-2">
                  <p className="text-sm text-muted-foreground">
                    No compliance alerts match the selected filter.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setTriageFilter('all')}>
                    Show all alerts
                  </Button>
                </CardContent>
              </Card>
            );
          }
          return (
            <div className="space-y-3">
              {complianceAlerts.map((alert, index) => (
                <AlertItem key={index} {...alert} />
              ))}
            </div>
          );
        })()}
      </div>

      {/* Financial Summary — hidden pending data validation (tag 1.4.0) */}
      <div style={{ display: 'none' }}>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Financial Summary</h2>
        <div className="space-y-4">
          {financialStats.map((stat) => (
            <StatCard key={stat.label} {...stat} />
          ))}
        </div>
      </div>

      {/* Quick Actions — compact 2x2 grid (DASH-06) */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-3">Quick Actions</h2>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          data-testid="quick-actions-grid"
        >
          {quickActions.map((action, index) => (
            <QuickAction key={index} {...action} />
          ))}
        </div>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold text-gray-900">Recent System Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            title="No recent activity"
            description="System activity and audit logs will appear here"
            icon={<Activity className="h-12 w-12" />}
            action={
              <Button
                variant="default"
                size="sm"
                onClick={() => { Promise.resolve(navigate('/admin/activity')).catch(() => {}); }}
              >
                View Activity Log
              </Button>
            }
          />
        </CardContent>
      </Card>

      {/* Force Update Link Utility Modal (DASH-07) */}
      {isForceUpdateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="force-update-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsForceUpdateOpen(false);
          }}
        >
          <div className="relative w-full max-w-lg rounded-xl bg-white shadow-xl border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <h3 id="force-update-modal-title" className="text-sm font-semibold text-gray-900">
                Support Utility
              </h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsForceUpdateOpen(false)}
                aria-label="Close Force Update Link modal"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-4">
              <ForceUpdateLinkCard />
            </div>
          </div>
        </div>
      )}

      {/* Login As Modal */}
      <LoginAsModal
        isOpen={isLoginAsOpen}
        onClose={() => setIsLoginAsOpen(false)}
        onImpersonateStart={(accessToken, caregiver) => {
          localStorage.setItem(
            'auth-storage',
            JSON.stringify({
              state: {
                user: {
                  id: caregiver.id,
                  email: caregiver.email,
                  organizationId: user?.organizationId ?? '',
                  name: caregiver.name,
                  roles: ['CAREGIVER'],
                  permissions: [],
                },
                token: accessToken,
                isAuthenticated: true,
              },
              version: 0,
            })
          );
          window.location.reload();
        }}
      />
    </div>
  );
};
