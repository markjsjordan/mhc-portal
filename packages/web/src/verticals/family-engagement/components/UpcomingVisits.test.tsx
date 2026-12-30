import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { VisitSummary } from '@folkcare/family-engagement';
import { UpcomingVisits } from './UpcomingVisits.js';

function makeVisit(overrides: Partial<VisitSummary> = {}): VisitSummary {
  return {
    id: 'visit-1',
    clientId: 'client-1',
    caregiverId: 'caregiver-1',
    caregiverName: 'Jane Doe',
    scheduledStartTime: new Date('2026-12-31T10:00:00.000Z'),
    scheduledEndTime: new Date('2026-12-31T12:00:00.000Z'),
    status: 'SCHEDULED',
    ...overrides,
  } as VisitSummary;
}

describe('UpcomingVisits', () => {
  it('renders Unassigned and neutral User icon avatar when caregiverName is empty', () => {
    render(<UpcomingVisits visits={[makeVisit({ id: 'v-empty', caregiverName: '' })]} />);

    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getByTestId('unassigned-caregiver-avatar')).toBeInTheDocument();
    expect(screen.queryByText('Assigned Caregiver')).not.toBeInTheDocument();
    expect(screen.queryByText('U')).not.toBeInTheDocument();
  });

  it('renders Unassigned and neutral User icon avatar when caregiverName is whitespace', () => {
    render(<UpcomingVisits visits={[makeVisit({ id: 'v-space', caregiverName: '   ' })]} />);

    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getByTestId('unassigned-caregiver-avatar')).toBeInTheDocument();
    expect(screen.queryByText('Assigned Caregiver')).not.toBeInTheDocument();
  });

  it('renders caregiver name and initial when assigned', () => {
    render(<UpcomingVisits visits={[makeVisit({ id: 'v-assigned', caregiverName: 'maria' })]} />);

    expect(screen.getByText('maria')).toBeInTheDocument();
    expect(screen.getByText('M')).toBeInTheDocument();
    expect(screen.queryByTestId('unassigned-caregiver-avatar')).not.toBeInTheDocument();
  });
});
