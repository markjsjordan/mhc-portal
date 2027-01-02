import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FamilyDashboard } from '../FamilyDashboard';
import { SchedulePage } from '../SchedulePage';
import { CarePlanPage } from '../CarePlanPage';
import { HealthUpdatesPage } from '../HealthUpdatesPage';
import { NotificationsPage } from '../NotificationsPage';
import { FamilySettings } from '../FamilySettings';
import { ActivityPage } from '../ActivityPage';

const mockUseFamilyDashboard = vi.fn();
const mockUseUnreadNotifications = vi.fn();
const mockUseNotificationHistory = vi.fn();
const mockUseFamilyMemberProfile = vi.fn();
const mockUseRecentActivity = vi.fn();
const mockUseMarkNotificationRead = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (familyMemberId: string | null) => mockUseFamilyDashboard(familyMemberId),
  useUnreadNotifications: (familyMemberId: string | null) =>
    mockUseUnreadNotifications(familyMemberId),
  useNotificationHistory: (familyMemberId: string | null, options?: unknown) =>
    mockUseNotificationHistory(familyMemberId, options),
  useFamilyMemberProfile: (familyMemberId: string | null) =>
    mockUseFamilyMemberProfile(familyMemberId),
  useRecentActivity: (familyMemberId: string | null, limit?: number) =>
    mockUseRecentActivity(familyMemberId, limit),
  useMarkNotificationAsRead: () => mockUseMarkNotificationRead(),
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Family portal pages familyMemberId resolution (wdvf3af4cw)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: {
        id: 'auth-user-id',
        familyMemberIds: ['fm-real-id-1'],
        name: 'Test Family Member',
        role: 'FAMILY',
      },
    });
    mockUseFamilyDashboard.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseUnreadNotifications.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseNotificationHistory.mockReturnValue({
      data: { items: [], unreadCount: 0, actionRequiredCount: 0, total: 0, page: 1, limit: 20 },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseFamilyMemberProfile.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
    });
    mockUseRecentActivity.mockReturnValue({
      data: [],
      isLoading: false,
    });
    mockUseMarkNotificationRead.mockReturnValue({
      mutateAsync: vi.fn(),
    });
  });

  it('passes user.familyMemberIds[0] instead of user.id in FamilyDashboard', () => {
    render(
      <MemoryRouter>
        <FamilyDashboard />
      </MemoryRouter>
    );
    expect(mockUseFamilyDashboard).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in SchedulePage', () => {
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>
    );
    expect(mockUseFamilyDashboard).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in CarePlanPage', () => {
    render(
      <MemoryRouter>
        <CarePlanPage />
      </MemoryRouter>
    );
    expect(mockUseFamilyDashboard).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in HealthUpdatesPage', () => {
    render(
      <MemoryRouter>
        <HealthUpdatesPage />
      </MemoryRouter>
    );
    expect(mockUseFamilyDashboard).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in NotificationsPage', () => {
    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    );
    expect(mockUseNotificationHistory).toHaveBeenCalledWith('fm-real-id-1', expect.any(Object));
    expect(mockUseFamilyMemberProfile).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in FamilySettings', () => {
    render(
      <MemoryRouter>
        <FamilySettings />
      </MemoryRouter>
    );
    expect(mockUseFamilyMemberProfile).toHaveBeenCalledWith('fm-real-id-1');
  });

  it('passes user.familyMemberIds[0] instead of user.id in ActivityPage', () => {
    render(
      <MemoryRouter>
        <ActivityPage />
      </MemoryRouter>
    );
    expect(mockUseRecentActivity).toHaveBeenCalledWith('fm-real-id-1', 100);
  });
});
