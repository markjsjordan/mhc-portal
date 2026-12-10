import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { VisitCard } from '../VisitCard';
import type { Visit } from '../../types';

const BASE_VISIT: Visit = {
  id: 'visit-1',
  visitNumber: 'VST-001',
  organizationId: 'org-1',
  clientId: 'client-1',
  clientFirstName: 'Jane',
  clientLastName: 'Doe',
  serviceTypeId: 'svc-1',
  serviceTypeName: 'Personal Care',
  visitType: 'REGULAR',
  scheduledDate: '2026-06-15',
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:00',
  scheduledDuration: 120,
  status: 'SCHEDULED',
  address: {
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
  },
  isEvvRequired: true,
  isUrgent: false,
  isPriority: false,
  createdAt: new Date('2026-06-01T00:00:00Z'),
  updatedAt: new Date('2026-06-01T00:00:00Z'),
};

describe('VisitCard', () => {
  it('shows Assign Caregiver button when visit is unassigned and fires onAssignCaregiver', () => {
    const onAssignCaregiver = vi.fn();
    const onClick = vi.fn();

    render(
      <MemoryRouter>
        <VisitCard
          visit={BASE_VISIT}
          onClick={onClick}
          onAssignCaregiver={onAssignCaregiver}
        />
      </MemoryRouter>
    );

    const assignBtn = screen.getByTestId('assign-caregiver-btn');
    expect(assignBtn).toBeInTheDocument();
    expect(assignBtn).toHaveTextContent('Assign Caregiver');

    fireEvent.click(assignBtn);
    expect(onAssignCaregiver).toHaveBeenCalledTimes(1);
    expect(onAssignCaregiver).toHaveBeenCalledWith(BASE_VISIT);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('hides Assign Caregiver button when visit is assigned', () => {
    const assignedVisit: Visit = {
      ...BASE_VISIT,
      status: 'ASSIGNED',
      assignedCaregiverId: 'cg-1',
      caregiverFirstName: 'Maria',
      caregiverLastName: 'Garcia',
    };

    render(
      <MemoryRouter>
        <VisitCard visit={assignedVisit} />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('assign-caregiver-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('visit-caregiver-status')).toHaveTextContent('Maria Garcia');
  });
});
