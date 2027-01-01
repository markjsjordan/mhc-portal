import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  TimeInOutBar,
  formatTime12Hour,
  formatDurationMinutes,
  deriveStaffInitials,
} from '../TimeInOutBar';

describe('TimeInOutBar helpers', () => {
  it('formats times in 12-hour non-military AM/PM format', () => {
    expect(formatTime12Hour(new Date(2027, 0, 1, 0, 5))).toBe('12:05 AM');
    expect(formatTime12Hour(new Date(2027, 0, 1, 9, 30))).toBe('9:30 AM');
    expect(formatTime12Hour(new Date(2027, 0, 1, 12, 0))).toBe('12:00 PM');
    expect(formatTime12Hour(new Date(2027, 0, 1, 14, 45))).toBe('2:45 PM');
    expect(formatTime12Hour(new Date(2027, 0, 1, 23, 59))).toBe('11:59 PM');
  });

  it('formats durations cleanly', () => {
    expect(formatDurationMinutes(0)).toBe('0m');
    expect(formatDurationMinutes(45)).toBe('45m');
    expect(formatDurationMinutes(60)).toBe('1h');
    expect(formatDurationMinutes(95)).toBe('1h 35m');
  });

  it('derives staff initials from full name', () => {
    expect(deriveStaffInitials('Jane Doe')).toBe('JD');
    expect(deriveStaffInitials('alice')).toBe('A');
    expect(deriveStaffInitials(null)).toBe('');
  });
});

describe('TimeInOutBar component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 1, 9, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('transitions Idle -> Active -> Completed with 12-hour AM/PM times and auto-filled Staff Initials', () => {
    const onTimeChange = vi.fn();
    render(
      <TimeInOutBar
        visitId="visit-1"
        staffName="Sarah Connor"
        onTimeChange={onTimeChange}
      />
    );

    // Idle state
    const bar = screen.getByTestId('time-in-out-bar');
    expect(bar).toHaveAttribute('data-state', 'idle');
    const timeInBtn = screen.getByTestId('time-in-button');
    expect(timeInBtn).toBeInTheDocument();

    // Transition to Active
    fireEvent.click(timeInBtn);
    expect(bar).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('Checked in at 9:00 AM')).toBeInTheDocument();
    expect(screen.getByTestId('live-elapsed-timer')).toHaveTextContent('Live · 0m');
    expect(screen.getByTestId('adjust-time-link')).toBeInTheDocument();
    expect(screen.getByTestId('time-out-button')).toBeInTheDocument();

    // Advance clock 45 minutes and transition to Completed
    vi.setSystemTime(new Date(2027, 0, 1, 9, 45, 0));
    fireEvent.click(screen.getByTestId('time-out-button'));

    expect(bar).toHaveAttribute('data-state', 'completed');
    expect(screen.getByTestId('completed-time-summary')).toHaveTextContent(
      '9:00 AM to 9:45 AM (45m)'
    );
    const initialsInput = screen.getByTestId('staff-initials-input') as HTMLInputElement;
    expect(initialsInput.value).toBe('SC');

    // Initials are editable
    fireEvent.change(initialsInput, { target: { value: 'jd' } });
    expect(initialsInput.value).toBe('JD');
    expect(onTimeChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ staffInitials: 'JD' })
    );
  });

  it('recalculates duration when manually adjusting times in Completed state', () => {
    render(
      <TimeInOutBar
        visitId="visit-2"
        initialTimeIn={new Date(2027, 0, 1, 10, 0, 0).toISOString()}
        initialTimeOut={new Date(2027, 0, 1, 11, 0, 0).toISOString()}
        staffName="Marcus Wright"
      />
    );

    expect(screen.getByTestId('completed-time-summary')).toHaveTextContent(
      '10:00 AM to 11:00 AM (1h)'
    );

    fireEvent.click(screen.getByTestId('adjust-times-link'));
    fireEvent.change(screen.getByTestId('adjust-time-in-input'), {
      target: { value: '09:30' },
    });
    fireEvent.change(screen.getByTestId('adjust-time-out-input'), {
      target: { value: '11:15' },
    });
    fireEvent.click(screen.getByTestId('save-adjusted-time-button'));

    expect(screen.getByTestId('completed-time-summary')).toHaveTextContent(
      '9:30 AM to 11:15 AM (1h 45m)'
    );
  });

  it('allows adjusting check-in time in Active state', () => {
    render(
      <TimeInOutBar
        visitId="visit-3"
        initialTimeIn={new Date(2027, 0, 1, 9, 0, 0).toISOString()}
        staffName="Kyle Reese"
      />
    );

    expect(screen.getByText('Checked in at 9:00 AM')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('adjust-time-link'));
    fireEvent.change(screen.getByTestId('adjust-time-in-input'), {
      target: { value: '08:15' },
    });
    fireEvent.click(screen.getByTestId('save-adjusted-time-button'));

    expect(screen.getByText('Checked in at 8:15 AM')).toBeInTheDocument();
  });
});
