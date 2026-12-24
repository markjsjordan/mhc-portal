import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  CALENDAR_STATUS_ORDER,
  CALENDAR_STATUS_STYLES,
  STATUS_OPTIONS,
} from '../filter-constants.js';
import { CalendarFilterBar } from '../CalendarFilterBar.js';
import { VisitStatusLegend } from '../../VisitStatusLegend.js';

describe('Calendar status color alignment (SCH-07)', () => {
  it('derives STATUS_OPTIONS directly from CALENDAR_STATUS_STYLES', () => {
    expect(STATUS_OPTIONS).toHaveLength(CALENDAR_STATUS_ORDER.length);
    for (const statusId of CALENDAR_STATUS_ORDER) {
      const option = STATUS_OPTIONS.find((item) => item.id === statusId);
      expect(option).toBeDefined();
      expect(option?.label).toBe(CALENDAR_STATUS_STYLES[statusId].label);
      expect(option?.dotColor).toBe(CALENDAR_STATUS_STYLES[statusId].dotColor);
    }
  });

  it('renders identical dotColor tokens on CalendarFilterBar chips and VisitStatusLegend swatches', () => {
    const { container: filterContainer } = render(
      <CalendarFilterBar
        allCaregivers={[]}
        allClients={[]}
        selectedCaregivers={[]}
        onCaregiversChange={vi.fn()}
        selectedClients={[]}
        onClientsChange={vi.fn()}
        selectedStatuses={[]}
        onStatusesChange={vi.fn()}
        onClearAll={vi.fn()}
      />
    );

    const { container: legendContainer } = render(
      <VisitStatusLegend compact showTitle={false} />
    );

    for (const statusId of CALENDAR_STATUS_ORDER) {
      const { label, dotColor } = CALENDAR_STATUS_STYLES[statusId];

      const filterButton = screen.getAllByText(label)[0].closest('button');
      expect(filterButton).not.toBeNull();
      const filterDot = filterButton?.querySelector('span.rounded-full');
      expect(filterDot).not.toBeNull();
      expect(filterDot?.className).toContain(dotColor);

      const legendLabel = Array.from(legendContainer.querySelectorAll('span')).find(
        (el) => el.textContent === label
      );
      expect(legendLabel).toBeDefined();
      const legendSwatch = legendLabel?.previousElementSibling;
      expect(legendSwatch).not.toBeNull();
      expect(legendSwatch?.className).toContain(dotColor);
    }

    expect(filterContainer.querySelectorAll('span.rounded-full').length).toBeGreaterThanOrEqual(
      CALENDAR_STATUS_ORDER.length
    );
  });
});
