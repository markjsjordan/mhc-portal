import React, { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card } from '@folkcare/shared-components';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import { NativeSelect } from '@/components/ui/select.js';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.js';
import { FormField } from '@/components/forms/FormField';
import { useApiClient, useAuth } from '@/core/hooks';
import { ADMIN_ROLES } from '@/core/types/auth';
import { SectionAccessEditor } from './settings/SectionAccessEditor';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { User, Lock, Bell, Users, UserPlus, Mail, Clock, CheckCircle, XCircle, Trash2, Copy, Pencil, Power } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

type SettingsTab = 'profile' | 'account' | 'preferences' | 'team';

interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  organizationId: string;
  roles: string[];
}

const profileSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().min(1, 'Email is required'),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').min(8, 'Password must be 8 or more characters'),
  newPassword: z.string().min(1, 'New password is required').min(8, 'Password must be 8 or more characters').regex(/[A-Z]/, 'Password must contain at least one uppercase letter').regex(/[a-z]/, 'Password must contain at least one lowercase letter').regex(/\d/, 'Password must contain at least one number'),
  confirmPassword: z.string().min(1, 'Please confirm your password'),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "New password and confirmation must match",
  path: ['confirmPassword'],
});

const preferencesSchema = z.object({
  emailNotifications: z.boolean(),
  pushNotifications: z.boolean(),
});

type ProfileFormData = z.infer<typeof profileSchema>;
type PasswordFormData = z.infer<typeof passwordSchema>;
type PreferencesFormData = z.infer<typeof preferencesSchema>;

export interface SettingsProps {
  initialTab?: SettingsTab;
}

export function Settings({ initialTab }: SettingsProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const apiClient = useApiClient();

  // Fetch current user profile
  const { data: userProfile, isLoading: isLoadingProfile } = useQuery({
    queryKey: ['userProfile'],
    queryFn: async () => {
      const res = await apiClient.get<UserProfile | { data?: UserProfile }>('/api/users/profile');
      return 'id' in res ? res : (res.data ?? ({} as UserProfile));
    },
  });

  const effectiveRoles = userProfile?.roles ?? authUser?.roles ?? [];
  const isAdmin = effectiveRoles.some((r) => (ADMIN_ROLES as readonly string[]).includes(r));

  const [selectedTab, setActiveTab] = useState<SettingsTab>(() =>
    (initialTab === 'team' || location.pathname.endsWith('/team')) && isAdmin ? 'team' : 'profile'
  );
  const activeTab: SettingsTab = !isAdmin && selectedTab === 'team' ? 'profile' : selectedTab;

  useEffect(() => {
    if (!isAdmin && location.pathname.endsWith('/team')) {
      Promise.resolve(navigate('/settings', { replace: true })).catch(() => {});
    }
  }, [location.pathname, isAdmin, navigate]);

  const tabs = [
    { id: 'profile' as const, label: 'Profile', icon: User },
    { id: 'account' as const, label: 'Account', icon: Lock },
    { id: 'preferences' as const, label: 'Preferences', icon: Bell },
    ...(isAdmin ? [{ id: 'team' as const, label: 'Team', icon: Users }] : []),
  ];

  const showMessage = (type: 'success' | 'error', message: string) => {
    if (type === 'success') {
      setSuccessMessage(message);
      setErrorMessage(null);
    } else {
      setErrorMessage(message);
      setSuccessMessage(null);
    }
    setTimeout(() => {
      setSuccessMessage(null);
      setErrorMessage(null);
    }, 5000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage your account settings and preferences
        </p>
      </div>

      {/* Messages */}
      {successMessage && (
        <div className="rounded-md bg-green-50 p-4">
          <p className="text-sm font-medium text-green-800">{successMessage}</p>
        </div>
      )}
      {errorMessage && (
        <div className="rounded-md bg-red-50 p-4">
          <p className="text-sm font-medium text-red-800">{errorMessage}</p>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as SettingsTab)}
        className="space-y-6"
      >
        {/* Tab Navigation */}
        <div className="border-b border-gray-200 overflow-x-auto overflow-y-hidden">
          <TabsList variant="line" className="-mb-px flex space-x-8 min-w-max justify-start">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  className="flex items-center gap-2 py-4 px-1 rounded-none border-b-2 border-transparent font-medium text-sm h-auto bg-transparent text-muted-foreground hover:text-foreground hover:border-border data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                >
                  <Icon className="w-5 h-5" />
                  {tab.label}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>

        {/* Tab Content */}
        <TabsContent value="profile" className="mt-6">
          <ProfileSettings
            userProfile={userProfile}
            isLoading={isLoadingProfile}
            onSuccess={(message) => showMessage('success', message)}
            onError={(message) => showMessage('error', message)}
          />
        </TabsContent>
        <TabsContent value="account" className="mt-6">
          <AccountSettings
            onSuccess={(message) => showMessage('success', message)}
            onError={(message) => showMessage('error', message)}
          />
        </TabsContent>
        <TabsContent value="preferences" className="mt-6">
          <PreferencesSettings
            onSuccess={(message) => showMessage('success', message)}
            onError={(message) => showMessage('error', message)}
          />
        </TabsContent>
        {isAdmin && userProfile && (
          <TabsContent value="team" className="mt-6">
            <TeamSettings
              organizationId={userProfile.organizationId}
              onSuccess={(message) => showMessage('success', message)}
              onError={(message) => showMessage('error', message)}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

interface SettingsSectionProps {
  readonly userProfile?: UserProfile;
  readonly isLoading?: boolean;
  readonly onSuccess: (message: string) => void;
  readonly onError: (message: string) => void;
}

function ProfileSettings({ userProfile, isLoading, onSuccess, onError }: SettingsSectionProps) {
  const apiClient = useApiClient();

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: userProfile?.firstName ?? '',
      lastName: userProfile?.lastName ?? '',
      email: userProfile?.email ?? '',
    },
  });

  React.useEffect(() => {
    if (userProfile) {
      reset({
        firstName: userProfile.firstName,
        lastName: userProfile.lastName,
        email: userProfile.email,
      });
    }
  }, [userProfile, reset]);

  const updateProfileMutation = useMutation({
    mutationFn: async (data: ProfileFormData) => {
      return await apiClient.put('/api/users/profile', data);
    },
    onSuccess: () => {
      onSuccess('Profile updated successfully');
    },
    onError: (error: Error) => {
      onError(error.message);
    },
  });

  const onSubmit = (data: ProfileFormData) => {
    updateProfileMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <Card>
        <Card.Content>
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        </Card.Content>
      </Card>
    );
  }

  return (
    <Card>
      <Card.Header
        title="Profile Information"
        subtitle="Update your personal information"
      />
      <Card.Content>
        <form onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <FormField
              name="firstName"
              label="First Name"
              type="text"
              register={register}
              errors={errors}
              required
            />
            <FormField
              name="lastName"
              label="Last Name"
              type="text"
              register={register}
              errors={errors}
              required
            />
          </div>

          <FormField
            name="email"
            label="Email Address"
            type="email"
            register={register}
            errors={errors}
            helperText="Your email address is used for login and notifications"
            required
          />

          <div className="flex items-center gap-4 pt-4">
            <Button
              type="submit"
              disabled={updateProfileMutation.isPending}
            >
              {updateProfileMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => reset()}
              disabled={updateProfileMutation.isPending}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card.Content>
    </Card>
  );
}

function AccountSettings({ onSuccess, onError }: Readonly<Omit<SettingsSectionProps, 'userProfile' | 'isLoading'>>) {
  const apiClient = useApiClient();

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<PasswordFormData>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (data: PasswordFormData) => {
      return await apiClient.put('/api/users/password', {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
    },
    onSuccess: () => {
      onSuccess('Password changed successfully');
      reset();
    },
    onError: (error: Error) => {
      onError(error.message);
    },
  });

  const onSubmit = (data: PasswordFormData) => {
    changePasswordMutation.mutate(data);
  };

  return (
    <Card>
      <Card.Header
        title="Change Password"
        subtitle="Update your password to keep your account secure"
      />
      <Card.Content>
        <form onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} className="space-y-6">
          <FormField
            name="currentPassword"
            label="Current Password"
            type="password"
            register={register}
            errors={errors}
            required
          />

          <FormField
            name="newPassword"
            label="New Password"
            type="password"
            register={register}
            errors={errors}
            helperText="At least 8 characters with uppercase, lowercase, and numbers"
            required
          />

          <FormField
            name="confirmPassword"
            label="Confirm New Password"
            type="password"
            register={register}
            errors={errors}
            required
          />

          <div className="flex items-center gap-4 pt-4">
            <Button
              type="submit"
              disabled={changePasswordMutation.isPending}
            >
              {changePasswordMutation.isPending ? 'Changing...' : 'Change Password'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => reset()}
              disabled={changePasswordMutation.isPending}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card.Content>
    </Card>
  );
}

function PreferencesSettings({ onSuccess, onError }: Readonly<Omit<SettingsSectionProps, 'userProfile' | 'isLoading'>>) {
  const apiClient = useApiClient();

  // Fetch user preferences
  const { data: preferences, isLoading: isLoadingPreferences } = useQuery({
    queryKey: ['userPreferences'],
    queryFn: async () => {
      return await apiClient.get<Omit<PreferencesFormData, 'theme'>>('/api/users/preferences');
    },
  });

  const {
    handleSubmit,
    reset,
    control,
    setValue,
  } = useForm<PreferencesFormData>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: {
      emailNotifications: true,
      pushNotifications: false,
    },
  });

  const emailNotifications = useWatch({ control, name: 'emailNotifications' });
  const pushNotifications = useWatch({ control, name: 'pushNotifications' });

  React.useEffect(() => {
    if (preferences) {
      reset({
        emailNotifications: preferences.emailNotifications,
        pushNotifications: preferences.pushNotifications,
      });
    }
  }, [preferences, reset]);

  const updatePreferencesMutation = useMutation({
    mutationFn: async (data: PreferencesFormData) => {
      return await apiClient.put('/api/users/preferences', data);
    },
    onSuccess: () => {
      onSuccess('Preferences updated successfully');
    },
    onError: (error: Error) => {
      onError(error.message);
    },
  });

  const onSubmit = (data: PreferencesFormData) => {
    updatePreferencesMutation.mutate(data);
  };

  if (isLoadingPreferences) {
    return (
      <Card>
        <Card.Content>
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        </Card.Content>
      </Card>
    );
  }

  return (
    <Card>
      <Card.Header
        title="Preferences"
        subtitle="Customize your experience"
      />
      <Card.Content>
        <form onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} className="space-y-6">
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-gray-900">Notifications</h3>

            <div className="flex items-center gap-3">
              <Checkbox
                id="emailNotifications"
                checked={emailNotifications}
                onCheckedChange={(checked) =>
                  setValue('emailNotifications', Boolean(checked), { shouldDirty: true })
                }
              />
              <Label htmlFor="emailNotifications" className="text-sm font-normal cursor-pointer">
                Email notifications
              </Label>
            </div>

            <div className="flex items-center gap-3">
              <Checkbox
                id="pushNotifications"
                checked={pushNotifications}
                onCheckedChange={(checked) =>
                  setValue('pushNotifications', Boolean(checked), { shouldDirty: true })
                }
              />
              <Label htmlFor="pushNotifications" className="text-sm font-normal cursor-pointer">
                Push notifications
              </Label>
            </div>
          </div>

          <div className="flex items-center gap-4 pt-4">
            <Button
              type="submit"
              disabled={updatePreferencesMutation.isPending}
            >
              {updatePreferencesMutation.isPending ? 'Saving...' : 'Save Preferences'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => reset()}
              disabled={updatePreferencesMutation.isPending}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card.Content>
    </Card>
  );
}

// =============================================================================
// Team Settings Component
// =============================================================================

interface TeamMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: string[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  linkedCaregiverId?: string | null;
  linkedFamilyClientCount?: number;
}

interface Invitation {
  id: string;
  email: string;
  roles: string[];
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  createdAt: string;
  token?: string;
  invitationToken?: string;
}

interface TeamSettingsProps {
  readonly organizationId: string;
  readonly onSuccess: (message: string) => void;
  readonly onError: (message: string) => void;
}

const inviteSchema = z.object({
  email: z.email('Please enter a valid email address'),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  role: z.enum(['ORG_ADMIN', 'BRANCH_ADMIN', 'COORDINATOR', 'CAREGIVER', 'BILLING', 'SCHEDULER', 'NURSE_RN']),
});

type InviteFormData = z.infer<typeof inviteSchema>;

const VALID_EDIT_ROLES = ['ORG_ADMIN', 'BRANCH_ADMIN', 'COORDINATOR', 'CAREGIVER', 'BILLING', 'SCHEDULER', 'NURSE_RN'] as const;
type ValidEditRole = (typeof VALID_EDIT_ROLES)[number];

const editMemberSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.email('Please enter a valid email address'),
  role: z.string().pipe(
    z.enum(VALID_EDIT_ROLES, {
      message: 'Please select a role',
    })
  ),
});

type EditMemberFormInput = z.input<typeof editMemberSchema>;
type EditMemberFormData = z.output<typeof editMemberSchema>;

function resolveMemberRole(roles?: string[]): ValidEditRole | '' {
  for (const role of roles ?? []) {
    const matchedRole = VALID_EDIT_ROLES.find((validRole) => validRole === role);
    if (matchedRole) {
      return matchedRole;
    }
    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      return 'ORG_ADMIN';
    }
  }
  // FAMILY/CLIENT and unassigned users must explicitly choose an editable role
  return '';
}

const getRoleLabel = (role: string): string => {
  const roleLabels: Record<string, string> = {
    SUPER_ADMIN: 'Super Administrator',
    ORG_ADMIN: 'Organization Administrator',
    BRANCH_ADMIN: 'Branch Administrator',
    ADMIN: 'Administrator',
    COORDINATOR: 'Care Coordinator',
    CAREGIVER: 'Caregiver',
    BILLING: 'Billing Specialist',
    BILLING_SPECIALIST: 'Billing Specialist',
    SCHEDULER: 'Scheduler',
    NURSE_RN: 'Registered Nurse (RN)',
    NURSE_LPN: 'Licensed Practical Nurse (LPN)',
    NURSE: 'Nurse',
    CLINICAL: 'Clinical Staff',
    FAMILY: 'Family Member',
    CLIENT: 'Client',
    HR: 'Human Resources',
    AUDITOR: 'Auditor',
    READ_ONLY: 'Read-Only User',
  };
  return roleLabels[role] ?? role;
};

interface EditMemberModalProps {
  readonly member: TeamMember;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (id: string, data: EditMemberFormData) => Promise<void>;
  readonly isLoading: boolean;
  readonly error: string | null;
}

function EditMemberModal({
  member,
  isOpen,
  onClose,
  onSave,
  isLoading,
  error,
}: EditMemberModalProps) {
  const memberRoles = Array.isArray(member.roles)
    ? member.roles.filter((role) => Boolean(role))
    : [];
  const hasNoRole = memberRoles.length === 0;
  const resolvedRole = resolveMemberRole(memberRoles);

  let roleNotice: string | null = null;
  if (hasNoRole) {
    roleNotice = 'No role assigned. Please select a role before saving changes.';
  } else if (resolvedRole === '') {
    roleNotice = 'Current role cannot be assigned in Team Settings. Please select a role before saving changes.';
  }

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<EditMemberFormInput, unknown, EditMemberFormData>({
    resolver: zodResolver(editMemberSchema),
    defaultValues: {
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      role: resolvedRole,
    },
  });

  // Reset form when member changes (e.g., when opening modal for a different team member)
  React.useEffect(() => {
    reset({
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      role: resolvedRole,
    });
  }, [member.id, resolvedRole, member.firstName, member.lastName, member.email, reset]);

  if (!isOpen) return null;

  const onSubmit = async (data: EditMemberFormData) => {
    await onSave(member.id, data);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="edit-member-modal-title">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" onClick={onClose} />
        <div className="relative bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200">
            <h3 id="edit-member-modal-title" className="text-lg font-medium text-gray-900">
              Edit Team Member
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-foreground h-8 w-8"
              onClick={onClose}
              aria-label="Close modal"
            >
              <span className="sr-only">Close</span>
              &times;
            </Button>
          </div>

          <div className="mt-4 text-gray-900">
            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-600">
                {error}
              </div>
            )}

            {roleNotice && (
              <div
                role="status"
                className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded text-sm text-amber-800"
              >
                {roleNotice}
              </div>
            )}

            <form onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} className="space-y-4 text-gray-900">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  name="firstName"
                  label="First Name"
                  type="text"
                  register={register}
                  errors={errors}
                  required
                />
                <FormField
                  name="lastName"
                  label="Last Name"
                  type="text"
                  register={register}
                  errors={errors}
                  required
                />
              </div>
              <FormField
                name="email"
                label="Email Address"
                type="email"
                register={register}
                errors={errors}
                required
              />
              <FormField
                name="role"
                label="Role"
                type="select"
                register={register}
                errors={errors}
                placeholder="Select a role..."
                options={[
                  { value: 'NURSE_RN', label: 'Registered Nurse (RN)' },
                  { value: 'COORDINATOR', label: 'Care Coordinator' },
                  { value: 'CAREGIVER', label: 'Caregiver' },
                  { value: 'SCHEDULER', label: 'Scheduler' },
                  { value: 'BILLING', label: 'Billing Specialist' },
                  { value: 'BRANCH_ADMIN', label: 'Branch Administrator' },
                  { value: 'ORG_ADMIN', label: 'Organization Administrator' },
                ]}
                required
              />
              <div className="flex justify-end gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isLoading}
                >
                  {isLoading ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
            <SectionAccessEditor userId={member.id} />
          </div>
        </div>
      </div>
    </div>
  );
}

const TeamMemberList: React.FC<{
  isLoading: boolean;
  teamMembers?: TeamMember[];
  currentUserId?: string;
  canManageTeam: boolean;
  actorIsSuperAdmin: boolean;
  isTogglingStatus?: boolean;
  onEditMember: (member: TeamMember) => void;
  onToggleStatus: (member: TeamMember) => void;
  onDeleteMember: (member: TeamMember) => void;
  onInviteFirst: () => void;
}> = ({
  isLoading,
  teamMembers,
  currentUserId,
  canManageTeam,
  actorIsSuperAdmin,
  isTogglingStatus = false,
  onEditMember,
  onToggleStatus,
  onDeleteMember,
  onInviteFirst,
}) => {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (teamMembers && teamMembers.length > 0) {
    return (
      <div className="divide-y divide-gray-200">
        {teamMembers.map((member) => {
          const memberRoles = Array.isArray(member.roles)
            ? member.roles.filter((role) => Boolean(role))
            : [];
          let displayRoles: string[] = [];
          if (memberRoles.length > 0) {
            displayRoles = memberRoles;
          } else if (member.linkedCaregiverId) {
            displayRoles = ['CAREGIVER'];
          }
          const isSelf = Boolean(currentUserId && member.id === currentUserId);
          const targetIsSuperAdmin = memberRoles.some(
            (r) => r.trim().toUpperCase() === 'SUPER_ADMIN'
          );
          const canMutateMember =
            canManageTeam && !isSelf && (!targetIsSuperAdmin || actorIsSuperAdmin);

          return (
            <div
              key={member.id}
              className="py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 md:gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="h-10 w-10 shrink-0 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="text-primary-700 font-medium">
                    {member.firstName[0]}{member.lastName[0]}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">
                    {member.firstName} {member.lastName}
                  </p>
                  <p className="text-sm text-gray-500 truncate">{member.email}</p>
                </div>
              </div>
              <div className="flex items-center justify-between md:justify-end gap-3 md:gap-4 w-full md:w-auto">
                <div className="flex flex-wrap items-center gap-2 md:gap-4">
                  <div className="flex flex-wrap gap-1">
                    {displayRoles.length > 0 ? (
                      displayRoles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-800"
                        >
                          {getRoleLabel(role)}
                        </span>
                      ))
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                        No role assigned
                      </span>
                    )}
                    {member.linkedCaregiverId && (
                      <Link
                        to={`/caregivers/${member.linkedCaregiverId}`}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 hover:bg-blue-200"
                      >
                        Caregiver profile
                      </Link>
                    )}
                    {typeof member.linkedFamilyClientCount === 'number' && member.linkedFamilyClientCount > 0 && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                        Family access ({member.linkedFamilyClientCount})
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      member.status === 'ACTIVE'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {member.status}
                  </span>
                </div>
                <div
                  className="flex items-center justify-end gap-1 shrink-0 w-[116px]"
                  data-testid="team-member-actions"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-primary shrink-0"
                    onClick={() => onEditMember(member)}
                    title="Edit member"
                    aria-label={`Edit ${member.firstName} ${member.lastName}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {canMutateMember && (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={
                          member.status === 'ACTIVE'
                            ? 'text-muted-foreground hover:text-amber-600 shrink-0'
                            : 'text-muted-foreground hover:text-green-600 shrink-0'
                        }
                        onClick={() => onToggleStatus(member)}
                        disabled={isTogglingStatus}
                        title={member.status === 'ACTIVE' ? 'Deactivate member' : 'Activate member'}
                        aria-label={
                          member.status === 'ACTIVE'
                            ? `Deactivate ${member.firstName} ${member.lastName}`
                            : `Activate ${member.firstName} ${member.lastName}`
                        }
                      >
                        <Power className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-red-600 shrink-0"
                        onClick={() => onDeleteMember(member)}
                        title="Delete member"
                        aria-label={`Delete ${member.firstName} ${member.lastName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="text-center py-8">
      <Users className="mx-auto h-12 w-12 text-gray-400" />
      <h3 className="mt-2 text-sm font-medium text-gray-900">No team members yet</h3>
      <p className="mt-1 text-sm text-gray-500">
        Invite team members to start collaborating.
      </p>
      <div className="mt-6">
        <Button onClick={onInviteFirst}>
          <UserPlus className="h-4 w-4 mr-2" />
          Invite your first team member
        </Button>
      </div>
    </div>
  );
};

function TeamSettings({ organizationId, onSuccess, onError }: TeamSettingsProps) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const actorRoles = Array.isArray(currentUser?.roles)
    ? currentUser.roles.map((r) => r.trim().toUpperCase())
    : [];
  const actorIsSuperAdmin = actorRoles.includes('SUPER_ADMIN');
  const canManageTeam = actorRoles.includes('ADMIN') || actorIsSuperAdmin;
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [deletingMember, setDeletingMember] = useState<TeamMember | null>(null);
  const [generatedInviteUrl, setGeneratedInviteUrl] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [editMemberError, setEditMemberError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const toggleStatusMutation = useMutation({
    mutationFn: async ({ memberId, isActive }: { memberId: string; isActive: boolean }) => {
      return await apiClient.patch(`/api/users/${memberId}/status`, { isActive });
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['teamMembers', organizationId] });
      onSuccess(
        variables.isActive
          ? 'Team member activated successfully'
          : 'Team member deactivated successfully'
      );
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : 'Failed to update team member status';
      setEditMemberError(message);
    },
  });

  const deleteMemberMutation = useMutation({
    mutationFn: async (memberId: string) => {
      return await apiClient.delete(`/api/users/${memberId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['teamMembers', organizationId] });
      setDeletingMember(null);
      onSuccess('Team member deleted successfully');
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : 'Failed to delete team member';
      setEditMemberError(message);
      setDeletingMember(null);
    },
  });

  // Fetch team members
  const { data: teamMembers, isLoading: isLoadingTeam } = useQuery({
    queryKey: ['teamMembers', organizationId],
    queryFn: async () => {
      const res = await apiClient.get<TeamMember[] | { data?: TeamMember[] }>(`/api/organizations/${organizationId}/users`);
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });

  const filteredTeamMembers = (teamMembers ?? []).filter((member) => {
    if (statusFilter === 'ALL') return true;
    return member.status === statusFilter;
  });

  // Fetch pending invitations
  const { data: invitations, isLoading: isLoadingInvitations } = useQuery({
    queryKey: ['invitations', organizationId],
    queryFn: async () => {
      const res = await apiClient.get<Invitation[] | { data?: Invitation[] }>(`/api/organizations/${organizationId}/invitations`);
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<InviteFormData>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: '',
      firstName: '',
      lastName: '',
      role: 'SCHEDULER',
    },
  });

  // Create invitation mutation — returns token, builds shareable URL for manual sharing
  const createInvitationMutation = useMutation({
    mutationFn: async (data: InviteFormData) => {
      return await apiClient.post<{ token?: string; invitationToken?: string; data?: { token?: string; invitationToken?: string } }>(
        `/api/organizations/${organizationId}/invitations`,
        {
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          roles: [data.role],
        }
      );
    },
    onSuccess: (response) => {
      setInviteError(null);
      const token = response.token ?? response.invitationToken ?? response.data?.token ?? response.data?.invitationToken;
      if (token !== undefined && token !== '') {
        const url = `${window.location.origin}/accept-invite/${token}`;
        setGeneratedInviteUrl(url);
        onSuccess('Invite link generated');
      } else {
        onSuccess('Invitation created');
      }
      reset();
      void queryClient.invalidateQueries({ queryKey: ['invitations', organizationId] });
    },
    onError: (error: Error) => {
      setInviteError(error.message);
      onError(error.message);
    },
  });

  // Revoke invitation mutation
  const revokeInvitationMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      return await apiClient.delete(`/api/organizations/${organizationId}/invitations/${invitationId}`);
    },
    onSuccess: () => {
      onSuccess('Invitation revoked');
      void queryClient.invalidateQueries({ queryKey: ['invitations', organizationId] });
    },
    onError: (error: Error) => {
      onError(error.message);
    },
  });

  // Resend invitation mutation
  const resendInvitationMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      return await apiClient.post(`/api/organizations/${organizationId}/invitations/${invitationId}/resend`, {});
    },
    onSuccess: () => {
      onSuccess('Invitation expiration extended by 7 days');
      void queryClient.invalidateQueries({ queryKey: ['invitations', organizationId] });
    },
    onError: (error: Error) => {
      onError(error.message);
    },
  });

  // Update team member mutation
  const updateMemberMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: EditMemberFormData }) => {
      return await apiClient.put(`/api/organizations/${organizationId}/users/${id}`, {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        roles: [data.role],
      });
    },
    onSuccess: () => {
      setEditMemberError(null);
      setEditingMember(null);
      onSuccess('Team member updated successfully');
      void queryClient.invalidateQueries({ queryKey: ['teamMembers', organizationId] });
    },
    onError: (error: Error) => {
      setEditMemberError(error.message);
      onError(error.message);
    },
  });

  const onSubmitInvite = (data: InviteFormData) => {
    setGeneratedInviteUrl(null);
    setIsCopied(false);
    setInviteError(null);
    createInvitationMutation.mutate(data);
  };

  const handleCloseModal = () => {
    setShowInviteModal(false);
    setGeneratedInviteUrl(null);
    setIsCopied(false);
    setInviteError(null);
    reset();
  };

  const handleCopyInviteUrl = () => {
    if (generatedInviteUrl !== null && generatedInviteUrl !== '') {
      void navigator.clipboard.writeText(generatedInviteUrl).then(() => {
        setIsCopied(true);
        onSuccess('Invite link copied to clipboard');
        setTimeout(() => setIsCopied(false), 3000);
        return true;
      });
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'PENDING':
        return <Clock className="h-4 w-4 text-amber-500" />;
      case 'ACCEPTED':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'EXPIRED':
      case 'REVOKED':
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return null;
    }
  };

  const isLoading = isLoadingTeam || isLoadingInvitations;
  const pendingInvitations = invitations?.filter((inv) => inv.status === 'PENDING') ?? [];

  return (
    <div className="space-y-6">
      {/* Team Members Card */}
      <Card>
        <Card.Header
          title="Team Members"
          subtitle="Manage your organization's team"
          action={
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Label htmlFor="team-status-filter" className="sr-only">Filter by status</Label>
              <NativeSelect
                id="team-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                className="h-9 w-auto shrink-0"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="ALL">All Statuses</option>
              </NativeSelect>
              <Button
                size="sm"
                className="shrink-0 whitespace-nowrap"
                onClick={() => setShowInviteModal(true)}
              >
                <UserPlus className="h-4 w-4 mr-2" />
                Invite Member
              </Button>
            </div>
          }
        />
        <Card.Content>
          <TeamMemberList
            isLoading={isLoading}
            teamMembers={filteredTeamMembers}
            currentUserId={currentUser?.id}
            canManageTeam={canManageTeam}
            actorIsSuperAdmin={actorIsSuperAdmin}
            isTogglingStatus={toggleStatusMutation.isPending}
            onEditMember={(member) => {
              setEditMemberError(null);
              setEditingMember(member);
            }}
            onToggleStatus={(member) => {
              setEditMemberError(null);
              toggleStatusMutation.mutate({
                memberId: member.id,
                isActive: member.status !== 'ACTIVE',
              });
            }}
            onDeleteMember={(member) => {
              setEditMemberError(null);
              setDeletingMember(member);
            }}
            onInviteFirst={() => setShowInviteModal(true)}
          />
        </Card.Content>
      </Card>

      {deletingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-title"
        >
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl space-y-4">
            <h3 id="delete-member-title" className="text-lg font-semibold text-gray-900">
              Delete Team Member
            </h3>
            <p className="text-sm text-gray-600">
              Are you sure you want to delete{' '}
              <span className="font-medium text-gray-900">
                {deletingMember.firstName} {deletingMember.lastName}
              </span>
              ? Their account will be deactivated and soft-deleted; historical visit and compliance records will be preserved.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeletingMember(null)}
                disabled={deleteMemberMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => deleteMemberMutation.mutate(deletingMember.id)}
                disabled={deleteMemberMutation.isPending}
              >
                {deleteMemberMutation.isPending ? 'Deleting...' : 'Delete Member'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pending Invitations Card */}
      {pendingInvitations.length > 0 && (
        <Card>
          <Card.Header
            title="Pending Invitations"
            subtitle={`${pendingInvitations.length} invitation${pendingInvitations.length === 1 ? '' : 's'} waiting for response`}
          />
          <Card.Content>
            <div className="divide-y divide-gray-200">
              {pendingInvitations.map((invitation) => (
                <div
                  key={invitation.id}
                  className="py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 md:gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="h-10 w-10 shrink-0 rounded-full bg-amber-100 flex items-center justify-center">
                      <Mail className="h-5 w-5 text-amber-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{invitation.email}</p>
                      <p className="text-sm text-gray-500 truncate">
                        Expires {new Date(invitation.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 w-full md:w-auto">
                    <div className="flex items-center gap-1">
                      {getStatusIcon(invitation.status)}
                      <span className="text-sm text-gray-500">{invitation.status}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(Array.isArray(invitation.roles) ? invitation.roles.filter((role) => Boolean(role)) : []).map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800"
                        >
                          {getRoleLabel(role)}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const tokenVal = invitation.token ?? invitation.invitationToken ?? '';
                          const url = `${window.location.origin}/accept-invite/${tokenVal}`;
                          void navigator.clipboard.writeText(url);
                          onSuccess('Invitation link copied to clipboard');
                        }}
                      >
                        <Copy className="h-4 w-4 mr-2" />
                        Copy Link
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => resendInvitationMutation.mutate(invitation.id)}
                        disabled={resendInvitationMutation.isPending}
                      >
                        Extend Expiry
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => revokeInvitationMutation.mutate(invitation.id)}
                        disabled={revokeInvitationMutation.isPending}
                        className="text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex min-h-screen items-center justify-center p-4">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" onClick={handleCloseModal} />
            <div className="relative bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Invite Team Member</h3>

              {inviteError !== null && (
                <div className="mb-4 rounded-md bg-red-50 border border-red-200 p-3">
                  <p className="text-sm font-medium text-red-800">{inviteError}</p>
                </div>
              )}

              {/* Generated URL display — shown after successful generation */}
              {generatedInviteUrl !== null ? (
                <div className="space-y-4">
                  <div className="rounded-md bg-green-50 border border-green-200 p-4">
                    <p className="text-sm font-medium text-green-800 mb-2">✓ Invite link generated</p>
                    <p className="text-xs text-green-700 mb-3">
                      Copy this link and send it directly to the new team member. The link is valid for 7 days.
                    </p>
                    <div className="flex items-center gap-2">
                      <Input
                        type="text"
                        readOnly
                        value={generatedInviteUrl}
                        className="flex-1 text-xs font-mono truncate"
                        onFocus={(e) => e.target.select()}
                        aria-label="Generated invite URL"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleCopyInviteUrl}
                      >
                        <Copy className="h-4 w-4 mr-1" />
                        {isCopied ? 'Copied!' : 'Copy Link'}
                      </Button>
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button type="button" variant="outline" onClick={handleCloseModal}>
                      Done
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setGeneratedInviteUrl(null);
                        setIsCopied(false);
                      }}
                    >
                      Invite Another
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => { void handleSubmit(onSubmitInvite)(e); }} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      name="firstName"
                      label="First Name"
                      type="text"
                      register={register}
                      errors={errors}
                      required
                    />
                    <FormField
                      name="lastName"
                      label="Last Name"
                      type="text"
                      register={register}
                      errors={errors}
                      required
                    />
                  </div>
                  <FormField
                    name="email"
                    label="Email Address"
                    type="email"
                    register={register}
                    errors={errors}
                    required
                    helperText="Generate a unique invitation link to share with this team member"
                  />
                  <FormField
                    name="role"
                    label="Role"
                    type="select"
                    register={register}
                    errors={errors}
                    options={[
                      { value: 'NURSE_RN', label: 'Registered Nurse (RN)' },
                      { value: 'COORDINATOR', label: 'Care Coordinator' },
                      { value: 'CAREGIVER', label: 'Caregiver' },
                      { value: 'SCHEDULER', label: 'Scheduler' },
                      { value: 'BILLING', label: 'Billing Specialist' },
                      { value: 'BRANCH_ADMIN', label: 'Branch Administrator' },
                      { value: 'ORG_ADMIN', label: 'Organization Administrator' },
                    ]}
                    required
                  />
                  <div className="flex justify-end gap-3 pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleCloseModal}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={createInvitationMutation.isPending}
                    >
                      <Copy className="h-4 w-4 mr-2" />
                      {createInvitationMutation.isPending ? 'Generating...' : 'Generate Invite URL'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Edit Team Member Modal */}
      {editingMember && (
        <EditMemberModal
          key={editingMember.id}
          member={editingMember}
          isOpen={true}
          onClose={() => {
            setEditingMember(null);
            setEditMemberError(null);
          }}
          onSave={async (id, data) => {
            await updateMemberMutation.mutateAsync({ id, data });
          }}
          isLoading={updateMemberMutation.isPending}
          error={editMemberError}
        />
      )}
    </div>
  );
}
