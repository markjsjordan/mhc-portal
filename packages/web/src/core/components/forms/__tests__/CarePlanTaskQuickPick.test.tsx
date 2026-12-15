import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CarePlanTaskQuickPick } from '../CarePlanTaskQuickPick.js';
import type { VisitTaskItem } from '../visitTaskHelpers.js';

const mockGet = vi.fn();

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: () => ({
    get: mockGet,
  }),
}));

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('CarePlanTaskQuickPick', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when clientId is not provided', () => {
    const onAddTasks = vi.fn();
    const { container } = renderWithQueryClient(
      <CarePlanTaskQuickPick existingTasks={[]} onAddTasks={onAddTasks} />
    );

    expect(container.firstChild).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('renders nothing when client has no active Care Plan templates', async () => {
    mockGet.mockResolvedValue({
      items: [
        {
          id: 'plan-1',
          clientId: 'client-1',
          status: 'ACTIVE',
          taskTemplates: [],
        },
      ],
    });

    const onAddTasks = vi.fn();
    const { container } = renderWithQueryClient(
      <CarePlanTaskQuickPick clientId="client-1" existingTasks={[]} onAddTasks={onAddTasks} />
    );

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/care-plans?clientId=client-1&status=ACTIVE');
    });

    expect(container.firstChild).toBeNull();
  });

  it('lists active Care Plan templates and calls onAddTasks with full metadata when selected', async () => {
    mockGet.mockResolvedValue({
      data: {
        items: [
          {
            id: 'plan-1',
            name: 'Daily Personal Care',
            clientId: 'client-1',
            status: 'ACTIVE',
            taskTemplates: [
              {
                id: 'tpl-1',
                name: 'Assist with morning shower',
                category: 'BATHING',
                instructions: 'Check water temperature first',
                status: 'ACTIVE',
              },
              {
                id: 'tpl-2',
                name: 'Medication reminder',
                category: 'MEDICATION',
                instructions: 'Confirm morning dose',
                status: 'ACTIVE',
              },
            ],
          },
        ],
      },
    });

    const onAddTasks = vi.fn();
    renderWithQueryClient(
      <CarePlanTaskQuickPick clientId="client-1" existingTasks={[]} onAddTasks={onAddTasks} />
    );

    const trigger = await screen.findByRole('button', { name: /add from care plan/i });
    fireEvent.click(trigger);

    const checkbox = screen.getByLabelText(/assist with morning shower/i);
    expect(checkbox).not.toBeChecked();
    expect(checkbox).not.toBeDisabled();

    fireEvent.click(checkbox);

    expect(onAddTasks).toHaveBeenCalledTimes(1);
    expect(onAddTasks).toHaveBeenCalledWith([
      {
        name: 'Assist with morning shower',
        carePlanId: 'plan-1',
        templateId: 'tpl-1',
        category: 'BATHING',
        instructions: 'Check water temperature first',
      },
    ]);
  });

  it('disables and deduplicates templates already present in existingTasks', async () => {
    mockGet.mockResolvedValue([
      {
        id: 'plan-1',
        client_id: 'client-1',
        status: 'ACTIVE',
        task_templates: [
          {
            id: 'tpl-1',
            name: 'Assist with morning shower',
            category: 'BATHING',
            instructions: 'Check water temperature first',
          },
          {
            id: 'tpl-2',
            name: 'Prepare breakfast',
            category: 'MEAL_PREPARATION',
            instructions: 'Low sodium diet',
          },
        ],
      },
    ]);

    const existingTasks: VisitTaskItem[] = [
      {
        name: 'Assist with morning shower',
        carePlanId: 'plan-1',
        templateId: 'tpl-1',
      },
    ];
    const onAddTasks = vi.fn();

    renderWithQueryClient(
      <CarePlanTaskQuickPick
        clientId="client-1"
        existingTasks={existingTasks}
        onAddTasks={onAddTasks}
      />
    );

    const trigger = await screen.findByRole('button', { name: /add from care plan/i });
    fireEvent.click(trigger);

    const addedCheckbox = screen.getByLabelText(/assist with morning shower/i);
    expect(addedCheckbox).toBeChecked();
    expect(addedCheckbox).toBeDisabled();

    fireEvent.click(addedCheckbox);
    expect(onAddTasks).not.toHaveBeenCalled();

    const availableCheckbox = screen.getByLabelText(/prepare breakfast/i);
    expect(availableCheckbox).not.toBeChecked();
    expect(availableCheckbox).not.toBeDisabled();

    fireEvent.click(availableCheckbox);
    expect(onAddTasks).toHaveBeenCalledWith([
      {
        name: 'Prepare breakfast',
        carePlanId: 'plan-1',
        templateId: 'tpl-2',
        category: 'MEAL_PREPARATION',
        instructions: 'Low sodium diet',
      },
    ]);
  });
});
