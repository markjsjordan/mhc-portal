import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotificationsPage } from '../NotificationsPage';
import type { Notification } from '@folkcare/family-engagement';

const mockUseNotificationHistory = vi.fn();
const mockUseFamilyMemberProfile = vi.fn();
const mockMarkAsReadMutate = vi.fn();
const mockRefetch = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'member-1' },
  }),
}));

vi.mock('../../hooks', () => ({
  useNotificationHistory: (id: string | null, options?: { filter?: string; page?: number; limit?: number }) =>
    mockUseNotificationHistory(id, options),
  useFamilyMemberProfile: (id: string | null) => mockUseFamilyMemberProfile(id),
  useMarkNotificationAsRead: () => ({
    mutate: mockMarkAsReadMutate,
  }),
}));

const makeNotification = (overrides: Partial<Notification> = {}): Notification =>
  ({
    id: 'notif-1',
    familyMemberId: 'member-1',
    clientId: 'client-1',
    category: 'VISIT',
    priority: 'NORMAL',
    title: 'Visit Started',
    message: 'Caregiver checked in.',
    deliveryStatus: 'SENT',
    createdAt: '2026-12-30T10:00:00.000Z',
    sentAt: '2026-12-30T10:00:00.000Z',
    ...overrides,
  }) as Notification;

describe('NotificationsPage persisted history (wdvf3af5hj)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFamilyMemberProfile.mockReturnValue({ data: undefined });
  });

  it('renders Needs Response, Unread, and All tabs with server counts and switches filters', () => {
    const unreadItem = makeNotification({ id: 'notif-1', title: 'Visit Started' });
    const readItem = makeNotification({
      id: 'notif-2',
      title: 'Care Plan Updated',
      deliveryStatus: 'READ',
      sentAt: '2026-12-30T11:00:00.000Z',
      createdAt: '2026-12-30T11:00:00.000Z',
    });

    mockUseNotificationHistory.mockImplementation(
      (_id: string | null, options?: { filter?: string }) => {
        if (options?.filter === 'all') {
          return {
            data: {
              items: [unreadItem, readItem],
              unreadCount: 1,
              actionRequiredCount: 2,
              total: 5,
            },
            isLoading: false,
            error: null,
            refetch: mockRefetch,
          };
        }
        if (options?.filter === 'action_required') {
          return {
            data: {
              items: [unreadItem],
              unreadCount: 1,
              actionRequiredCount: 2,
              total: 5,
            },
            isLoading: false,
            error: null,
            refetch: mockRefetch,
          };
        }
        return {
          data: {
            items: [unreadItem],
            unreadCount: 1,
            actionRequiredCount: 2,
            total: 5,
          },
          isLoading: false,
          error: null,
          refetch: mockRefetch,
        };
      }
    );

    render(<NotificationsPage />);

    expect(screen.getByRole('tab', { name: /Needs Response \(2\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Unread \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /All \(5\)/i })).toBeInTheDocument();
    expect(screen.getByText('Visit Started')).toBeInTheDocument();
    expect(screen.queryByText('Care Plan Updated')).not.toBeInTheDocument();
    expect(mockUseNotificationHistory).toHaveBeenLastCalledWith('member-1', {
      filter: 'unread',
      page: 1,
      limit: 20,
    });

    // Switch to All tab
    fireEvent.mouseDown(screen.getByRole('tab', { name: /All \(5\)/i }));
    fireEvent.click(screen.getByRole('tab', { name: /All \(5\)/i }));

    expect(mockUseNotificationHistory).toHaveBeenLastCalledWith('member-1', {
      filter: 'all',
      page: 1,
      limit: 20,
    });
    expect(screen.getByText('Visit Started')).toBeInTheDocument();
    expect(screen.getByText('Care Plan Updated')).toBeInTheDocument();

    // Switch to Needs Response tab
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Needs Response \(2\)/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Needs Response \(2\)/i }));

    expect(mockUseNotificationHistory).toHaveBeenLastCalledWith('member-1', {
      filter: 'action_required',
      page: 1,
      limit: 20,
    });
  });

  it('renders error alert and calls refetch on retry', () => {
    mockUseNotificationHistory.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error('Network failure'),
      refetch: mockRefetch,
    });

    render(<NotificationsPage />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Unable to Load Notifications')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });
});
