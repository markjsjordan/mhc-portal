import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { CustomEvent } from '../CalendarView.js';
import {
  getCaregiverInitials,
  formatHourRange,
  formatTruncatedVisitId,
  shouldShowInlineTimeRange,
} from '../../utils/calendar-event-helpers.js';
import type { Visit } from '../../types';

const makeVisit = (overrides: Partial<Visit> = {}): Visit => ({
  id: '12345678-abcd-ef01-2345-6789abcdef01',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientId: 'client-1',
  visitNumber: 'V-100',
  visitType: 'HOME_CARE',
  serviceTypeId: 'st-1',
  serviceTypeName: 'Personal Care',
  scheduledDate: new Date('2026-10-18T00:00:00Z'),
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:00',
  scheduledDuration: 120,
  timezone: 'America/New_York',
  assignedCaregiverId: 'cg-42',
  caregiverFirstName: 'Maria',
  caregiverLastName: 'Gonzalez',
  clientFirstName: 'Eleanor',
  clientLastName: 'Vance',
  address: {
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'USA',
  },
  status: 'SCHEDULED',
  isUrgent: false,
  isPriority: false,
  requiresSupervision: false,
  createdAt: new Date('2026-10-01T00:00:00Z'),
  updatedAt: new Date('2026-10-01T00:00:00Z'),
  ...overrides,
});

describe('CalendarView SCH-8 helpers & CustomEvent', () => {
  it('derives 2-char caregiver initials from first and last name', () => {
    expect(getCaregiverInitials('Maria', 'Gonzalez')).toBe('MG');
    expect(getCaregiverInitials('john', 'doe')).toBe('JD');
    expect(getCaregiverInitials(undefined, undefined, 'Sarah Connor')).toBe('SC');
    expect(getCaregiverInitials(undefined, undefined, 'Cher')).toBe('CH');
    expect(getCaregiverInitials(undefined, undefined, undefined)).toBeNull();
  });

  it('formats hour range without truncation', () => {
    const startAm = new Date(2026, 9, 18, 9, 0);
    const endAm = new Date(2026, 9, 18, 11, 0);
    expect(formatHourRange(startAm, endAm)).toBe('9:00–11:00 AM');

    const startCross = new Date(2026, 9, 18, 11, 0);
    const endCross = new Date(2026, 9, 18, 13, 0);
    expect(formatHourRange(startCross, endCross)).toBe('11:00 AM–1:00 PM');
  });

  it('truncates visit ID to 8 characters', () => {
    expect(formatTruncatedVisitId('12345678-abcd-ef01-2345-6789abcdef01')).toBe('12345678');
  });

  it('shows inline time range for >= 1hr blocks and hides for < 1hr blocks', () => {
    const start = new Date(2026, 9, 18, 9, 0);
    expect(shouldShowInlineTimeRange(start, new Date(2026, 9, 18, 11, 0))).toBe(true);
    expect(shouldShowInlineTimeRange(start, new Date(2026, 9, 18, 10, 0))).toBe(true);
    expect(shouldShowInlineTimeRange(start, new Date(2026, 9, 18, 9, 30))).toBe(false);
  });

  it('renders 2hr visit block with initials badge, truncated ID, inline time range, and full tooltip on hover', () => {
    const visit = makeVisit();
    const start = new Date(2026, 9, 18, 9, 0);
    const end = new Date(2026, 9, 18, 11, 0);
    const colorMap = new Map<string, string>([['cg-42', '#10B981']]);

    render(
      <CustomEvent
        event={{
          id: visit.id,
          title: 'Eleanor Vance - Personal Care',
          start,
          end,
          resource: visit,
          color: '#10B981',
        }}
        title="Eleanor Vance - Personal Care"
        continuesPrior={false}
        continuesAfter={false}
        isAllDay={false}
        localizer={{} as never}
        slotStart={start}
        slotEnd={end}
        densityMode="comfortable"
        caregiverColorMap={colorMap}
      />
    );

    const badge = screen.getByTestId('caregiver-initials-badge');
    expect(badge).toHaveTextContent('MG');
    expect(badge).toHaveStyle({ backgroundColor: '#10B981' });

    expect(screen.getByTestId('visit-client-name')).toHaveTextContent('Eleanor Vance');
    expect(screen.queryByTestId('visit-id-short')).not.toBeInTheDocument();
    expect(screen.getByTestId('visit-time-range')).toHaveTextContent('9:00–11:00 AM');
    expect(screen.queryByTestId('visit-block-tooltip')).not.toBeInTheDocument();

    const block = screen.getByTestId(`calendar-visit-block-${visit.id}`);
    fireEvent.mouseEnter(block);

    const tooltip = screen.getByTestId('visit-block-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(screen.getByTestId('visit-tooltip-id')).toHaveTextContent(visit.id);
    expect(screen.getByTestId('visit-tooltip-time')).toHaveTextContent('9:00–11:00 AM (2h 0m)');
    expect(screen.getByTestId('visit-tooltip-caregiver')).toHaveTextContent('Maria Gonzalez');
  });

  it('renders 30min visit block without inline time range and shows details on focus tooltip', () => {
    const visit = makeVisit({
      id: 'abcdef12-3456-7890-abcd-ef1234567890',
      scheduledStartTime: '09:00',
      scheduledEndTime: '09:30',
      scheduledDuration: 30,
    });
    const start = new Date(2026, 9, 18, 9, 0);
    const end = new Date(2026, 9, 18, 9, 30);

    render(
      <CustomEvent
        event={{
          id: visit.id,
          title: 'Eleanor Vance - Personal Care',
          start,
          end,
          resource: visit,
          color: '#3B82F6',
        }}
        title="Eleanor Vance - Personal Care"
        continuesPrior={false}
        continuesAfter={false}
        isAllDay={false}
        localizer={{} as never}
        slotStart={start}
        slotEnd={end}
        densityMode="comfortable"
      />
    );

    expect(screen.queryByTestId('visit-time-range')).not.toBeInTheDocument();
    expect(screen.getByTestId('visit-client-name')).toHaveTextContent('Eleanor Vance');
    expect(screen.queryByTestId('visit-id-short')).not.toBeInTheDocument();

    const block = screen.getByTestId(`calendar-visit-block-${visit.id}`);
    fireEvent.focus(block);

    expect(screen.getByTestId('visit-block-tooltip')).toBeInTheDocument();
    expect(screen.getByTestId('visit-tooltip-id')).toHaveTextContent(visit.id);
    expect(screen.getByTestId('visit-tooltip-time')).toHaveTextContent('9:00–9:30 AM (30m)');

    fireEvent.blur(block);
    expect(screen.queryByTestId('visit-block-tooltip')).not.toBeInTheDocument();
  });
});
