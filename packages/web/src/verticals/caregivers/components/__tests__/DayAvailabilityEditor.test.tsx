import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DayAvailabilityEditor } from '../DayAvailabilityEditor.js';

describe('DayAvailabilityEditor', () => {
  it('stacks time slot inputs vertically on mobile and horizontally on desktop (wdvf3af1hk)', () => {
    const onChange = vi.fn();
    render(
      <DayAvailabilityEditor
        dayName="tuesday"
        dayLabel="Tuesday"
        dateLabel="6th"
        availability={{
          available: true,
          timeSlots: [{ startTime: '09:00', endTime: '17:00' }],
        }}
        onChange={onChange}
      />,
    );

    const row = screen.getByTestId('time-slot-row-tuesday-0');
    expect(row).toHaveClass('flex', 'flex-col', 'sm:flex-row', 'sm:items-center');

    const startInput = screen.getByLabelText('Tuesday slot 1 start time');
    const endInput = screen.getByLabelText('Tuesday slot 1 end time');
    expect(startInput).toHaveClass('w-full', 'min-w-0', 'sm:w-28');
    expect(endInput).toHaveClass('w-full', 'min-w-0', 'sm:w-28');

    const removeButton = screen.getByLabelText('Remove Tuesday slot 1');
    expect(removeButton).toHaveClass('flex-shrink-0');
  });

  it('calls onChange when start or end time is updated', () => {
    const onChange = vi.fn();
    render(
      <DayAvailabilityEditor
        dayName="monday"
        dayLabel="Monday"
        availability={{
          available: true,
          timeSlots: [{ startTime: '09:00', endTime: '17:00' }],
        }}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText('Monday slot 1 end time'), {
      target: { value: '18:00' },
    });

    expect(onChange).toHaveBeenCalledWith({
      available: true,
      timeSlots: [{ startTime: '09:00', endTime: '18:00' }],
    });
  });

  it('shows validation error when start time is not earlier than end time', () => {
    render(
      <DayAvailabilityEditor
        dayName="wednesday"
        dayLabel="Wednesday"
        availability={{
          available: true,
          timeSlots: [{ startTime: '17:00', endTime: '09:00' }],
        }}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Start time must be earlier than end time')).toBeInTheDocument();
  });
});
