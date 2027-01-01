/**
 * Family Settings Page
 *
 * Comprehensive settings page for family members to manage their portal
 * preferences, notification settings, and profile information.
 */

import React, { useState } from 'react';
import { toast } from 'sonner';
import { useFamilyMemberProfile } from '../hooks';
import { useAuth } from '@/core/hooks';
import { NotificationSettings } from '../components/NotificationSettings';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { Label } from '@/components/ui/label.js';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.js';
import type { FamilyMember } from '@folkcare/family-engagement';
import type { UUID } from '@folkcare/core/browser';

export const FamilySettings: React.FC = () => {
  const { user } = useAuth();
  const familyMemberId = (user?.familyMemberIds?.[0] ?? user?.id ?? null) as UUID | null;
  const { data: familyMember, isLoading, error } = useFamilyMemberProfile(familyMemberId);
  const [activeTab, setActiveTab] = useState<'profile' | 'notifications' | 'data'>('profile');

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-12rem)]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-sm text-gray-600">Loading settings...</p>
        </div>
      </div>
    );
  }

  if (error || !familyMember) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-12rem)]">
        <div className="text-center space-y-4">
          <h2 className="text-xl font-semibold text-gray-900">Unable to load settings</h2>
          <p className="text-sm text-gray-600">
            {error instanceof Error ? error.message : 'Please try again later'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
        <p className="mt-2 text-sm text-gray-600">
          Manage your profile, notification preferences, and data export options
        </p>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'profile' | 'notifications' | 'data')}
      >
        <div className="border-b border-gray-200 mb-6">
          <TabsList variant="line" className="-mb-px space-x-8 justify-start" aria-label="Settings">
            <TabsTrigger
              value="profile"
              className="rounded-none border-b-2 border-transparent py-4 px-1 text-sm font-medium transition-colors h-auto bg-transparent text-muted-foreground hover:border-border hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              Profile Information
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="rounded-none border-b-2 border-transparent py-4 px-1 text-sm font-medium transition-colors h-auto bg-transparent text-muted-foreground hover:border-border hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              Notifications
            </TabsTrigger>
            <TabsTrigger
              value="data"
              className="rounded-none border-b-2 border-transparent py-4 px-1 text-sm font-medium transition-colors h-auto bg-transparent text-muted-foreground hover:border-border hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              Data & Privacy
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab Content */}
        <TabsContent value="profile" className="mt-6">
          <ProfileTab familyMember={familyMember} />
        </TabsContent>
        <TabsContent value="notifications" className="mt-6">
          <NotificationSettings
            familyMemberId={familyMember.id}
            currentPreferences={familyMember.notificationPreferences}
          />
        </TabsContent>
        <TabsContent value="data" className="mt-6">
          <DataTab familyMember={familyMember} />
        </TabsContent>
      </Tabs>
    </div>
  );
};

/**
 * Profile Information Tab
 */
const ProfileTab: React.FC<{ familyMember: FamilyMember }> = ({ familyMember }) => {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-6">
        <CardTitle className="text-lg font-semibold text-gray-900">Personal Information</CardTitle>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Editing coming soon</span>
          <Button
            variant="ghost"
            size="sm"
            disabled
            aria-label="Edit profile (not yet available)"
            title="Profile editing is not yet available"
            className="text-sm font-medium text-primary"
          >
            Edit
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 pt-0">
        {/* Name */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="block text-sm font-medium text-gray-700 mb-1">First Name</Label>
            <p className="text-sm text-gray-900">{familyMember.firstName}</p>
          </div>
          <div>
            <Label className="block text-sm font-medium text-gray-700 mb-1">Last Name</Label>
            <p className="text-sm text-gray-900">{familyMember.lastName}</p>
          </div>
        </div>

        {/* Contact Information */}
        <div>
          <Label className="block text-sm font-medium text-gray-700 mb-1">Email</Label>
          <p className="text-sm text-gray-900">{familyMember.email}</p>
        </div>

        <div>
          <Label className="block text-sm font-medium text-gray-700 mb-1">Phone Number</Label>
          <p className="text-sm text-gray-900">{familyMember.phoneNumber}</p>
        </div>

        {/* Preferred Contact Method */}
        <div>
          <Label className="block text-sm font-medium mb-1">
            Preferred Contact Method
          </Label>
          <p className="text-sm text-gray-900 capitalize">
            {familyMember.preferredContactMethod.replace('_', ' ').toLowerCase()}
          </p>
        </div>

        {/* Relationship */}
        <div>
          <Label className="block text-sm font-medium mb-1">
            Relationship to Care Recipient
          </Label>
          <p className="text-sm text-gray-900 capitalize">
            {familyMember.relationship.replace(/_/g, ' ').toLowerCase()}
          </p>
        </div>

        {/* Relationship Note */}
        {familyMember.relationshipNote && (
          <div>
            <Label className="block text-sm font-medium text-gray-700 mb-1">
              Relationship Details (Optional)
            </Label>
            <p className="text-sm text-gray-700">{familyMember.relationshipNote}</p>
          </div>
        )}

        {/* Access Level (read-only) */}
        <div>
          <Label className="block text-sm font-medium text-gray-700 mb-1">Portal Access Level</Label>
          <p className="text-sm text-gray-900 capitalize">
            {familyMember.portalAccessLevel.replace(/_/g, ' ').toLowerCase()}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Contact your care coordinator to change your access level
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * Data & Privacy Tab
 */
const DataTab: React.FC<{ familyMember: FamilyMember }> = ({ familyMember }) => {
  const handleExportData = () => {
    toast.info('Data export is not yet available. Please contact your care team to request a copy of your data.');
  };

  return (
    <div className="space-y-6">
      {/* Data Export */}
      <Card>
        <CardHeader className="p-6 pb-2">
          <CardTitle className="text-lg font-semibold text-gray-900">Export Your Data</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <p className="text-sm text-gray-600 mb-4">
            Download all your portal data, including notification history, messages, and activity logs.
            Data will be provided in JSON format.
          </p>
          <Button
            onClick={handleExportData}
          >
            Export My Data
          </Button>
        </CardContent>
      </Card>

      {/* Privacy Information */}
      <Card>
        <CardHeader className="p-6 pb-2">
          <CardTitle className="text-lg font-semibold text-gray-900">Privacy & Security</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="font-medium text-gray-900 mb-1">Last Login</h3>
              <p className="text-gray-600">
                {familyMember.lastLoginAt
                  ? new Date(familyMember.lastLoginAt).toLocaleString()
                  : 'Never logged in'}
              </p>
            </div>

            <div>
              <h3 className="font-medium text-gray-900 mb-1">Portal Status</h3>
              <p className="text-gray-600 capitalize">{familyMember.status.toLowerCase()}</p>
            </div>

            <div>
              <h3 className="font-medium text-gray-900 mb-1">Access Granted</h3>
              <p className="text-gray-600">
                {new Date(familyMember.accessGrantedAt).toLocaleDateString()}
              </p>
            </div>

            {familyMember.accessExpiresAt && (
              <div>
                <h3 className="font-medium text-gray-900 mb-1">Access Expires</h3>
                <p className="text-gray-600">
                  {new Date(familyMember.accessExpiresAt).toLocaleDateString()}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Account Actions */}
      <Card className="border-destructive/30 bg-destructive/5">
        <CardHeader className="p-6 pb-2">
          <CardTitle className="text-lg font-semibold text-destructive">Deactivate Portal Access</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <p className="text-sm text-destructive/80 mb-4">
            If you no longer need portal access, you can request deactivation. This action requires
            confirmation from your care coordinator.
          </p>
          <Button
            variant="outline"
            onClick={() =>
              toast.info('Portal deactivation requires coordinator approval. Please contact your care team.')
            }
            className="border-destructive/30 text-destructive hover:bg-destructive/10"
          >
            Request Deactivation
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};
