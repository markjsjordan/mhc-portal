/**
 * Family Care Plan Page
 *
 * Shows the care plan and daily activities with detailed progress
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { useFamilyDashboard } from '../hooks';
import { useAuth } from '@/core/hooks';
import { CareTeam } from '../components';
import { ClipboardList, Users, AlertCircle } from 'lucide-react';
import type { UUID } from '@folkcare/core/browser';

export const CarePlanPage: React.FC = () => {
  const { user } = useAuth();
  const familyMemberId = (user?.familyMemberIds?.[0] ?? user?.id ?? null) as UUID | null;
  const { data: dashboardData, isLoading, error, refetch } = useFamilyDashboard(familyMemberId);

  const clientName = dashboardData?.client?.name || 'your loved one';
  const activeCarePlan = dashboardData?.activeCarePlan;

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
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Care Plan</h1>
          <p className="text-gray-600 mt-1">
            View care goals and progress for {clientName}
          </p>
        </div>
        <Card role="alert">
          <CardContent className="text-center py-12">
            <AlertCircle className="h-12 w-12 mx-auto mb-3 text-red-500" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              Unable to Load Care Plan
            </h3>
            <p className="text-gray-600 mb-4">
              Something went wrong while loading the care plan. Please try again.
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
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Care Plan</h1>
        <p className="text-gray-600 mt-1">
          View care goals and progress for {clientName}
        </p>
      </div>

      {/* Care Plan Summary */}
      {activeCarePlan ? (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <ClipboardList className="h-6 w-6 text-primary-600" />
            <h2 className="text-2xl font-semibold text-gray-900">Progress Report</h2>
          </div>
          <Card>
            <CardContent className="text-center py-12">
              <ClipboardList className="h-16 w-16 mx-auto mb-4 text-gray-300" />
              <h3 className="text-xl font-semibold text-gray-900 mb-2">
                Detailed Progress Reports Coming Soon
              </h3>
              <p className="text-gray-600">
                {activeCarePlan.goalsAchieved} of {activeCarePlan.goalsTotal} care plan goals achieved.
                Detailed goal-by-goal progress reports are not yet available in the family portal.
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="text-center py-12">
            <ClipboardList className="h-16 w-16 mx-auto mb-4 text-gray-300" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              No Active Care Plan
            </h3>
            <p className="text-gray-600">
              A care plan will be created by the care coordinator and will appear here.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Care Team */}
      <div className="mt-12">
        <div className="flex items-center gap-2 mb-4">
          <Users className="h-6 w-6 text-primary-600" />
          <h2 className="text-2xl font-semibold text-gray-900">Care Team</h2>
        </div>
        <CareTeam members={[]} loading={false} />
      </div>
    </div>
  );
};
