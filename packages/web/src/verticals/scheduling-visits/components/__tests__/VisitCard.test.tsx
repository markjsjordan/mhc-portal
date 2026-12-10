import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { VisitCard } from '../VisitCard';
import type { Visit } from '../../types';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

const baseVisit: Visit = {
  id: 'visit-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientId: 'client-1',
  visitNumber: 'VIS-001',
  visitType: 'REGULAR',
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

describe('VisitCard placeholder caregiver flagging (wdvf3aec1t)', () => {
  it('renders red "Invalid record" badge when assignedCaregiverName is "Care Giver"', () => {
    render(<VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Care Giver' }} />);

    const badge = screen.getByTestId('invalid-caregiver-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Invalid record');
    expect(badge.className).toContain('bg-red-100');
  });

  it('renders "Invalid record" badge for case-insensitive placeholder variants', () => {
    for (const placeholder of ['caregiver', 'Caregiver Name', 'CARE GIVER', 'caregiver name']) {
      const { unmount } = render(
        <VisitCard visit={{ ...baseVisit, assignedCaregiverName: placeholder }} />
      );
      expect(screen.getByTestId('invalid-caregiver-badge')).toHaveTextContent('Invalid record');
      unmount();
    }
  });

  it('renders "Invalid record" badge in compact mode for placeholder caregiver', () => {
    render(<VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Care Giver' }} compact />);

    const badge = screen.getByTestId('invalid-caregiver-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Invalid record');
  });

  it('does not render "Invalid record" badge for a valid caregiver name', () => {
    render(<VisitCard visit={{ ...baseVisit, assignedCaregiverName: 'Jane Doe' }} />);

    expect(screen.queryByTestId('invalid-caregiver-badge')).not.toBeInTheDocument();
  });
});

describe('VisitCard focus-visible ring and non-colour border encoding (wdvf3aec20)', () => {
  it('renders dashed amber 2px border and focus-visible ring when unassigned', () => {
    render(
      <VisitCard
        visit={{ ...baseVisit, assignedCaregiverId: undefined, assignedCaregiverName: undefined }}
      />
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
    render(<VisitCard visit={baseVisit} />);

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-solid');
    expect(card.className).toContain('border-[#2F9E44]');
    expect(card.className).toContain('bg-[#D3F9D8]');
  });

  it('renders dotted gray 2px border when cancelled', () => {
    render(<VisitCard visit={{ ...baseVisit, status: 'CANCELLED' }} />);

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-dotted');
    expect(card.className).toContain('border-[#868E96]');
    expect(card.className).toContain('bg-[#F1F3F5]');
  });

  it('renders solid purple 2px border when visit needs review', () => {
    render(<VisitCard visit={{ ...baseVisit, requiresSupervision: true }} />);

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-solid');
    expect(card.className).toContain('border-[#7048E8]');
    expect(card.className).toContain('bg-[#EDE9FE]');
  });

  it('applies dashed amber border and focus-visible ring in compact mode when unassigned', () => {
    render(
      <VisitCard
        compact
        visit={{ ...baseVisit, assignedCaregiverId: undefined, assignedCaregiverName: undefined }}
      />
    );

    const card = screen.getByTestId('visit-card');
    expect(card.className).toContain('border-dashed');
    expect(card.className).toContain('border-[#E67700]');
    expect(card.className).toContain('focus-visible:outline-[#3B5BDB]');
  });
});
