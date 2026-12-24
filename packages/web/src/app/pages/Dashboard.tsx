import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useDemoData, useOrganizationStats } from '@/core/hooks';
import { isCarePlansSuperAdmin } from '@/core/utils';
import { EmptyState, LoadDemoDataCard } from '@/core/components';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Users, Calendar, ClipboardList, AlertCircle, Activity, CalendarPlus } from 'lucide-react';

export const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { 
    isLoading: isDemoDataLoading, 
    isOrganizationEmpty, 
    stats: demoStats,
    seedDemoData, 
    isSeeding 
  } = useDemoData();
  const {
    activeClients,
    todayVisits,
    pendingTasks,
    alerts,
    isLoading: isStatsLoading,
  } = useOrganizationStats();

  const handleLoadDemo = () => {
    void seedDemoData();
  };

  const handleSkipDemo = () => {
    Promise.resolve(navigate('/clients/intake')).catch(() => {});
  };

  // Show loading state while checking demo data status
  if (isDemoDataLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600" />
      </div>
    );
  }

  // Show empty state strictly when organization has no data
  const showOnboarding =
    demoStats !== null && demoStats !== undefined
      ? demoStats.clients === 0 &&
        demoStats.caregivers === 0 &&
        demoStats.visits === 0
      : isOrganizationEmpty;

  if (showOnboarding) {
    return (
      <div id="dashboard" className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome to MHC Portal, {user?.name.split(' ')[0]}!
          </h1>
          <p className="mt-1 text-gray-600">
            Let&apos;s get started with your home healthcare management.
          </p>
        </div>

        <div className="py-8">
          <LoadDemoDataCard
            onLoadDemo={handleLoadDemo}
            onSkip={handleSkipDemo}
            isLoading={isSeeding}
          />
        </div>
      </div>
    );
  }

  const stats = [
    {
      label: 'Active Clients',
      value: isStatsLoading ? '...' : String(activeClients),
      icon: <Users className="h-6 w-6 text-primary-600" />,
      change: 'Real-time',
      onClick: () => { Promise.resolve(navigate('/clients')).catch(() => {}); },
    },
    {
      label: "Today's Visits",
      value: isStatsLoading ? '...' : String(todayVisits),
      icon: <Calendar className="h-6 w-6 text-green-600" />,
      change: 'Today',
      onClick: () => { Promise.resolve(navigate('/scheduling')).catch(() => {}); },
    },
    {
      label: 'Pending Tasks',
      value: isStatsLoading ? '...' : String(pendingTasks),
      icon: <ClipboardList className="h-6 w-6 text-yellow-600" />,
      change: 'Needs review',
      onClick: () => { Promise.resolve(navigate('/tasks')).catch(() => {}); },
    },
    {
      label: 'Alerts',
      value: isStatsLoading ? '...' : String(alerts),
      icon: <AlertCircle className="h-6 w-6 text-red-600" />,
      change: 'Active',
      onClick: () => { Promise.resolve(navigate('/incidents')).catch(() => {}); },
    },
  ];

  return (
    <div id="dashboard" className="space-y-6">
      <div id="family-dashboard">
        <h1 className="text-2xl font-bold text-gray-900">
          Welcome back, {user?.name.split(' ')[0]}
        </h1>
        <p className="mt-1 text-gray-600">
          Here&apos;s what&apos;s happening with your care operations today.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat) => (
          <Card
            key={stat.label}
            className="p-6 cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-1 active:scale-95"
            onClick={stat.onClick}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">{stat.label}</p>
                <p className="mt-2 text-3xl font-bold text-gray-900">{stat.value}</p>
                <p className="mt-1 text-sm text-gray-600">{stat.change} from last week</p>
              </div>
              <div className="flex-shrink-0">{stat.icon}</div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900">Recent Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <div id="visit-timeline">
              <EmptyState
                title="No recent activity"
                description="Activity will appear here when visits are completed, care plans are updated, or new clients are added to the system."
                icon={<Activity className="h-12 w-12" />}
                action={
                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => { Promise.resolve(navigate('/clients')).catch(() => {}); }}
                    >
                      View Clients
                    </Button>
                    {isCarePlansSuperAdmin(user) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => { Promise.resolve(navigate('/care-plans')).catch(() => {}); }}
                      >
                        View Care Plans
                      </Button>
                    )}
                  </div>
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900">Upcoming Visits</CardTitle>
          </CardHeader>
          <CardContent>
            <div id="today-visits">
              <EmptyState
                title="No upcoming visits"
                description="Schedule visits for your clients to see them appear here. You can assign caregivers and manage visit details."
                icon={<CalendarPlus className="h-12 w-12" />}
                action={
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => { Promise.resolve(navigate('/scheduling')).catch(() => {}); }}
                    >
                      Schedule New Visit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => { Promise.resolve(navigate('/clients')).catch(() => {}); }}
                    >
                      View Clients
                    </Button>
                  </div>
                }
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
