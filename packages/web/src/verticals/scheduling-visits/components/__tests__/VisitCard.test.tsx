import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { VisitCard } from '../VisitCard';
import type { Visit } from '../../types';

const baseVisit: Visit = {
  id: 'visit-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientId: 'client-1',
  visitNumber: 'VIS-001',
  visitType: 'HOME_CARE',
  serviceTypeId: 'st-1',
  serviceTypeName: 'Personal Care',
  scheduledDate: '2026-10-18',
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:00',
  scheduledDuration: 120,
  timezone: 'America/Chicago',
  assignedCaregiverId: 'cg-1',
  assignedCaregiverName: 'Jane Doe',
  clientFirstName: 'Eleanor',
  clientLastName: 'Vance',
  address: {
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  status: 'SCHEDULED',
  isUrgent: false,
  isPriority: false,
  requiresSupervision: false,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

const BASE_VISIT: Visit = {
  id: 'visit-1',
  visitNumber: 'VST-001',
  organizationId: 'org-1',
  clientId: 'client-1',
  clientFirstName: 'Jane',
  clientLastName: 'Doe',
  serviceTypeId: 'svc-1',
  serviceTypeName: 'Personal Care',
  visitType: 'HOME_CARE',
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

const UNASSIGNED_VISIT: Visit = {
  id: 'visit-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientId: 'client-1',
  visitNumber: 'V-1001',
  visitType: 'HOME_CARE',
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

describe('VisitCard placeholder caregiver flagging (wdvf3aec1t)', () => {
  it('renders red "Invalid record" badge when assignedCaregiverName is "Care Giver"', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Care Giver' }} />
      </MemoryRouter>
    );

    const badge = screen.getByTestId('invalid-caregiver-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Invalid record');
    expect(badge.className).toContain('bg-red-100');
  });

  it('renders "Invalid record" badge for case-insensitive placeholder variants', () => {
    for (const placeholder of ['caregiver', 'Caregiver Name', 'CARE GIVER', 'caregiver name']) {
      const { unmount } = render(
        <MemoryRouter>
          <VisitCard visit={{ ...baseVisit, assignedCaregiverName: placeholder }} />
        </MemoryRouter>
      );
      expect(screen.getByTestId('invalid-caregiver-badge')).toHaveTextContent('Invalid record');
      unmount();
    }
  });

  it('renders "Invalid record" badge in compact mode for placeholder caregiver', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Care Giver' }} compact />
      </MemoryRouter>
    );

    const badge = screen.getByTestId('invalid-caregiver-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Invalid record');
  });

  it('does not render "Invalid record" badge for a valid caregiver name', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Jane Doe' }} />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('invalid-caregiver-badge')).not.toBeInTheDocument();
  });

  it('uses title-case "Caregiver" label and never "CAREGIVER" or "Care Giver" (wdvf3aec1z)', () => {
    const { container } = render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, assignedCaregiverName: undefined }} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('visit-caregiver-status')).toHaveTextContent('Caregiver Assigned');
    expect(container.textContent).not.toContain('CAREGIVER');
    expect(container.textContent).not.toContain('Care Giver');
  });
});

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

describe('VisitCard continuity hint (wdvf3aec1x)', () => {
  it('renders subtle "Last: Maria G." chip on unassigned visit when lastCaregiverName is present', () => {
    const visit: Visit = {
      ...UNASSIGNED_VISIT,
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
    expect(chip.className).toContain('max-w-[220px]');
  });

  it('does not render chip when lastCaregiverName is absent', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={UNASSIGNED_VISIT} />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('last-caregiver-chip')).not.toBeInTheDocument();
  });

  it('does not render chip when visit is already assigned', () => {
    const visit: Visit = {
      ...UNASSIGNED_VISIT,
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
      ...UNASSIGNED_VISIT,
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

describe('VisitCard focus-visible ring and non-colour border encoding (wdvf3aec20)', () => {
  it('renders dashed amber 2px border and focus-visible ring when unassigned', () => {
    render(
      <MemoryRouter>
        <VisitCard
          visit={{ ...baseVisit, assignedCaregiverId: undefined, assignedCaregiverName: undefined }}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-dashed');
    expect(card.className).toContain('border-[#E67700]');
    expect(card.className).toContain('bg-[#FFF3BF]');
    expect(card.className).toContain('focus-visible:outline-[#3B5BDB]');
    expect(card.className).toContain('focus-visible:outline-offset-2');
  });

  it('renders solid green 2px border when assigned', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={baseVisit} />
      </MemoryRouter>
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-solid');
    expect(card.className).toContain('border-[#2F9E44]');
    expect(card.className).toContain('bg-[#D3F9D8]');
  });

  it('renders dotted gray 2px border when cancelled', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, status: 'CANCELLED' }} />
      </MemoryRouter>
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-dotted');
    expect(card.className).toContain('border-[#868E96]');
    expect(card.className).toContain('bg-[#F1F3F5]');
  });

  it('renders solid purple 2px border when visit needs review', () => {
    render(
      <MemoryRouter>
        <VisitCard visit={{ ...baseVisit, requiresSupervision: true }} />
      </MemoryRouter>
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-solid');
    expect(card.className).toContain('border-[#7048E8]');
    expect(card.className).toContain('bg-[#EDE9FE]');
  });

  it('applies dashed amber border and focus-visible ring in compact mode when unassigned', () => {
    render(
      <MemoryRouter>
        <VisitCard
          compact
          visit={{ ...baseVisit, assignedCaregiverId: undefined, assignedCaregiverName: undefined }}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-dashed');
    expect(card.className).toContain('border-[#E67700]');
    expect(card.className).toContain('focus-visible:outline-[#3B5BDB]');
  });
});
