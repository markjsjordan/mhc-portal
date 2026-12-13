import { describe, test, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { CaregiverWeekGrid } from '../CaregiverWeekGrid.js';
import type { CaregiverWeekLoad } from '../../../utils/week-load.js';

describe('CaregiverWeekGrid', () => {
  const weekDays = [
    '2026-11-08',
    '2026-11-09',
    '2026-11-10',
    '2026-11-11',
    '2026-11-12',
    '2026-11-13',
    '2026-11-14',
  ];

  const rows: CaregiverWeekLoad[] = [
    {
      caregiverId: 'cg-1',
      caregiverName: 'Alice Walker',
      totalHours: 42,
      dailyHours: {
        '2026-11-08': 0,
        '2026-11-09': 10,
        '2026-11-10': 10,
        '2026-11-11': 10,
        '2026-11-12': 10,
        '2026-11-13': 2,
        '2026-11-14': 0,
      },
      status: 'OVERTIME',
      thresholdConfig: { weeklyThreshold: 40, warningThreshold: 35 },
    },
    {
      caregiverId: 'cg-2',
      caregiverName: 'Bob Stone',
      totalHours: 36,
      dailyHours: {
        '2026-11-08': 0,
        '2026-11-09': 8,
        '2026-11-10': 8,
        '2026-11-11': 8,
        '2026-11-12': 8,
        '2026-11-13': 4,
        '2026-11-14': 0,
      },
      status: 'WARNING',
      thresholdConfig: { weeklyThreshold: 40, warningThreshold: 35 },
    },
    {
      caregiverId: 'cg-3',
      caregiverName: 'Charlie Day',
      totalHours: 0,
      dailyHours: {
        '2026-11-08': 0,
        '2026-11-09': 0,
        '2026-11-10': 0,
        '2026-11-11': 0,
        '2026-11-12': 0,
        '2026-11-13': 0,
        '2026-11-14': 0,
      },
      status: 'NORMAL',
      thresholdConfig: { weeklyThreshold: 40, warningThreshold: 35 },
    },
  ];

  test('renders caregivers and week columns', () => {
    const handleSelectDay = vi.fn();
    render(
      <CaregiverWeekGrid
        weekDays={weekDays}
        rows={rows}
        onSelectDay={handleSelectDay}
      />
    );

    expect(screen.getByText('Alice Walker')).toBeInTheDocument();
    expect(screen.getByText('Bob Stone')).toBeInTheDocument();
    expect(screen.getByText('Charlie Day')).toBeInTheDocument();

    // Check overtime badges
    expect(screen.getByText(/42 \/ 40h Overtime/i)).toBeInTheDocument();
    expect(screen.getByText(/36 \/ 40h Approaching/i)).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 40h/i)).toBeInTheDocument();
  });

  test('calls onSelectDay with caregiverId and date when a day cell is clicked', () => {
    const handleSelectDay = vi.fn();
    render(
      <CaregiverWeekGrid
        weekDays={weekDays}
        rows={rows}
        onSelectDay={handleSelectDay}
      />
    );

    // Find the cell for Alice Walker on 2026-11-09 (10h)
    const button = screen.getByRole('button', {
      name: /Alice Walker, Mon Nov 9, 10 hours/i,
    });
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(handleSelectDay).toHaveBeenCalledWith('cg-1', '2026-11-09');
  });

  test('allows sorting by name and hours', () => {
    const handleSelectDay = vi.fn();
    render(
      <CaregiverWeekGrid
        weekDays={weekDays}
        rows={rows}
        onSelectDay={handleSelectDay}
      />
    );

    const sortByNameBtn = screen.getByRole('button', { name: /name/i });
    fireEvent.click(sortByNameBtn);

    // Verify Alice is still rendered and Bob is rendered
    expect(screen.getByText('Alice Walker')).toBeInTheDocument();
    expect(screen.getByText('Bob Stone')).toBeInTheDocument();
  });

  test('renders PTO and Off badges on unavailable days and uses caregiver-specific maxHoursPerWeek (wdvf3ae5c8)', () => {
    const handleSelectDay = vi.fn();
    const availabilityByCaregiver = new Map([
      [
        'cg-2',
        {
          caregiverId: 'cg-2',
          maxHoursPerWeek: 30,
          bookedHours: 36,
          overtimeRisk: true,
          days: {
            '2026-11-08': { date: '2026-11-08', isAvailable: false, isBlackout: true, blackoutReason: 'PTO' },
            '2026-11-14': { date: '2026-11-14', isAvailable: false },
          },
        },
      ],
    ]);

    render(
      <CaregiverWeekGrid
        weekDays={weekDays}
        rows={rows}
        onSelectDay={handleSelectDay}
        availabilityByCaregiver={availabilityByCaregiver}
      />
    );

    expect(screen.getByTestId('week-cell-pto-badge')).toHaveTextContent('PTO');
    expect(screen.getByTestId('week-cell-off-badge')).toHaveTextContent('Off');
    expect(screen.getByText(/36 \/ 30h Overtime/i)).toBeInTheDocument();
  });

  test('renders visit count pills with dominant status dot and empty zero-visit cells (wdvf3aec1w)', () => {
    const handleSelectDay = vi.fn();
    const rowsWithVisits: CaregiverWeekLoad[] = [
      {
        caregiverId: 'cg-1',
        caregiverName: 'Alice Walker',
        totalHours: 10,
        dailyHours: {
          '2026-11-08': 0,
          '2026-11-09': 4,
          '2026-11-10': 4,
          '2026-11-11': 2,
          '2026-11-12': 0,
          '2026-11-13': 0,
          '2026-11-14': 0,
        },
        dailyVisits: {
          '2026-11-08': { count: 0, assigned: 0, unassigned: 0, completed: 0, dominantStatus: 'completed' },
          '2026-11-09': { count: 2, assigned: 2, unassigned: 0, completed: 0, dominantStatus: 'assigned' },
          '2026-11-10': { count: 2, assigned: 1, unassigned: 1, completed: 0, dominantStatus: 'unassigned' },
          '2026-11-11': { count: 1, assigned: 0, unassigned: 0, completed: 1, dominantStatus: 'completed' },
          '2026-11-12': { count: 0, assigned: 0, unassigned: 0, completed: 0, dominantStatus: 'completed' },
          '2026-11-13': { count: 0, assigned: 0, unassigned: 0, completed: 0, dominantStatus: 'completed' },
          '2026-11-14': { count: 0, assigned: 0, unassigned: 0, completed: 0, dominantStatus: 'completed' },
        },
        status: 'NORMAL',
        thresholdConfig: { weeklyThreshold: 40, warningThreshold: 35 },
      },
    ];

    render(
      <CaregiverWeekGrid
        weekDays={weekDays}
        rows={rowsWithVisits}
        onSelectDay={handleSelectDay}
      />
    );

    // Exactly 3 non-empty days should render pills; zero-visit cells render no pill
    const pills = screen.getAllByTestId('week-cell-visit-pill');
    expect(pills).toHaveLength(3);

    // Mon cell shows "2 visits" with green dot (assigned)
    const monButton = screen.getByRole('button', { name: /Alice Walker, Mon Nov 9, 4 hours, 2 visits/i });
    expect(monButton).toHaveTextContent('2 visits');
    const monDot = monButton.querySelector('[data-testid="week-cell-status-dot"]') as HTMLElement;
    expect(monDot).toHaveAttribute('data-status', 'assigned');
    expect(['#16a34a', 'rgb(22, 163, 74)']).toContain(monDot.style.backgroundColor);

    // Tue cell has an unassigned visit -> amber dot
    const tueButton = screen.getByRole('button', { name: /Alice Walker, Tue Nov 10, 4 hours, 2 visits/i });
    const tueDot = tueButton.querySelector('[data-testid="week-cell-status-dot"]') as HTMLElement;
    expect(tueDot).toHaveAttribute('data-status', 'unassigned');
    expect(['#d97706', 'rgb(217, 119, 6)']).toContain(tueDot.style.backgroundColor);

    // Wed cell has completed visit -> grey dot
    const wedButton = screen.getByRole('button', { name: /Alice Walker, Wed Nov 11, 2 hours, 1 visit/i });
    const wedDot = wedButton.querySelector('[data-testid="week-cell-status-dot"]') as HTMLElement;
    expect(wedDot).toHaveAttribute('data-status', 'completed');
    expect(['#6b7280', 'rgb(107, 114, 128)']).toContain(wedDot.style.backgroundColor);

    // Clicking the Mon pill button drills into day view
    fireEvent.click(monButton);
    expect(handleSelectDay).toHaveBeenCalledWith('cg-1', '2026-11-09');
  });
});
