import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VisitCard } from '../VisitCard';
import type { VisitSummary } from '@folkcare/family-engagement';

const makeVisit = (overrides: Partial<VisitSummary> = {}): VisitSummary => ({
  id: 'summary-1' as VisitSummary['id'],
  visitId: 'visit-1' as VisitSummary['visitId'],
  clientId: 'client-1' as VisitSummary['clientId'],
  caregiverId: 'cg-1' as VisitSummary['caregiverId'],
  caregiverName: 'Maria Lopez',
  scheduledStartTime: '2026-12-18T14:00:00.000Z' as VisitSummary['scheduledStartTime'],
  scheduledEndTime: '2026-12-18T16:00:00.000Z' as VisitSummary['scheduledEndTime'],
  tasksCompleted: [],
  status: 'SCHEDULED',
  visibleToFamily: true,
  viewedByFamily: false,
  organizationId: 'org-1' as VisitSummary['organizationId'],
  createdAt: '2026-12-18T10:00:00.000Z' as VisitSummary['createdAt'],
  updatedAt: '2026-12-18T10:00:00.000Z' as VisitSummary['updatedAt'],
  ...overrides,
});

describe('Family VisitCard', () => {
  it('renders familyNotes inside Visit Summary panel even when visit is not COMPLETED', () => {
    render(
      <VisitCard
        visit={makeVisit({
          status: 'IN_PROGRESS',
          familyNotes: [
            {
              id: 'note-1' as VisitSummary['id'],
              noteType: 'GENERAL',
              noteText: 'Enjoyed afternoon walk and hydrated well.',
              authorName: 'Maria Lopez',
              createdAt: '2026-12-18T15:00:00.000Z',
            },
          ],
        })}
      />
    );

    const summaryPanel = screen.getByTestId('family-visit-summary-notes');
    expect(summaryPanel).toHaveTextContent('Visit Summary');
    expect(summaryPanel).toHaveTextContent('Enjoyed afternoon walk and hydrated well.');
    expect(summaryPanel).toHaveTextContent('Maria Lopez');
  });

  it('falls back to visitNotes when familyNotes is empty', () => {
    render(
      <VisitCard
        visit={makeVisit({
          status: 'COMPLETED',
          visitNotes: 'Completed all morning care tasks.',
        })}
      />
    );

    const summaryPanel = screen.getByTestId('family-visit-summary-notes');
    expect(summaryPanel).toHaveTextContent('Completed all morning care tasks.');
  });

  it('handles all status mappings and missing caregiverName safely without crashing', () => {
    const statuses: VisitSummary['status'][] = [
      'UNASSIGNED',
      'SCHEDULED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED',
      'NO_SHOW',
    ];

    for (const status of statuses) {
      const { unmount } = render(
        <VisitCard
          visit={makeVisit({
            status,
            caregiverName: '',
          })}
        />
      );
      expect(screen.getByText('Unassigned')).toBeInTheDocument();
      expect(screen.queryByText('Assigned Caregiver')).not.toBeInTheDocument();
      expect(screen.getByTestId('unassigned-caregiver-avatar')).toBeInTheDocument();
      expect(screen.queryByText('U')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('supports keyboard selection with Enter and Space when onClick is provided', () => {
    const handleClick = vi.fn();
    const { unmount } = render(<VisitCard visit={makeVisit()} onClick={handleClick} />);

    const card = screen.getByRole('button');
    expect(card).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(card, { key: 'Enter' });
    expect(handleClick).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(card, { key: ' ' });
    expect(handleClick).toHaveBeenCalledTimes(2);

    unmount();

    render(<VisitCard visit={makeVisit()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('formats visit times in Eastern Time 12-hour format (wdvf3af2w9)', () => {
    const { unmount } = render(
      <VisitCard
        visit={makeVisit({
          scheduledStartTime: '2026-12-30T20:00:00.000Z' as VisitSummary['scheduledStartTime'],
          scheduledEndTime: '2026-12-30T21:00:00.000Z' as VisitSummary['scheduledEndTime'],
        })}
      />
    );
    expect(screen.getByText('3:00 PM - 4:00 PM ET')).toBeInTheDocument();
    expect(screen.queryByText(/10:00 AM/)).not.toBeInTheDocument();
    unmount();

    render(
      <VisitCard
        visit={makeVisit({
          scheduledStartTime: '2026-07-15T19:00:00.000Z' as VisitSummary['scheduledStartTime'],
          scheduledEndTime: '2026-07-15T20:00:00.000Z' as VisitSummary['scheduledEndTime'],
        })}
      />
    );
    expect(screen.getByText('3:00 PM - 4:00 PM ET')).toBeInTheDocument();
  });
});
