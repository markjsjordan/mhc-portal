import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Settings } from '../Settings';

const mockApiClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/core/hooks', () => ({
  useApiClient: () => mockApiClient,
  useAuth: () => ({
    user: { id: 'user-1', organizationId: 'org-1', roles: ['ORG_ADMIN'] },
  }),
}));

describe('Settings - Team Invitation URL Flow (wdvf3abhz0)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });

    mockApiClient.get.mockReset();
    mockApiClient.post.mockReset();
    mockApiClient.put.mockReset();
    mockApiClient.delete.mockReset();

    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      writable: true,
      configurable: true,
    });

    mockApiClient.get.mockImplementation(async (url: string) => {
      if (url === '/api/users/profile') {
        return {
          success: true,
          data: {
            id: 'user-admin-1',
            firstName: 'Admin',
            lastName: 'User',
            email: 'admin@folkcare.example',
            organizationId: 'org-123',
            roles: ['ORG_ADMIN'],
          },
        };
      }
      if (url === '/api/organizations/org-123/users') {
        return {
          success: true,
          data: [
            {
              id: 'user-admin-1',
              firstName: 'Admin',
              lastName: 'User',
              email: 'admin@folkcare.example',
              roles: ['ORG_ADMIN'],
              status: 'ACTIVE',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        };
      }
      if (url === '/api/organizations/org-123/invitations') {
        return {
          success: true,
          data: [
            {
              id: 'inv-1',
              token: 'existing-token-abc123',
              email: 'pending@example.com',
              roles: ['SCHEDULER'],
              status: 'PENDING',
              expiresAt: '2026-12-31T00:00:00.000Z',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  const renderSettings = () =>
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <Settings />
        </QueryClientProvider>
      </MemoryRouter>
    );

  it('unwrap profile envelope, opens Team tab, generates invite URL without email prompt, and copies link', async () => {
    mockApiClient.post.mockResolvedValue({
      success: true,
      data: {
        id: 'inv-new',
        token: 'generated-secret-token-xyz789',
        email: 'newemployee@example.com',
        roles: ['SCHEDULER'],
        status: 'PENDING',
        expiresAt: '2026-12-31T00:00:00.000Z',
      },
    });

    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Wait for Team Members section and Pending Invitations
    expect(await screen.findByText('Team Members')).toBeDefined();
    expect(await screen.findByText('pending@example.com')).toBeDefined();

    // Click Copy Link on pending invitation and verify URL uses /accept-invite/:token
    const copyPendingBtn = screen.getByRole('button', { name: /Copy Link/i });
    fireEvent.click(copyPendingBtn);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/accept-invite/existing-token-abc123`
    );

    // Open Invite Member modal
    const inviteBtn = screen.getByRole('button', { name: /Invite Member/i });
    fireEvent.click(inviteBtn);

    // Verify button says "Generate Invite URL" and NOT "Send Invitation"
    expect(screen.getByRole('button', { name: /Generate Invite URL/i })).toBeDefined();
    expect(screen.queryByText(/Send Invitation/i)).toBeNull();
    expect(screen.queryByText(/An invitation email will be sent/i)).toBeNull();

    // Fill out form and submit
    fireEvent.change(screen.getByLabelText(/First Name/i), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByLabelText(/Last Name/i), { target: { value: 'Smith' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'newemployee@example.com' } });
    fireEvent.change(screen.getByLabelText(/Role/i), { target: { value: 'SCHEDULER' } });

    fireEvent.click(screen.getByRole('button', { name: /Generate Invite URL/i }));

    // Verify generated URL is displayed in modal
    const urlInput = await screen.findByLabelText('Generated invite URL');
    expect((urlInput as HTMLInputElement).value).toBe(
      `${window.location.origin}/accept-invite/generated-secret-token-xyz789`
    );

    await waitFor(() => {
      expect(mockApiClient.post).toHaveBeenCalledWith('/api/organizations/org-123/invitations', {
        email: 'newemployee@example.com',
        firstName: 'Jane',
        lastName: 'Smith',
        roles: ['SCHEDULER'],
      });
    });
  }, 30000);

  it('displays inline error in modal when inviting an existing email (409 Conflict)', async () => {
    mockApiClient.post.mockRejectedValue(
      new Error('User with this email already exists in the organization')
    );

    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Open Invite Member modal
    const inviteBtn = await screen.findByRole('button', { name: /Invite Member/i });
    fireEvent.click(inviteBtn);

    // Fill out form with existing user email
    fireEvent.change(screen.getByLabelText(/First Name/i), { target: { value: 'Mark' } });
    fireEvent.change(screen.getByLabelText(/Last Name/i), { target: { value: 'Jordan' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'markjsjordan@gmail.com' } });
    fireEvent.change(screen.getByLabelText(/Role/i), { target: { value: 'SCHEDULER' } });

    fireEvent.click(screen.getByRole('button', { name: /Generate Invite URL/i }));

    // Verify inline modal error message is displayed
    const errorElements = await screen.findAllByText(
      'User with this email already exists in the organization'
    );
    expect(errorElements.length).toBeGreaterThanOrEqual(1);

    // Ensure modal stays open so the user can correct the email
    expect(screen.getByRole('heading', { name: 'Invite Team Member' })).toBeDefined();
  });

  it('includes Registered Nurse (RN) as a selectable role in invite form', async () => {
    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Open Invite Member modal
    const inviteBtn = await screen.findByRole('button', { name: /Invite Member/i });
    fireEvent.click(inviteBtn);

    // Verify Registered Nurse (RN) option exists in the Role select
    const roleSelect = screen.getByLabelText(/Role/i);
    expect(roleSelect).toContainHTML('Registered Nurse (RN)');
    expect(screen.getByRole('option', { name: 'Registered Nurse (RN)' })).toHaveValue('NURSE_RN');
  });

  it('allows an admin to open edit modal, change team member info and role, and submit update', async () => {
    mockApiClient.put.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'user-admin-1',
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'jane.doe@folkcare.example',
        roles: ['COORDINATOR'],
        status: 'ACTIVE',
      },
    });

    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Verify member is listed
    await screen.findByText('Admin User');

    // Click Edit button for Admin User
    const editBtn = screen.getByRole('button', { name: /Edit Admin User/i });
    fireEvent.click(editBtn);

    // Verify Edit Team Member modal appears
    expect(screen.getByRole('heading', { name: 'Edit Team Member' })).toBeInTheDocument();

    // Verify pre-filled values
    const firstNameInput = screen.getByLabelText(/First Name/i);
    const lastNameInput = screen.getByLabelText(/Last Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);
    const roleSelect = screen.getByLabelText(/Role/i);

    expect(firstNameInput).toHaveValue('Admin');
    expect(lastNameInput).toHaveValue('User');
    expect(emailInput).toHaveValue('admin@folkcare.example');

    // Change fields
    fireEvent.change(firstNameInput, { target: { value: 'Jane' } });
    fireEvent.change(lastNameInput, { target: { value: 'Doe' } });
    fireEvent.change(emailInput, { target: { value: 'jane.doe@folkcare.example' } });
    fireEvent.change(roleSelect, { target: { value: 'COORDINATOR' } });

    // Submit form
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(mockApiClient.put).toHaveBeenCalledWith(
        '/api/organizations/org-123/users/user-admin-1',
        {
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane.doe@folkcare.example',
          roles: ['COORDINATOR'],
        }
      );
    });
  });

  it('renders team member row with responsive mobile layout (wdvf3abxbv)', async () => {
    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Verify member is listed
    await screen.findByText('Admin User');

    // Find the row containing the member name
    const memberName = screen.getByText('Admin User');
    const memberRow = memberName.closest('.divide-y > div');
    expect(memberRow).not.toBeNull();
    // Verify vertical stacking on mobile and row on desktop
    expect(memberRow?.className).toContain('flex-col');
    expect(memberRow?.className).toContain('md:flex-row');

    // Verify role badges wrap naturally
    const roleBadge = screen.getByText('Organization Administrator');
    const badgeContainer = roleBadge.parentElement;
    expect(badgeContainer?.className).toContain('flex-wrap');

    // Verify edit button is accessible and has shrink-0 to prevent being crushed on small screens
    const editBtn = screen.getByRole('button', { name: /Edit Admin User/i });
    expect(editBtn).toBeInTheDocument();
    expect(editBtn.className).toContain('shrink-0');
  });

  it('renders edit modal centered with relative positioning above backdrop (wdvf3abzpb)', async () => {
    renderSettings();

    // Switch to Team tab
    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);

    // Verify member is listed
    await screen.findByText('Admin User');

    // Click Edit button
    const editBtn = screen.getByRole('button', { name: /Edit Admin User/i });
    fireEvent.click(editBtn);

    // Verify modal heading is rendered
    const modalHeading = await screen.findByRole('heading', { name: 'Edit Team Member' });
    expect(modalHeading).toBeInTheDocument();

    // Verify the modal card has relative positioning to sit above the fixed backdrop
    const modalContent = modalHeading.closest('.relative.bg-white');
    expect(modalContent).not.toBeNull();
    expect(modalContent?.className).toContain('relative');
    expect(modalContent?.className).toContain('bg-white');
    expect(modalContent?.className).toContain('shadow-xl');

    // Verify the centering container uses flex centering and not broken sm:block table/span hacks
    const centeringContainer = modalContent?.parentElement;
    expect(centeringContainer?.className).toContain('flex');
    expect(centeringContainer?.className).toContain('items-center');
    expect(centeringContainer?.className).toContain('justify-center');
    expect(centeringContainer?.className).not.toContain('sm:block');

    // Verify backdrop exists as a sibling
    const backdrop = centeringContainer?.querySelector('.fixed.inset-0.bg-gray-500');
    expect(backdrop).not.toBeNull();

    // Verify close button works
    const closeBtn = screen.getByRole('button', { name: /Close modal/i });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Edit Team Member' })).not.toBeInTheDocument();
    });
  });

  it('mounts SectionAccessEditor in the edit member modal for ORG_ADMIN and hides it for BRANCH_ADMIN (wdvf3abzp9)', async () => {
    renderSettings();

    const teamTab = await screen.findByRole('tab', { name: /Team/i });
    fireEvent.click(teamTab);
    await screen.findByText('Admin User');

    fireEvent.click(screen.getByRole('button', { name: /Edit Admin User/i }));
    expect(await screen.findByTestId('section-access-editor')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    queryClient.clear();

    mockApiClient.get.mockImplementation(async (url: string) => {
      if (url === '/api/users/profile') {
        return {
          success: true,
          data: {
            id: 'user-branch-1',
            firstName: 'Branch',
            lastName: 'Admin',
            email: 'branch@folkcare.example',
            organizationId: 'org-123',
            roles: ['BRANCH_ADMIN'],
          },
        };
      }
      if (url === '/api/organizations/org-123/users') {
        return {
          success: true,
          data: [
            {
              id: 'user-admin-1',
              firstName: 'Admin',
              lastName: 'User',
              email: 'admin@folkcare.example',
              roles: ['COORDINATOR'],
              status: 'ACTIVE',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });

    const second = render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <Settings />
        </QueryClientProvider>
      </MemoryRouter>
    );
    const tabs = await second.findAllByRole('tab', { name: /Team/i });
    fireEvent.click(tabs[tabs.length - 1]);
    const editBtns = await second.findAllByRole('button', { name: /Edit Admin User/i });
    fireEvent.click(editBtns[editBtns.length - 1]);

    await second.findAllByRole('heading', { name: 'Edit Team Member' });
    expect(screen.queryByTestId('section-access-editor')).not.toBeInTheDocument();
  });
});

describe('Settings - Team Tab & Route Access Control (wdvf3ad5fr)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });
    mockApiClient.get.mockReset();
  });

  afterEach(() => {
    queryClient.clear();
  });

  it.each(['ORG_ADMIN', 'BRANCH_ADMIN', 'SUPER_ADMIN', 'ADMIN'])(
    'shows Team tab for admin role %s',
    async (role) => {
      mockApiClient.get.mockImplementation(async (url: string) => {
        if (url === '/api/users/profile') {
          return {
            success: true,
            data: { id: 'u-1', firstName: 'A', lastName: 'B', email: 'a@b.com', organizationId: 'org-1', roles: [role] },
          };
        }
        return { success: true, data: [] };
      });

      render(
        <MemoryRouter initialEntries={['/settings/team']}>
          <QueryClientProvider client={queryClient}>
            <Settings initialTab="team" />
          </QueryClientProvider>
        </MemoryRouter>
      );

      const teamTab = await screen.findByRole('tab', { name: /Team/i });
      expect(teamTab).toBeInTheDocument();
      expect(teamTab).toHaveAttribute('data-state', 'active');
    }
  );

  it.each(['COORDINATOR', 'NURSE_RN', 'SCHEDULER', 'BILLING', 'CAREGIVER', 'FAMILY'])(
    'hides Team tab and never fetches roster/invitations for non-admin role %s',
    async (role) => {
      mockApiClient.get.mockImplementation(async (url: string) => {
        if (url === '/api/users/profile') {
          return {
            success: true,
            data: { id: 'u-2', firstName: 'C', lastName: 'D', email: 'c@d.com', organizationId: 'org-1', roles: [role] },
          };
        }
        return { success: true, data: [] };
      });

      render(
        <MemoryRouter initialEntries={['/settings/team']}>
          <QueryClientProvider client={queryClient}>
            <Settings initialTab="team" />
          </QueryClientProvider>
        </MemoryRouter>
      );

      await screen.findByText(/Profile Information/i);
      expect(screen.queryByRole('tab', { name: /Team/i })).toBeNull();
      const calledUrls = mockApiClient.get.mock.calls.map((c) => c[0] as string);
      expect(calledUrls.some((u) => u.includes('/users') && u.includes('/organizations/'))).toBe(false);
      expect(calledUrls.some((u) => u.includes('/invitations'))).toBe(false);
    }
  );
});

describe('Settings - Team Members Header Layout (wdvf3adaue)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });

    mockApiClient.get.mockReset();
    mockApiClient.get.mockImplementation(async (url: string) => {
      if (url === '/api/users/profile') {
        return {
          success: true,
          data: {
            id: 'user-admin-1',
            firstName: 'Admin',
            lastName: 'User',
            email: 'admin@folkcare.example',
            organizationId: 'org-123',
            roles: ['ORG_ADMIN'],
          },
        };
      }
      if (url === '/api/organizations/org-123/users') {
        return { success: true, data: [] };
      }
      if (url === '/api/organizations/org-123/invitations') {
        return { success: true, data: [] };
      }
      return { success: true, data: [] };
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('renders Team Members header with non-overflowing flex layout and keeps Account/Preferences tabs working', async () => {
    render(
      <MemoryRouter initialEntries={['/settings/team']}>
        <QueryClientProvider client={queryClient}>
          <Settings initialTab="team" />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const heading = await screen.findByRole('heading', { name: 'Team Members' });
    expect(heading).toHaveClass('whitespace-nowrap');

    const titleWrapper = heading.parentElement;
    expect(titleWrapper).toHaveClass('min-w-0');

    const headerRow = titleWrapper?.parentElement;
    expect(headerRow).toHaveClass('flex', 'justify-between', 'gap-4', 'sm:flex-nowrap');

    const statusFilter = document.getElementById('team-status-filter') as HTMLSelectElement | null;
    expect(statusFilter).not.toBeNull();
    expect(statusFilter).toHaveClass('w-auto', 'shrink-0');
    expect(statusFilter).not.toHaveClass('w-full');

    const inviteButton = screen.getByRole('button', { name: /Invite Member/i });
    expect(inviteButton).toHaveClass('shrink-0', 'whitespace-nowrap');

    const actionInner = statusFilter?.parentElement;
    expect(actionInner).toHaveClass('shrink-0');
    expect(actionInner?.parentElement).toHaveClass('shrink-0');

    // Verify Account and Preferences tabs still render without regression
    fireEvent.click(screen.getByRole('tab', { name: /Account/i }));
    expect(await screen.findByRole('heading', { name: 'Change Password' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Preferences/i }));
    expect(await screen.findByRole('heading', { name: 'Preferences' })).toBeInTheDocument();
  });
});

describe('Settings - No-Role Team Member Handling (wdvf3aenay)', () => {
  let queryClient: QueryClient;

  const mockTeamMembers = [
    {
      id: 'user-admin-1',
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@folkcare.example',
      roles: ['ORG_ADMIN'],
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'user-no-role',
      firstName: 'Sam',
      lastName: 'Taylor',
      email: 'sam.taylor@folkcare.example',
      roles: [],
      status: 'ACTIVE',
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'user-nurse-rn',
      firstName: 'Pat',
      lastName: 'Morgan',
      email: 'pat.morgan@folkcare.example',
      roles: ['NURSE_RN'],
      status: 'ACTIVE',
      createdAt: '2026-01-04T00:00:00.000Z',
    },
    {
      id: 'user-family-1',
      firstName: 'Casey',
      lastName: 'Rivera',
      email: 'casey.rivera@folkcare.example',
      roles: ['FAMILY'],
      status: 'ACTIVE',
      createdAt: '2026-01-05T00:00:00.000Z',
    },
  ];

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });

    mockApiClient.get.mockReset();
    mockApiClient.post.mockReset();
    mockApiClient.put.mockReset();
    mockApiClient.delete.mockReset();

    mockApiClient.get.mockImplementation(async (url: string) => {
      if (url === '/api/users/profile') {
        return {
          success: true,
          data: {
            id: 'user-admin-1',
            firstName: 'Admin',
            lastName: 'User',
            email: 'admin@folkcare.example',
            organizationId: 'org-123',
            roles: ['ORG_ADMIN'],
          },
        };
      }
      if (url === '/api/organizations/org-123/users') {
        return {
          success: true,
          data: mockTeamMembers,
        };
      }
      if (url === '/api/organizations/org-123/invitations') {
        return {
          success: true,
          data: [],
        };
      }
      return { success: true, data: [] };
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  const renderTeamSettings = () =>
    render(
      <MemoryRouter initialEntries={['/settings/team']}>
        <QueryClientProvider client={queryClient}>
          <Settings initialTab="team" />
        </QueryClientProvider>
      </MemoryRouter>
    );

  it('displays "No role assigned" for roles: [], never "Scheduler", and formats NURSE_RN badge', async () => {
    renderTeamSettings();

    const samName = await screen.findByText('Sam Taylor');
    const samRow = samName.closest('.divide-y > div');
    expect(samRow).not.toBeNull();
    expect(samRow).toHaveTextContent('No role assigned');
    expect(samRow).not.toHaveTextContent('Scheduler');

    const patName = screen.getByText('Pat Morgan');
    const patRow = patName.closest('.divide-y > div');
    expect(patRow).not.toBeNull();
    expect(patRow).toHaveTextContent('Registered Nurse (RN)');
    expect(patRow).not.toHaveTextContent('NURSE_RN');

    expect(screen.queryByText('Scheduler')).toBeNull();
  });

  it('handles missing/undefined roles defensively without crashing or falling back to "Scheduler"', async () => {
    mockApiClient.get.mockImplementation(async (url: string) => {
      if (url === '/api/users/profile') {
        return {
          success: true,
          data: {
            id: 'user-admin-1',
            firstName: 'Admin',
            lastName: 'User',
            email: 'admin@folkcare.example',
            organizationId: 'org-123',
            roles: ['ORG_ADMIN'],
          },
        };
      }
      if (url === '/api/organizations/org-123/users') {
        return {
          success: true,
          data: [
            {
              id: 'user-missing-roles',
              firstName: 'Alex',
              lastName: 'Kim',
              email: 'alex.kim@folkcare.example',
              roles: undefined as unknown as string[],
              status: 'ACTIVE',
              createdAt: '2026-01-03T00:00:00.000Z',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });

    renderTeamSettings();

    const alexName = await screen.findByText('Alex Kim');
    const alexRow = alexName.closest('.divide-y > div');
    expect(alexRow).not.toBeNull();
    expect(alexRow).toHaveTextContent('No role assigned');
    expect(alexRow).not.toHaveTextContent('Scheduler');
  });

  it('keeps Role at "" for roles: [] in EditMemberModal, blocks save with "Please select a role", and submits chosen role once selected', async () => {
    mockApiClient.put.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'user-no-role',
        firstName: 'Samuel',
        lastName: 'Taylor',
        email: 'sam.taylor@folkcare.example',
        roles: ['COORDINATOR'],
        status: 'ACTIVE',
      },
    });

    renderTeamSettings();

    await screen.findByText('Sam Taylor');
    fireEvent.click(screen.getByRole('button', { name: /Edit Sam Taylor/i }));

    expect(await screen.findByRole('heading', { name: 'Edit Team Member' })).toBeInTheDocument();

    const roleSelect = screen.getByLabelText(/Role/i) as HTMLSelectElement;
    expect(roleSelect).toHaveValue('');
    expect(roleSelect.value).not.toBe('SCHEDULER');
    expect(screen.getByRole('option', { name: 'Select a role...' })).toHaveValue('');

    const statusNotice = screen.getByRole('status');
    expect(statusNotice).toHaveTextContent(/No role assigned/i);

    // Simulate admin editing profile name without touching Role
    fireEvent.change(screen.getByLabelText(/First Name/i), { target: { value: 'Samuel' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Please select a role');
    expect(mockApiClient.put).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Edit Team Member' })).toBeInTheDocument();

    // Choose an explicit role and save
    fireEvent.change(roleSelect, { target: { value: 'COORDINATOR' } });
    expect(roleSelect).toHaveValue('COORDINATOR');
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(mockApiClient.put).toHaveBeenCalledWith(
        '/api/organizations/org-123/users/user-no-role',
        {
          firstName: 'Samuel',
          lastName: 'Taylor',
          email: 'sam.taylor@folkcare.example',
          roles: ['COORDINATOR'],
        }
      );
    });
  });

  it('keeps Role at "" for uneditable roles: ["FAMILY"] without falling back to SCHEDULER and requires explicit role selection', async () => {
    mockApiClient.put.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'user-family-1',
        firstName: 'Casey',
        lastName: 'Rivera',
        email: 'casey.rivera@folkcare.example',
        roles: ['CAREGIVER'],
        status: 'ACTIVE',
      },
    });

    renderTeamSettings();

    await screen.findByText('Casey Rivera');
    fireEvent.click(screen.getByRole('button', { name: /Edit Casey Rivera/i }));

    expect(await screen.findByRole('heading', { name: 'Edit Team Member' })).toBeInTheDocument();

    const roleSelect = screen.getByLabelText(/Role/i) as HTMLSelectElement;
    expect(roleSelect).toHaveValue('');
    expect(roleSelect.value).not.toBe('SCHEDULER');

    const statusNotice = screen.getByRole('status');
    expect(statusNotice).toHaveTextContent(/Current role cannot be assigned in Team Settings/i);

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Please select a role');
    expect(mockApiClient.put).not.toHaveBeenCalled();

    fireEvent.change(roleSelect, { target: { value: 'CAREGIVER' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(mockApiClient.put).toHaveBeenCalledWith(
        '/api/organizations/org-123/users/user-family-1',
        {
          firstName: 'Casey',
          lastName: 'Rivera',
          email: 'casey.rivera@folkcare.example',
          roles: ['CAREGIVER'],
        }
      );
    });
  });

  it('prevents vertical overflow on the settings tab bar container (wdvf3aewyd)', async () => {
    renderTeamSettings();
    const tabList = await screen.findByRole('tablist');
    const wrapper = tabList.parentElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper?.className).toContain('overflow-x-auto');
    expect(wrapper?.className).toContain('overflow-y-hidden');
  });

  it('reserves a fixed action-column width on Team rows so ACTIVE badges align vertically (wdvf3aewyd)', async () => {
    renderTeamSettings();
    await screen.findByText('Casey Rivera');
    const actionContainers = screen.getAllByTestId('team-member-actions');
    expect(actionContainers.length).toBeGreaterThan(0);
    actionContainers.forEach((container) => {
      expect(container.className).toContain('w-[116px]');
      expect(container.className).toContain('shrink-0');
      expect(container.className).toContain('justify-end');
    });
  });
});
