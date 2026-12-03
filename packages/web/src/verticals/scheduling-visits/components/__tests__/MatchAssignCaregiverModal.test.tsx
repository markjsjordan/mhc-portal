import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MatchAssignCaregiverModal } from '../MatchAssignCaregiverModal.js';
import type { Visit } from '../../types/index.js';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockMutateAsync = vi.fn();
vi.mock('../../hooks/useVisits.js', () => ({
  useVisits: () => ({
    data: [
      {
        id: 'visit-other',
        assignedCaregiverId: 'cg-busy',
        status: 'SCHEDULED',
        scheduledDate: '2026-12-03',
        scheduledStartTime: '09:30',
        scheduledEndTime: '11:30',
      },
    ],
    isLoading: false,
  }),
  useAssignCaregiver: () => ({
    mutateAsync: mockMutateAsync,
  }),
}));

vi.mock('@/verticals/caregivers/hooks/useCaregivers.js', () => ({
  useCaregivers: () => ({
    data: {
      items: [
        {
          id: 'cg-avail',
          employeeNumber: 'EMP-001',
          firstName: 'Alice',
          lastName: 'Smith',
          email: 'alice@example.com',
          primaryPhone: { number: '555-0101', type: 'MOBILE', canReceiveSMS: true },
          role: 'CNA',
          status: 'ACTIVE',
          complianceStatus: 'COMPLIANT',
          employmentType: 'FULL_TIME',
          hireDate: new Date('2024-01-01'),
        },
        {
          id: 'cg-busy',
          employeeNumber: 'EMP-002',
          firstName: 'Bob',
          lastName: 'Jones',
          email: 'bob@example.com',
          primaryPhone: { number: '555-0102', type: 'MOBILE', canReceiveSMS: true },
          role: 'HHA',
          status: 'ACTIVE',
          complianceStatus: 'COMPLIANT',
          employmentType: 'PART_TIME',
          hireDate: new Date('2024-02-01'),
        },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}));

const baseVisit = {
  id: 'visit-1',
  clientId: 'client-1',
  status: 'UNASSIGNED',
  scheduledDate: '2026-12-03',
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:00',
  serviceTypeName: 'Personal Care',
} as Visit;

describe('MatchAssignCaregiverModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows available caregivers by default and hides conflicting caregivers until toggled', () => {
    render(
      <MemoryRouter>
        <MatchAssignCaregiverModal
          visit={baseVisit}
          clientName="Jane Doe"
          isOpen={true}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Match & Assign Caregiver')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument();

    // Uncheck "Available only" to show conflicting caregivers
    fireEvent.click(screen.getByLabelText('Available only'));
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText('Schedule Conflict')).toBeInTheDocument();
  });

  it('assigns a caregiver and calls onAssigned and onClose', async () => {
    const onClose = vi.fn();
    const onAssigned = vi.fn();
    const updatedVisit = { ...baseVisit, assignedCaregiverId: 'cg-avail', status: 'SCHEDULED' } as Visit;
    mockMutateAsync.mockResolvedValueOnce(updatedVisit);

    render(
      <MemoryRouter>
        <MatchAssignCaregiverModal
          visit={baseVisit}
          clientName="Jane Doe"
          isOpen={true}
          onClose={onClose}
          onAssigned={onAssigned}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-1',
        caregiverId: 'cg-avail',
        checkConflicts: true,
      });
    });

    expect(onAssigned).toHaveBeenCalledWith(updatedVisit);
    expect(onClose).toHaveBeenCalled();
  });
});
