/**
 * Notifications Page
 *
 * All notifications with settings
 */

import React, { useState } from 'react';
import { useNotificationHistory, useFamilyMemberProfile } from '../hooks';
import { useAuth } from '@/core/hooks';
import { NotificationList, NotificationSettings } from '../components';
import { Button } from '@/components/ui/button.js';
import { Card, CardContent } from '@/components/ui/card.js';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.js';
import { AlertCircle } from 'lucide-react';
import type { UUID } from '@folkcare/core/browser';
import type { NotificationHistoryFilter } from '../services/family-portal-api';

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const familyMemberId = (user?.familyMemberIds?.[0] ?? user?.id ?? null) as UUID | null;
  const [showSettings, setShowSettings] = useState(false);
  const [activeTab, setActiveTab] = useState<NotificationHistoryFilter>('unread');

  const {
    data: history,
    isLoading,
    error: notificationsError,
    refetch: refetchNotifications,
  } = useNotificationHistory(familyMemberId, {
    filter: activeTab,
    page: 1,
    limit: 20,
  });
  const { data: profile } = useFamilyMemberProfile(familyMemberId);

  const items = history?.items ?? [];
  const unreadCount = history?.unreadCount ?? 0;
  const actionRequiredCount = history?.actionRequiredCount ?? 0;
  const allCount = history?.total;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="mt-1 text-gray-600">
            Stay updated on important care events and activities
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => setShowSettings(!showSettings)}
        >
          {showSettings ? 'Hide Settings' : 'Settings'}
        </Button>
      </div>

      {/* Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Notifications List */}
        <div className="lg:col-span-2">
          {notificationsError ? (
            <Card role="alert">
              <CardContent className="text-center py-12">
                <AlertCircle className="h-12 w-12 mx-auto mb-3 text-red-500" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  Unable to Load Notifications
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  Something went wrong while loading your notifications. Please try again.
                </p>
                <Button variant="outline" onClick={() => refetchNotifications()}>
                  Try Again
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as NotificationHistoryFilter)}
              className="w-full"
            >
              <TabsList className="mb-4">
                <TabsTrigger value="action_required">
                  Needs Response ({actionRequiredCount})
                </TabsTrigger>
                <TabsTrigger value="unread">
                  Unread ({unreadCount})
                </TabsTrigger>
                <TabsTrigger value="all">
                  {allCount !== undefined ? `All (${allCount})` : 'All'}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="action_required">
                <NotificationList notifications={items} loading={isLoading} />
              </TabsContent>

              <TabsContent value="unread">
                <NotificationList notifications={items} loading={isLoading} />
              </TabsContent>

              <TabsContent value="all">
                <NotificationList notifications={items} loading={isLoading} />
              </TabsContent>
            </Tabs>
          )}
        </div>

        {/* Settings Sidebar */}
        {showSettings && profile && (
          <div className="lg:col-span-1">
            <NotificationSettings
              familyMemberId={familyMemberId!}
              currentPreferences={profile.notificationPreferences}
            />
          </div>
        )}
      </div>

      {/* Info Banner */}
      {!showSettings && (
        <Card className="bg-blue-50/50 border-blue-200">
          <CardContent className="p-4">
            <p className="text-sm text-blue-900">
              <strong>💡 Tip:</strong> Click the Settings button above to customize which
              notifications you receive and how often.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
