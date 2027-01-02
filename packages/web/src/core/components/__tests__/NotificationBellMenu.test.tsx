import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import {
  NotificationBellMenu,
  type NotificationBellItem,
} from '../NotificationBellMenu';

const LocationDisplay: React.FC = () => {
  const location = useLocation();
  return <div data-testid="current-location">{location.pathname}</div>;
};

function renderWithRouter(ui: React.ReactElement, initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              {ui}
              <LocationDisplay />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const sampleItems: NotificationBellItem[] = [
  {
    id: 'n-1',
    title: 'Schedule update',
    summary: 'A visit time was updated.',
    createdAt: '2027-01-01T10:00:00Z',
    read: true,
    actionRequired: false,
    href: '/family-portal/visits',
  },
  {
    id: 'n-2',
    title: 'Approval requested',
    summary: 'Please review a pending schedule request.',
    createdAt: '2027-01-01T09:00:00Z',
    read: false,
    actionRequired: true,
    href: '/family-portal/requests/n-2',
  },
  {
    id: 'n-3',
    title: 'Unread message',
    summary: 'You have a new portal message.',
    createdAt: '2027-01-01T11:00:00Z',
    read: false,
    actionRequired: false,
  },
];

describe('NotificationBellMenu', () => {
  it('hides the destructive badge when actionRequiredCount is 0', () => {
    renderWithRouter(
      <NotificationBellMenu items={sampleItems} actionRequiredCount={0} />
    );

    expect(
      screen.queryByTestId('notification-bell-badge')
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Notifications' })
    ).toBeInTheDocument();
  });

  it('shows exact badge count between 1 and 9', () => {
    renderWithRouter(
      <NotificationBellMenu items={sampleItems} actionRequiredCount={3} />
    );

    const badge = screen.getByTestId('notification-bell-badge');
    expect(badge).toHaveTextContent('3');
    expect(
      screen.getByRole('button', {
        name: 'Notifications, 3 needing response',
      })
    ).toBeInTheDocument();
  });

  it('caps the badge count at 9+ when actionRequiredCount exceeds 9', () => {
    renderWithRouter(
      <NotificationBellMenu items={sampleItems} actionRequiredCount={14} />
    );

    expect(screen.getByTestId('notification-bell-badge')).toHaveTextContent('9+');
    expect(
      screen.getByRole('button', {
        name: 'Notifications, 9+ needing response',
      })
    ).toBeInTheDocument();
  });

  it('opens the popover on click and shows header, empty state, and footer link', () => {
    renderWithRouter(
      <NotificationBellMenu items={[]} actionRequiredCount={0} />
    );

    fireEvent.click(screen.getByTestId('notification-bell-trigger'));

    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('No items need a response')).toBeInTheDocument();
    expect(screen.getByTestId('notification-bell-empty')).toBeInTheDocument();

    const footerLink = screen.getByRole('link', {
      name: 'View all notifications',
    });
    expect(footerLink).toHaveAttribute(
      'href',
      '/family-portal/notifications'
    );
  });

  it('prioritizes actionRequired then unread items and caps previews at 5', () => {
    const manyItems: NotificationBellItem[] = [
      ...sampleItems,
      {
        id: 'n-4',
        title: 'Read item 4',
        createdAt: '2027-01-01T08:00:00Z',
        read: true,
      },
      {
        id: 'n-5',
        title: 'Read item 5',
        createdAt: '2027-01-01T07:00:00Z',
        read: true,
      },
      {
        id: 'n-6',
        title: 'Read item 6 (overflow)',
        createdAt: '2027-01-01T06:00:00Z',
        read: true,
      },
    ];

    renderWithRouter(
      <NotificationBellMenu items={manyItems} actionRequiredCount={1} />
    );

    fireEvent.click(screen.getByTestId('notification-bell-trigger'));

    const buttons = screen
      .getByRole('list')
      .querySelectorAll('button');
    expect(buttons).toHaveLength(5);
    expect(buttons[0]).toHaveTextContent('Approval requested');
    expect(buttons[1]).toHaveTextContent('Unread message');
    expect(
      screen.queryByText('Read item 6 (overflow)')
    ).not.toBeInTheDocument();
  });

  it('invokes onSelectItem and navigates to item.href when clicked', () => {
    const onSelectItem = vi.fn();
    renderWithRouter(
      <NotificationBellMenu
        items={sampleItems}
        actionRequiredCount={1}
        onSelectItem={onSelectItem}
      />
    );

    fireEvent.click(screen.getByTestId('notification-bell-trigger'));
    fireEvent.click(screen.getByRole('button', { name: /Approval requested/i }));

    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(sampleItems[1]);
    expect(screen.getByTestId('current-location')).toHaveTextContent(
      '/family-portal/requests/n-2'
    );
  });

  it('supports optional Mark all read callback and custom allNotificationsHref', () => {
    const onMarkAllRead = vi.fn();
    renderWithRouter(
      <NotificationBellMenu
        items={sampleItems}
        actionRequiredCount={1}
        unreadCount={2}
        allNotificationsHref="/notifications"
        onMarkAllRead={onMarkAllRead}
      />
    );

    fireEvent.click(screen.getByTestId('notification-bell-trigger'));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));

    expect(onMarkAllRead).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('link', { name: 'View all notifications' })
    ).toHaveAttribute('href', '/notifications');
  });
});
