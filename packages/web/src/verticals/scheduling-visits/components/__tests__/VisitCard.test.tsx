import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { VisitCard } from '../VisitCard.js';
import type { Visit } from '../../types/index.js';

const BASE_VISIT: Visit = {
  id: 'visit-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientId: 'client-1',
  visitNumber: 'V-1001',
  visitType: 'REGULAR',
  serviceTypeId: 'svc-1',
  serviceTypeName: 'Personal Care',
  scheduledDate: '2026-12-10',
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:00',
  scheduledDuration: 120,
  timezone: 'America/Chicago',
  clientFirstName: 'Eleanor',
  clientLastName: 'Vance',
  address: {
    line1: '123 Oak St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  status: 'UNASSIGNED',
  isUrgent: false,
  isPriority: false,
  requiresSupervision: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('VisitCard continuity hint (wdvf3aec1x)', () => {
  it('renders subtle "Last: Maria G." chip on unassigned visit when lastCaregiverName is present', () => {
    const visit: Visit = {
      ...BASE_VISIT,
      lastCaregiverId: 'cg-maria',
      lastCaregiverName: 'Maria G.',
    };

    render(
      <MemoryRouter>
        <VisitCard visit={visit} />
      </MemoryRouter>
    );

    const chip = screen.getByTestId('last-caregiver-chip');
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveTextContent('Last: Maria G.');
    expect(chip).toHaveAttribute('aria-label', 'Last caregiver: Maria G.');
  });

  it('does not render chip when lastCaregiverName is absent', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={BASE_VISIT} />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('last-caregiver-chip')).not.toBeInTheDocument();
  });

  it('does not render chip when visit is already assigned', () => {
    const visit: Visit = {
      ...BASE_VISIT,
      status: 'ASSIGNED',
      assignedCaregiverId: 'cg-1',
      caregiverFirstName: 'Sarah',
      caregiverLastName: 'Connor',
      lastCaregiverId: 'cg-maria',
      lastCaregiverName: 'Maria G.',
    };

    render(
      <MemoryRouter>
        <VisitCard visit={visit} />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('last-caregiver-chip')).not.toBeInTheDocument();
  });

  it('invokes onLastCaregiverClick without triggering card onClick', () => {
    const onCardClick = vi.fn();
    const onLastCaregiverClick = vi.fn();
    const visit: Visit = {
      ...BASE_VISIT,
      lastCaregiverId: 'cg-maria',
      lastCaregiverName: 'Maria G.',
    };

    render(
      <MemoryRouter>
        <VisitCard
          visit={visit}
          onClick={onCardClick}
          onLastCaregiverClick={onLastCaregiverClick}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('last-caregiver-chip'));

    expect(onLastCaregiverClick).toHaveBeenCalledTimes(1);
    expect(onLastCaregiverClick).toHaveBeenCalledWith(visit, 'cg-maria');
    expect(onCardClick).not.toHaveBeenCalled();
  });
});
