import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditVisitModal } from '../EditVisitModal';
import { formatCaregiverOptionLabel } from '../../utils/caregiverOptionLabel';
import type { Visit } from '../../types';

// Mock sonner
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock API client & hooks
const mockGet = vi.fn();
const mockMutateAsync = vi.fn();
const mockCheckConflicts = vi.fn();

vi.mock('@/core/hooks', () => ({
  useApiClient: () => ({
    get: mockGet,
  }),
}));

vi.mock('../../hooks/useVisits', () => ({
  useVisitApi: () => ({
    checkConflicts: mockCheckConflicts,
  }),
  useUpdateVisit: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
}));

const mockVisit: Visit = {
  id: 'visit-123',
  clientId: 'client-456',
  clientName: 'Margaret Thompson',
  scheduledDate: '2026-10-25',
  scheduledStartTime: '18:10',
  scheduledEndTime: '21:10',
  scheduledDuration: 180,
  visitType: 'CONCIERGE',
  serviceTypeId: 'svc-respite',
  serviceTypeName: 'Respite Care',
  status: 'SCHEDULED',
  assignedCaregiverId: 'cg-789',
  assignedCaregiverName: 'Sarah Jenkins',
  internalNotes: 'Patient requires transfer assistance.',
};

describe('EditVisitModal', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    mockGet.mockResolvedValue([
      { id: 'cg-789', first_name: 'Sarah', last_name: 'Jenkins', status: 'ACTIVE' },
      { id: 'cg-999', first_name: 'Alex', last_name: 'Rivera', status: 'ACTIVE' },
    ]);

    mockCheckConflicts.mockResolvedValue({
      hasConflicts: false,
      conflicts: [],
    });
  });

  const renderModal = (props: Partial<React.ComponentProps<typeof EditVisitModal>> = {}) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <EditVisitModal
          visit={mockVisit}
          isOpen={true}
          onClose={vi.fn()}
          {...props}
        />
      </QueryClientProvider>
    );
  };

  it('renders modal with initial visit data pre-populated', () => {
    renderModal();

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Edit Scheduled Visit')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-10-25')).toBeInTheDocument();
    expect(screen.getByDisplayValue('18:10')).toBeInTheDocument();
    expect(screen.getByDisplayValue('180 minutes (3 hr)')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Patient requires transfer assistance.')).toBeInTheDocument();
  });

  it('calculates end time dynamically when duration changes', async () => {
    renderModal();

    // Initial end time is 21:10 (18:10 + 180 mins)
    expect(screen.getByText('21:10')).toBeInTheDocument();

    const durationSelect = screen.getByLabelText(/Duration/i);
    fireEvent.click(durationSelect);
    const option = await screen.findByRole('option', { name: /^60 minutes/i });
    fireEvent.click(option);

    // New calculated end time should be 19:10 (18:10 + 60 mins)
    expect(screen.getByText('19:10')).toBeInTheDocument();
  });

  it('submits updated payload and calls onSaved callback', async () => {
    const handleSaved = vi.fn();
    const handleClose = vi.fn();
    mockMutateAsync.mockResolvedValueOnce({
      ...mockVisit,
      scheduledDate: '2026-10-26',
      scheduledStartTime: '09:00',
      scheduledDuration: 120,
    });

    renderModal({ onSaved: handleSaved, onClose: handleClose });

    const dateInput = screen.getByLabelText(/Scheduled Date/i);
    fireEvent.change(dateInput, { target: { value: '2026-10-26' } });

    const startInput = screen.getByLabelText(/Start Time/i);
    fireEvent.change(startInput, { target: { value: '09:00' } });

    const durationSelect = screen.getByLabelText(/Duration/i);
    fireEvent.click(durationSelect);
    const option = await screen.findByRole('option', { name: /120 minutes/i });
    fireEvent.click(option);

    const saveButton = screen.getByTestId('save-visit-button');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-123',
        data: expect.objectContaining({
          scheduledDate: '2026-10-26',
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
          duration: 120,
          visitType: 'CONCIERGE',
        }),
      });
      expect(handleSaved).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('allows changing visit type and submits canonical enum ID', async () => {
    const handleSaved = vi.fn();
    mockMutateAsync.mockResolvedValueOnce({
      ...mockVisit,
      visitType: 'NURSING',
    });

    renderModal({ onSaved: handleSaved });

    const visitTypeSelect = screen.getByLabelText(/Visit Type/i);
    fireEvent.click(visitTypeSelect);
    const nursingOption = await screen.findByRole('option', { name: /Nurse Visit/i });
    fireEvent.click(nursingOption);

    const saveButton = screen.getByTestId('save-visit-button');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-123',
        data: expect.objectContaining({
          visitType: 'NURSING',
        }),
      });
    });
  });

  it('displays locked compliance alert and disables saving when visit is COMPLETED', () => {
    const completedVisit: Visit = {
      ...mockVisit,
      status: 'COMPLETED',
    };

    renderModal({ visit: completedVisit });

    expect(screen.getByTestId('edit-locked-banner')).toBeInTheDocument();
    expect(screen.getByText(/Visit Record Locked/i)).toBeInTheDocument();
    expect(screen.getByText(/clinical and audit integrity/i)).toBeInTheDocument();
    expect(screen.queryByText(/EVV/i)).not.toBeInTheDocument();

    const saveButton = screen.getByTestId('save-visit-button');
    expect(saveButton).toBeDisabled();
  });

  it('displays locked compliance alert when visit has EVV actualStartTime recorded', () => {
    const clockedInVisit: Visit = {
      ...mockVisit,
      status: 'IN_PROGRESS',
      actualStartTime: '2026-10-25T18:12:00Z',
    };

    renderModal({ visit: clockedInVisit });

    expect(screen.getByTestId('edit-locked-banner')).toBeInTheDocument();
    const saveButton = screen.getByTestId('save-visit-button');
    expect(saveButton).toBeDisabled();
  });

  it('calls onClose when close button is clicked', () => {
    const handleClose = vi.fn();
    renderModal({ onClose: handleClose });

    const closeBtn = screen.getByLabelText('Close dialog');
    fireEvent.click(closeBtn);

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('shows warning alert when a scheduling conflict is detected for caregiver', async () => {
    mockCheckConflicts.mockResolvedValueOnce({
      hasConflicts: true,
      conflicts: [
        {
          id: 'conflict-1',
          scheduled_start_time: '18:00',
          scheduled_end_time: '20:00',
        },
      ],
    });

    renderModal();

    await waitFor(() => {
      expect(screen.getByTestId('conflict-warning')).toBeInTheDocument();
      expect(screen.getByText(/Scheduling Conflict Detected/i)).toBeInTheDocument();
    });
  });

  it('enforces minimum 44px tap targets for mobile accessibility', () => {
    renderModal();

    const closeBtn = screen.getByLabelText('Close dialog');
    expect(closeBtn.className).toContain('min-h-[44px]');

    const dateInput = screen.getByLabelText(/Scheduled Date/i);
    expect(dateInput.className).toContain('min-h-[44px]');

    const saveBtn = screen.getByTestId('save-visit-button');
    expect(saveBtn.className).toContain('min-h-[44px]');
  });

  it('loads existing visit tasks, preserves read-only completed tasks, and submits trimmed tasks', async () => {
    const visitWithTasks: Visit = {
      ...mockVisit,
      tasks: [
        { id: 't-1', name: 'Morning vitals', status: 'COMPLETED', sortOrder: 0 },
        { id: 't-2', name: 'Prepare lunch', status: 'SCHEDULED', sortOrder: 1 },
      ],
    };

    mockMutateAsync.mockResolvedValueOnce(visitWithTasks);
    renderModal({ visit: visitWithTasks });

    expect(screen.getByTestId('visit-task-readonly-0')).toHaveTextContent('Morning vitals');
    expect(screen.getByDisplayValue('Prepare lunch')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+ Add another/i }));
    const newTaskInput = screen.getByLabelText('Visit task 3');
    fireEvent.change(newTaskInput, { target: { value: '  Evening walk  ' } });

    fireEvent.click(screen.getByTestId('save-visit-button'));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-123',
        data: expect.objectContaining({
          tasks: [
            { id: 't-1', name: 'Morning vitals', status: 'COMPLETED', sortOrder: 0 },
            { id: 't-2', name: 'Prepare lunch', status: 'SCHEDULED', sortOrder: 1 },
            { name: 'Evening walk', sortOrder: 2 },
          ],
        }),
      });
    });
  });

  describe('formatCaregiverOptionLabel', () => {
    it('formats label with camelCase firstName and lastName', () => {
      const label = formatCaregiverOptionLabel({
        id: 'cg-1',
        firstName: 'Maria',
        lastName: 'Santos',
        status: 'ACTIVE',
      });
      expect(label).toBe('Maria Santos (ACTIVE)');
    });

    it('formats label with snake_case first_name and last_name', () => {
      const label = formatCaregiverOptionLabel({
        id: 'cg-2',
        first_name: 'David',
        last_name: 'Kim',
        status: 'ACTIVE',
      });
      expect(label).toBe('David Kim (ACTIVE)');
    });

    it('formats label when caregiver name field is provided without status', () => {
      const label = formatCaregiverOptionLabel({
        id: 'cg-3',
        name: 'Carlos Mendez',
      });
      expect(label).toBe('Carlos Mendez');
    });

    it('handles camelCase firstName and lastName without status', () => {
      const label = formatCaregiverOptionLabel({
        id: 'cg-4',
        firstName: 'Alice',
        lastName: 'Walker',
      });
      expect(label).toBe('Alice Walker');
    });

    it('falls back to Caregiver with status or id when name fields are missing', () => {
      expect(formatCaregiverOptionLabel({ id: 'cg-12345678-abcd', status: 'ACTIVE' })).toBe('Caregiver (ACTIVE)');
      expect(formatCaregiverOptionLabel({ id: 'cg-12345678-abcd' })).toBe('Caregiver cg-12345');
    });
  });

  describe('availability-aware caregiver assignment', () => {
    it('fetches availability range, annotates options, and sorts Available caregivers to the top', async () => {
      mockGet.mockImplementation(async (url: string) => {
        if (url.startsWith('/api/caregivers')) {
          return [
            { id: 'cg-789', first_name: 'Sarah', last_name: 'Jenkins', status: 'ACTIVE' },
            { id: 'cg-999', first_name: 'Alex', last_name: 'Rivera', status: 'ACTIVE' },
            { id: 'cg-555', first_name: 'Jordan', last_name: 'Lee', status: 'ACTIVE' },
          ];
        }
        if (url.startsWith('/api/visits/caregivers/availability/range')) {
          return {
            data: [
              { caregiverId: 'cg-789', isOnPto: true },
              {
                caregiverId: 'cg-999',
                days: [{ date: '2026-10-25', windows: [{ startTime: '08:00', endTime: '22:00' }] }],
                remainingWeeklyHours: 12,
              },
              {
                caregiverId: 'cg-555',
                days: [{ date: '2026-10-25', windows: [{ startTime: '08:00', endTime: '12:00' }] }],
              },
            ],
          };
        }
        return [];
      });

      renderModal();

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledWith(
          '/api/visits/caregivers/availability/range?startDate=2026-10-25&endDate=2026-10-25'
        );
      });

      // Sarah (cg-789) is pre-selected and On PTO -> inline warning should show
      await waitFor(() => {
        expect(screen.getByTestId('availability-warning')).toBeInTheDocument();
        expect(screen.getByText(/Caregiver is On PTO/i)).toBeInTheDocument();
      });

      // Open caregiver dropdown and verify annotations + sort order (Alex Available before Jordan Outside Availability before Sarah On PTO)
      const caregiverSelect = screen.getByLabelText(/Assigned Caregiver/i);
      fireEvent.click(caregiverSelect);

      const options = await screen.findAllByRole('option');
      const labels = options.map((opt) => opt.textContent);
      expect(labels).toEqual([
        '-- Unassigned --',
        'Alex Rivera (ACTIVE) — Available',
        'Jordan Lee (ACTIVE) — Outside Availability',
        'Sarah Jenkins (ACTIVE) — On PTO',
      ]);
    });

    it('shows inline overtime risk warning while still allowing override save', async () => {
      mockGet.mockImplementation(async (url: string) => {
        if (url.startsWith('/api/caregivers')) {
          return [
            { id: 'cg-789', first_name: 'Sarah', last_name: 'Jenkins', status: 'ACTIVE' },
          ];
        }
        if (url.startsWith('/api/visits/caregivers/availability/range')) {
          return {
            data: [
              {
                caregiverId: 'cg-789',
                days: [{ date: '2026-10-25', windows: [{ startTime: '08:00', endTime: '22:00' }] }],
                weeklyScheduledHours: 39,
                maxWeeklyHours: 40,
              },
            ],
          };
        }
        return [];
      });

      mockMutateAsync.mockResolvedValueOnce(mockVisit);
      renderModal();

      await waitFor(() => {
        expect(screen.getByTestId('availability-warning')).toBeInTheDocument();
        expect(screen.getByText(/Overtime Risk Detected/i)).toBeInTheDocument();
      });

      const saveBtn = screen.getByTestId('save-visit-button');
      expect(saveBtn).not.toBeDisabled();
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(mockMutateAsync).toHaveBeenCalledTimes(1);
      });
    });

    it('falls back gracefully when availability range endpoint fails', async () => {
      mockGet.mockImplementation(async (url: string) => {
        if (url.startsWith('/api/caregivers')) {
          return [
            { id: 'cg-789', first_name: 'Sarah', last_name: 'Jenkins', status: 'ACTIVE' },
          ];
        }
        if (url.startsWith('/api/visits/caregivers/availability/range')) {
          throw new Error('Availability service unavailable');
        }
        return [];
      });

      renderModal();

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledWith(
          '/api/visits/caregivers/availability/range?startDate=2026-10-25&endDate=2026-10-25'
        );
      });

      // Dropdown still works without crashing and no availability warning is shown
      expect(screen.queryByTestId('availability-warning')).not.toBeInTheDocument();
      const caregiverSelect = screen.getByLabelText(/Assigned Caregiver/i);
      await waitFor(() => {
        expect(caregiverSelect).not.toBeDisabled();
      });
      fireEvent.click(caregiverSelect);
      expect(await screen.findByRole('option', { name: 'Sarah Jenkins (ACTIVE)' })).toBeInTheDocument();
    });
  });
});
