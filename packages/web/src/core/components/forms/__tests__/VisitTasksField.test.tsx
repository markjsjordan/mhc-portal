import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VisitTasksField, type VisitTaskItem } from '../VisitTasksField.js';
import { serializeVisitTasksForPayload } from '../visitTaskHelpers.js';

function ControlledVisitTasksField({
  initialTasks = [{ name: '' }],
  disabled = false,
  renderHeaderAction,
}: {
  initialTasks?: VisitTaskItem[];
  disabled?: boolean;
  renderHeaderAction?: React.ReactNode;
}) {
  const [tasks, setTasks] = useState<VisitTaskItem[]>(initialTasks);
  return (
    <VisitTasksField
      value={tasks}
      onChange={setTasks}
      disabled={disabled}
      renderHeaderAction={renderHeaderAction}
    />
  );
}

describe('VisitTasksField (wdvf3ae5c3)', () => {
  it('adds multiple free-text tasks via "+ Add another" and Enter, focusing the new input', () => {
    render(<ControlledVisitTasksField initialTasks={[{ name: '' }]} />);

    const firstInput = screen.getByLabelText('Visit task 1');
    fireEvent.change(firstInput, { target: { value: 'Prepare breakfast' } });

    // Click "+ Add another"
    fireEvent.click(screen.getByRole('button', { name: /\+ Add another/i }));
    const secondInput = screen.getByLabelText('Visit task 2');
    expect(document.activeElement).toBe(secondInput);
    fireEvent.change(secondInput, { target: { value: 'Assist with shower' } });

    // Press Enter in second input
    fireEvent.keyDown(secondInput, { key: 'Enter', code: 'Enter' });
    const thirdInput = screen.getByLabelText('Visit task 3');
    expect(document.activeElement).toBe(thirdInput);
    fireEvent.change(thirdInput, { target: { value: 'Medication reminder' } });

    expect(screen.getByDisplayValue('Prepare breakfast')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Assist with shower')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Medication reminder')).toBeInTheDocument();
  });

  it('removes a SCHEDULED or new task when clicking remove', () => {
    render(
      <ControlledVisitTasksField
        initialTasks={[
          { id: 't-1', name: 'Prepare breakfast', status: 'SCHEDULED' },
          { name: 'Light housekeeping' },
        ]}
      />
    );

    expect(screen.getByDisplayValue('Prepare breakfast')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Light housekeeping')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove task 1' }));

    expect(screen.queryByDisplayValue('Prepare breakfast')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Light housekeeping')).toBeInTheDocument();
  });

  it('renders COMPLETED and SKIPPED tasks as read-only with status badges and no remove button', () => {
    render(
      <ControlledVisitTasksField
        initialTasks={[
          { id: 't-1', name: 'Morning vitals', status: 'COMPLETED' },
          { id: 't-2', name: 'Walk outside', status: 'SKIPPED' },
          { id: 't-3', name: 'Prepare lunch', status: 'SCHEDULED' },
        ]}
      />
    );

    expect(screen.getByTestId('visit-task-readonly-0')).toHaveTextContent('Morning vitals');
    expect(screen.getByTestId('visit-task-readonly-0')).toHaveTextContent('Completed');
    expect(screen.getByTestId('visit-task-readonly-1')).toHaveTextContent('Walk outside');
    expect(screen.getByTestId('visit-task-readonly-1')).toHaveTextContent('Skipped');

    // Only the SCHEDULED task should have an input and remove button
    expect(screen.queryByRole('button', { name: 'Remove task 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove task 2' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove task 3' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Prepare lunch')).toBeInTheDocument();
  });

  it('shows a Care Plan badge for tasks with carePlanId or templateId and renders renderHeaderAction', () => {
    render(
      <ControlledVisitTasksField
        initialTasks={[
          { id: 't-1', name: 'ADL Bathing', status: 'SCHEDULED', carePlanId: 'cp-1' },
          { id: 't-2', name: 'ROM Exercises', status: 'COMPLETED', templateId: 'tpl-1' },
        ]}
        renderHeaderAction={<button type="button">Add from Care Plan</button>}
      />
    );

    expect(screen.getAllByText('Care Plan')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Add from Care Plan' })).toBeInTheDocument();
  });

  it('serializes trimmed non-blank tasks with sequential sortOrder', () => {
    const result = serializeVisitTasksForPayload([
      { name: '  Prepare breakfast  ' },
      { name: '   ' },
      { id: 't-2', name: 'Assist with shower', status: 'SCHEDULED', carePlanId: 'cp-1' },
      { name: '' },
    ]);

    expect(result).toEqual([
      { name: 'Prepare breakfast', sortOrder: 0 },
      { id: 't-2', name: 'Assist with shower', status: 'SCHEDULED', carePlanId: 'cp-1', sortOrder: 1 },
    ]);
  });
});
