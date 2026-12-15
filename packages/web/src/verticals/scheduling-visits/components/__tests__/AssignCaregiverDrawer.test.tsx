import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  AssignCaregiverDrawer,
  sortCaregiversForAssignment,
  type AssignableCaregiver,
} from '../AssignCaregiverDrawer';

const mockAssignCaregiver = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('../../hooks/useVisits', () => ({
  useVisitApi: () => ({
    assignCaregiver: mockAssignCaregiver,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const CAREGIVERS: AssignableCaregiver[] = [
  { id: 'cg-z', name: 'Zoe Adams', role: 'CNA', availableToday: true },
  { id: 'cg-a-unavail', name: 'Aaron Baker', role: 'HHA', availableToday: false },
  { id: 'cg-b', name: 'Bella Cruz', role: 'RN', availableToday: true },
  { id: 'cg-c-unavail', name: 'Carlos Diaz', role: 'CNA', availableToday: false },
];

const VISIT = {
  id: 'visit-123',
  clientName: 'Jane Doe',
  scheduledDate: '2026-06-15',
  startTime: '09:00',
  endTime: '11:00',
};

describe('AssignCaregiverDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssignCaregiver.mockResolvedValue({});
  });

  it('sorts caregivers available-today first, then alphabetically', () => {
    const sorted = sortCaregiversForAssignment(CAREGIVERS);
    expect(sorted.map((c) => c.name)).toEqual([
      'Bella Cruz',
      'Zoe Adams',
      'Aaron Baker',
      'Carlos Diaz',
    ]);
  });

  it('renders caregivers in sorted order and calls visitApi.assignCaregiver on selection', async () => {
    const onClose = vi.fn();
    const onAssigned = vi.fn();

    render(
      <AssignCaregiverDrawer
        open={true}
        visit={VISIT}
        caregivers={CAREGIVERS}
        onClose={onClose}
        onAssigned={onAssigned}
      />
    );

    const options = screen
      .getAllByRole('button')
      .filter((btn) => btn.getAttribute('data-testid')?.startsWith('assign-caregiver-option-'));

    expect(options.map((btn) => btn.getAttribute('data-caregiver-name'))).toEqual([
      'Bella Cruz',
      'Zoe Adams',
      'Aaron Baker',
      'Carlos Diaz',
    ]);

    fireEvent.click(screen.getByTestId('assign-caregiver-option-cg-b'));

    await waitFor(() => {
      expect(mockAssignCaregiver).toHaveBeenCalledWith('visit-123', 'cg-b', false);
    });
    expect(onAssigned).toHaveBeenCalledWith('visit-123', 'cg-b');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockToastSuccess).toHaveBeenCalledWith('Assigned Bella Cruz to Jane Doe');
  });

  it('closes on Escape key press', () => {
    const onClose = vi.fn();

    render(
      <AssignCaregiverDrawer
        open={true}
        visit={VISIT}
        caregivers={CAREGIVERS}
        onClose={onClose}
      />
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
