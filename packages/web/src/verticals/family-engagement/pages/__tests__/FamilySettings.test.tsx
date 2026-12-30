import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { FamilySettings } from '../FamilySettings';

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'fm-123' },
  }),
}));

const mockFamilyMember = {
  id: 'fm-123',
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phoneNumber: '555-0100',
  preferredContactMethod: 'EMAIL',
  relationship: 'CHILD',
  relationshipNote: 'Primary caregiver',
  portalAccessLevel: 'FULL_ACCESS',
  status: 'ACTIVE',
  accessGrantedAt: '2026-01-01T00:00:00Z',
  lastLoginAt: '2026-06-01T12:00:00Z',
  notificationPreferences: {
    emailEnabled: true,
    smsEnabled: false,
    pushEnabled: false,
  },
};

vi.mock('../../hooks', () => ({
  useFamilyMemberProfile: () => ({
    data: mockFamilyMember,
    isLoading: false,
    error: null,
  }),
}));

vi.mock('../../components/NotificationSettings', () => ({
  NotificationSettings: () => <div data-testid="notification-settings" />,
}));

describe('FamilySettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('disables the profile Edit button and shows unavailable state', () => {
    render(<FamilySettings />);

    const editButton = screen.getByRole('button', { name: /edit profile/i });
    expect(editButton).toBeDisabled();
    expect(screen.getByText(/editing coming soon/i)).toBeInTheDocument();
  });

  it('uses toast.info instead of alert() or console.log(id) for data export', async () => {
    const user = userEvent.setup();
    const alertMock = vi.fn();
    vi.stubGlobal('alert', alertMock);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    render(<FamilySettings />);

    await user.click(screen.getByRole('tab', { name: /data & privacy/i }));
    await user.click(screen.getByRole('button', { name: /export my data/i }));

    expect(alertMock).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/data export is not yet available/i),
    );

    vi.unstubAllGlobals();
    logSpy.mockRestore();
  });

  it('uses toast.info instead of alert() for portal deactivation', async () => {
    const user = userEvent.setup();
    const alertMock = vi.fn();
    vi.stubGlobal('alert', alertMock);

    render(<FamilySettings />);

    await user.click(screen.getByRole('tab', { name: /data & privacy/i }));
    await user.click(screen.getByRole('button', { name: /request deactivation/i }));

    expect(alertMock).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/requires coordinator approval/i),
    );

    vi.unstubAllGlobals();
  });
});
