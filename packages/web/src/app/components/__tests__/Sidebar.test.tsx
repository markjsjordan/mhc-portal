import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar, HIDDEN_NAV_LABELS } from '../Sidebar';

const sectionState = vi.hoisted(() => ({ hidden: new Set<string>() }));

const mockUserState = vi.hoisted(() => ({
  user: {
    id: 'usr_123',
    name: 'Jane Admin',
    email: 'admin@folkcare.example',
    roles: ['ADMIN'],
  },
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: mockUserState.user,
    isAuthenticated: true,
    logout: vi.fn(),
  }),
  usePermissions: () => ({
    can: vi.fn(() => true),
    canAny: vi.fn(() => true),
    canAll: vi.fn(() => true),
    hasRole: vi.fn(() => true),
    hasAnyRole: vi.fn(() => true),
    canSection: (section: string) => !sectionState.hidden.has(section),
  }),
}));

describe('Sidebar component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sectionState.hidden.clear();
    mockUserState.user = {
      id: 'usr_123',
      name: 'Jane Admin',
      email: 'admin@folkcare.example',
      roles: ['ADMIN'],
    };
  });

  it('hides a nav item whose section access is NONE', () => {
    const renderSidebar = () =>
      render(
        <MemoryRouter>
          <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
        </MemoryRouter>
      );
    const first = renderSidebar();
    expect(screen.getByText('Clients')).toBeInTheDocument();
    first.unmount();

    sectionState.hidden.add('clients');
    renderSidebar();
    expect(screen.queryByText('Clients')).not.toBeInTheDocument();
  });

  it('renders close button accessible on desktop and mobile (no lg:hidden)', () => {
    const handleClose = vi.fn();
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={handleClose} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const closeButton = screen.getByRole('button', { name: /close sidebar/i });
    expect(closeButton).toBeInTheDocument();
    const headerWrapper = closeButton.closest('div');
    expect(headerWrapper?.className).not.toContain('lg:hidden');

    fireEvent.click(closeButton);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('applies lg:translate-x-0 when isDesktopOpen is true', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('lg:translate-x-0');
    expect(aside.className).not.toContain('lg:-translate-x-full');
  });

  it('applies lg:-translate-x-full when isDesktopOpen is false', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} isDesktopOpen={false} />
      </MemoryRouter>
    );

    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('lg:-translate-x-full');
    expect(aside.className).not.toContain('lg:translate-x-0');
  });

  it('defaults to desktop-closed when isDesktopOpen is omitted', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByRole('complementary').className).toContain('lg:-translate-x-full');
  });

  it('calls onClose when a nav link is clicked, regardless of viewport width', () => {
    const onClose = vi.fn();
    const original = window.innerWidth;
    window.innerWidth = 1440;
    try {
      render(
        <MemoryRouter>
          <Sidebar isOpen={false} onClose={onClose} isDesktopOpen={true} />
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('link', { name: /settings/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      window.innerWidth = original;
    }
  });

  it('renders mobile backdrop when isOpen is true and calls onClose when clicked', () => {
    const handleClose = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={handleClose} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const backdrop = container.querySelector('.fixed.inset-0.bg-gray-900');
    expect(backdrop).toBeInTheDocument();
    expect(backdrop?.className).toContain('lg:hidden');

    fireEvent.click(backdrop!);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('does not render mobile backdrop when isOpen is false', () => {
    const { container } = render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const backdrop = container.querySelector('.fixed.inset-0.bg-gray-900');
    expect(backdrop).toBeNull();
  });

  it('renders updated navigation items for an admin-role user', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    expect(screen.getByText('Visits')).toBeInTheDocument();
    expect(screen.getByText('Calendar')).toBeInTheDocument();
    const scheduleBuilderLink = screen.getByRole('link', { name: /schedule builder/i });
    expect(scheduleBuilderLink).toBeInTheDocument();
    expect(scheduleBuilderLink).toHaveAttribute('href', '/scheduling/builder');

    expect(screen.queryByText('Scheduling')).not.toBeInTheDocument();
    expect(screen.queryByText('Calendar View')).not.toBeInTheDocument();
    expect(screen.queryByText('Create Care Plan')).not.toBeInTheDocument();
    expect(screen.queryByText('Import / Export')).not.toBeInTheDocument();
  });

  it('hides Schedule Builder when scheduling section access is NONE', () => {
    sectionState.hidden.add('scheduling');
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: /schedule builder/i })).not.toBeInTheDocument();
  });

  it('hides the configured navigation items defined in HIDDEN_NAV_LABELS', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    expect(HIDDEN_NAV_LABELS).toEqual([
      'Tasks',
      'Time Tracking',
      'Billing',
      'Quality Assurance',
      'Compliance',
    ]);

    for (const label of HIDDEN_NAV_LABELS) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });

  it('does not mark Visits or Dashboard active when navigating to /scheduling/calendar', () => {
    render(
      <MemoryRouter initialEntries={['/scheduling/calendar']}>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const calendarLink = screen.getByRole('link', { name: /calendar/i });
    const visitsLink = screen.getByRole('link', { name: /visits/i });
    const dashboardLink = screen.getByRole('link', { name: /dashboard/i });

    expect(calendarLink.className).toContain('bg-primary-50');
    expect(visitsLink.className).not.toContain('bg-primary-50');
    expect(dashboardLink.className).not.toContain('bg-primary-50');
  });

  it('links Dashboard to /dashboard for admin roles so SUPER_ADMIN is not redirected to /admin', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const dashboardLink = screen.getByRole('link', { name: /dashboard/i });
    expect(dashboardLink).toHaveAttribute('href', '/dashboard');
  });

  it('keeps Settings and Logout pinned to the bottom outside the scrollable nav', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('fixed');
    expect(aside.className).toContain('inset-y-0');
    expect(aside.className).toContain('left-0');

    const nav = screen.getByRole('navigation');
    expect(nav.className).toContain('flex-1');
    expect(nav.className).toContain('min-h-0');
    expect(nav.className).toContain('overflow-y-auto');

    const footer = screen.getByTestId('sidebar-footer');
    expect(footer.className).toContain('shrink-0');
    expect(footer.className).toContain('sticky');
    expect(footer.className).toContain('bottom-0');

    const settingsLink = screen.getByRole('link', { name: /settings/i });
    const logoutButton = screen.getByRole('button', { name: /logout/i });
    expect(footer).toContainElement(settingsLink);
    expect(footer).toContainElement(logoutButton);
    expect(nav).not.toContainElement(settingsLink);
    expect(nav).not.toContainElement(logoutButton);
  });

  it('hides Care Plans for non-super-admin users', () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    expect(screen.queryByText('Care Plans')).not.toBeInTheDocument();
  });

  it('shows Care Plans for super admin markjsjordan@gmail.com', () => {
    mockUserState.user = {
      id: 'usr_super',
      name: 'Mark Jordan',
      email: 'markjsjordan@gmail.com',
      roles: ['SUPER_ADMIN'],
    };

    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const carePlansLink = screen.getByRole('link', { name: /care plans/i });
    expect(carePlansLink).toHaveAttribute('href', '/care-plans');
    expect(carePlansLink).toHaveTextContent('Not Live');
    expect(screen.getAllByLabelText('In development — not live')).toHaveLength(2);
  });

  it('hides Incidents for non-SUPER_ADMIN roles', () => {
    for (const role of ['ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN', 'COORDINATOR', 'CAREGIVER', 'NURSE']) {
      mockUserState.user = {
        id: `usr_${role.toLowerCase()}`,
        name: `Test ${role}`,
        email: `${role.toLowerCase()}@folkcare.example`,
        roles: [role],
      };

      const { unmount } = render(
        <MemoryRouter>
          <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
        </MemoryRouter>
      );

      expect(screen.queryByRole('link', { name: /incidents/i })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('shows /messages without Not Live badge for all staff roles', () => {
    const staffRoles = [
      'SUPER_ADMIN',
      'ORG_ADMIN',
      'ADMIN',
      'BRANCH_ADMIN',
      'COORDINATOR',
      'SCHEDULER',
      'NURSE',
      'RN',
      'CLINICAL_SUPERVISOR',
      'CARE_MANAGER',
    ];

    for (const role of staffRoles) {
      mockUserState.user = {
        id: `usr_${role.toLowerCase()}`,
        name: `Test ${role}`,
        email: `${role.toLowerCase()}@folkcare.example`,
        roles: [role],
      };

      const { unmount } = render(
        <MemoryRouter>
          <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
        </MemoryRouter>
      );

      const messagesLink = screen.getByRole('link', { name: /messages/i });
      expect(messagesLink).toHaveAttribute('href', '/messages');
      expect(messagesLink).not.toHaveTextContent('Not Live');
      unmount();
    }
  });

  it('shows /caregiver/messages for CAREGIVER role', () => {
    mockUserState.user = {
      id: 'usr_caregiver',
      name: 'Test Caregiver',
      email: 'caregiver@folkcare.example',
      roles: ['CAREGIVER'],
    };

    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const messagesLink = screen.getByRole('link', { name: /messages/i });
    expect(messagesLink).toHaveAttribute('href', '/caregiver/messages');
    expect(messagesLink).not.toHaveTextContent('Not Live');
  });

  it('hides Messages for non-staff, non-caregiver roles', () => {
    for (const role of ['FAMILY_MEMBER', 'CLIENT']) {
      mockUserState.user = {
        id: `usr_${role.toLowerCase()}`,
        name: `Test ${role}`,
        email: `${role.toLowerCase()}@folkcare.example`,
        roles: [role],
      };

      const { unmount } = render(
        <MemoryRouter>
          <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
        </MemoryRouter>
      );

      expect(screen.queryByRole('link', { name: /messages/i })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('shows Incidents with Not Live badge for SUPER_ADMIN', () => {
    mockUserState.user = {
      id: 'usr_super',
      name: 'Super Admin',
      email: 'super@folkcare.example',
      roles: ['SUPER_ADMIN'],
    };

    render(
      <MemoryRouter>
        <Sidebar isOpen={true} onClose={vi.fn()} isDesktopOpen={true} />
      </MemoryRouter>
    );

    const incidentsLink = screen.getByRole('link', { name: /incidents/i });
    expect(incidentsLink).toHaveAttribute('href', '/incidents');
    expect(incidentsLink).toHaveTextContent('Not Live');
  });
});
