import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotificationsPage } from '../NotificationsPage';
import type { Notification } from '@folkcare/family-engagement';

const mockUseUnreadNotifications = vi.fn();
const mockUseFamilyMemberProfile = vi.fn();
const mockMarkAsReadMutate = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'member-1' },
  }),
}));

vi.mock('../../hooks', () => ({
  useUnreadNotifications: (id: string | null) => mockUseUnreadNotifications(id),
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

describe('NotificationsPage read/history view (wdvf3af1wv)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFamilyMemberProfile.mockReturnValue({ data: undefined });
  });

  it('keeps notifications viewable in the All tab after being marked as read', () => {
    const first = makeNotification({ id: 'notif-1', title: 'Visit Started' });
    const second = makeNotification({
      id: 'notif-2',
      title: 'Care Plan Updated',
      sentAt: '2026-12-30T11:00:00.000Z',
      createdAt: '2026-12-30T11:00:00.000Z',
    });

    mockUseUnreadNotifications.mockReturnValue({
      data: [first, second],
      isLoading: false,
    });

    const { rerender } = render(<NotificationsPage />);

    expect(screen.getByRole('tab', { name: /Unread \(2\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /All \(2\)/i })).toBeInTheDocument();
    expect(screen.getByText('Visit Started')).toBeInTheDocument();
    expect(screen.getByText('Care Plan Updated')).toBeInTheDocument();

    // Simulate notif-1 being marked as read so the unread endpoint no longer returns it.
    mockUseUnreadNotifications.mockReturnValue({
      data: [second],
      isLoading: false,
    });
    rerender(<NotificationsPage />);

    expect(screen.getByRole('tab', { name: /Unread \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /All \(2\)/i })).toBeInTheDocument();
    expect(screen.queryByText('Visit Started')).not.toBeInTheDocument();
    expect(screen.getByText('Care Plan Updated')).toBeInTheDocument();

    // Switching to All tab shows both the unread item and the read item in history.
    fireEvent.mouseDown(screen.getByRole('tab', { name: /All \(2\)/i }));
    fireEvent.click(screen.getByRole('tab', { name: /All \(2\)/i }));

    expect(screen.getByText('Visit Started')).toBeInTheDocument();
    expect(screen.getByText('Care Plan Updated')).toBeInTheDocument();
  });
});
