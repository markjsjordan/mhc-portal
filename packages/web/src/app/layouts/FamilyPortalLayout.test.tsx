import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FamilyPortalLayout } from './FamilyPortalLayout';

const mockNavigate = vi.fn();
const mockLogout = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    logout: mockLogout,
  }),
}));

vi.mock('@/core/components', () => ({
  AppFooter: () => <footer data-testid="app-footer" />,
  NotificationBellMenu: () => <button type="button" aria-label="Notifications" />,
}));

describe('FamilyPortalLayout logout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('clears familyMemberId and clientId from sessionStorage and awaits logout before navigating', async () => {
    sessionStorage.setItem('familyMemberId', 'fm-123');
    sessionStorage.setItem('clientId', 'client-456');

    let resolveLogout!: () => void;
    mockLogout.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveLogout = resolve;
        })
    );

    render(
      <MemoryRouter initialEntries={['/family-portal']}>
        <FamilyPortalLayout />
      </MemoryRouter>
    );

    const logoutButton = screen.getByRole('button', { name: /logout/i });
    fireEvent.click(logoutButton);

    // sessionStorage keys must already be cleared before logout() resolves and before navigate()
    expect(sessionStorage.getItem('familyMemberId')).toBeNull();
    expect(sessionStorage.getItem('clientId')).toBeNull();
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();

    // Once logout() resolves, navigate('/login') is called
    resolveLogout();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });
  });
});
