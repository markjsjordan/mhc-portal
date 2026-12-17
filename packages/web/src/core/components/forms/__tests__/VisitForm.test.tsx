import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VisitForm } from '../VisitForm.js';

const mockGet = vi.fn();

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: () => ({
    get: mockGet,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

// Simplify Radix Select for deterministic jsdom testing
vi.mock('@/components/ui/select.js', () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (val: string) => void;
    children: React.ReactNode;
  }) => {
    const items: Array<{ value: string; label: React.ReactNode }> = [];
    let triggerId: string | undefined;

    const collect = (node: React.ReactNode) => {
      React.Children.forEach(node, (child) => {
        if (!React.isValidElement(child)) return;
        const props = child.props as Record<string, unknown>;
        if (typeof props.id === 'string') {
          triggerId = props.id;
        }
        if (typeof props.value === 'string' && props.children !== undefined && !props.onValueChange) {
          items.push({ value: props.value, label: props.children as React.ReactNode });
        } else if (props.children) {
          collect(props.children as React.ReactNode);
        }
      });
    };
    collect(children);

    return (
      <select
        id={triggerId}
        data-testid={triggerId}
        value={value ?? ''}
        onChange={(e) => onValueChange?.(e.target.value)}
      >
        <option value="">--</option>
        {items.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    );
  },
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/verticals/scheduling-visits/components/VisitTypeSelector.js', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select
      data-testid="visit-type-selector"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="HOME_CARE">Home Care Visit</option>
      <option value="MED_CHECK">Med Check</option>
    </select>
  ),
}));

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('VisitForm (wdvf3add18)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/clients')) {
        return {
          data: {
            items: [{ id: 'client-1', firstName: 'Jane', lastName: 'Doe' }],
          },
        };
      }
      if (url.startsWith('/api/service-types')) {
        return {
          data: {
            items: [{ id: 'st-1', name: 'Personal Care' }],
          },
        };
      }
      if (url.startsWith('/api/caregivers')) {
        return {
          data: {
            items: [{ id: 'cg-1', firstName: 'Alice', lastName: 'Smith', status: 'ACTIVE' }],
          },
        };
      }
      return { data: { items: [] } };
    });
  });

  it('renders duration and manual caregiver controls without AI suggestions', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(<VisitForm onSubmit={onSubmit} />);

    await waitFor(() => {
      expect(screen.getByTestId('visit-client')).toBeInTheDocument();
      expect(screen.getByTestId('visit-duration')).toBeInTheDocument();
      expect(screen.getByTestId('visit-caregiver')).toBeInTheDocument();
    });

    expect(screen.queryByText(/ai suggest/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/recommended caregiver/i)).not.toBeInTheDocument();
  });

  it('updates end time automatically when duration changes', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(
      <VisitForm initialStartTime="09:00" initialEndTime="10:00" onSubmit={onSubmit} />
    );

    const durationSelect = screen.getByTestId('visit-duration');
    fireEvent.change(durationSelect, { target: { value: '120' } });

    const endTimeInput = screen.getByLabelText(/end time/i);
    expect(endTimeInput).toHaveValue('11:00');
  });

  it('submits caregiverId as undefined when left unassigned', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(<VisitForm initialDate="2026-11-25" onSubmit={onSubmit} />);

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.click(screen.getByRole('button', { name: /create visit/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          caregiverId: undefined,
        })
      );
    });
  });

  it('submits selected caregiverId when manually chosen', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(<VisitForm initialDate="2026-11-25" onSubmit={onSubmit} />);

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
      expect(screen.getByText('Alice Smith (ACTIVE)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.change(screen.getByTestId('visit-caregiver'), { target: { value: 'cg-1' } });
    fireEvent.click(screen.getByRole('button', { name: /create visit/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          caregiverId: 'cg-1',
        })
      );
    });
  });

  it('submits trimmed non-blank visit tasks with sortOrder in payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(<VisitForm initialDate="2026-11-25" onSubmit={onSubmit} />);

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });

    const task1 = screen.getByLabelText('Visit task 1');
    fireEvent.change(task1, { target: { value: '  Prepare breakfast  ' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add another/i }));

    const task2 = screen.getByLabelText('Visit task 2');
    fireEvent.change(task2, { target: { value: '   ' } });
    fireEvent.keyDown(task2, { key: 'Enter', code: 'Enter' });

    const task3 = screen.getByLabelText('Visit task 3');
    fireEvent.change(task3, { target: { value: 'Assist with shower' } });

    fireEvent.click(screen.getByRole('button', { name: /create visit/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          tasks: [
            { name: 'Prepare breakfast', sortOrder: 0 },
            { name: 'Assist with shower', sortOrder: 1 },
          ],
        })
      );
    });
  });

  it('removes Service Type dropdown from UI and derives serviceTypeId silently', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(<VisitForm initialDate="2026-11-25" onSubmit={onSubmit} />);

    expect(screen.queryByTestId('visit-service-type')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/service type/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.click(screen.getByRole('button', { name: /create visit/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          serviceTypeName: 'Personal Care',
          visitType: 'HOME_CARE',
        })
      );
    });
  });

  it('renders recurring controls and submits CreatePatternPayload in recurring mode', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(
      <VisitForm
        mode="recurring"
        initialDate="2026-11-25"
        initialStartTime="09:00"
        initialEndTime="10:30"
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByLabelText(/recurring visit schedule/i)).toBeChecked();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByTestId('visit-frequency')).toBeInTheDocument();
    expect(screen.getByLabelText(/skip us federal holidays/i)).toBeChecked();

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.change(screen.getByTestId('visit-frequency'), { target: { value: 'BIWEEKLY' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    fireEvent.click(screen.getByRole('button', { name: /create recurring schedule/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          frequency: 'BIWEEKLY',
          startDate: '2026-11-25',
          startTime: '09:00',
          duration: 90,
          dayOfWeek: expect.arrayContaining(['MO', 'WE', 'FR', 'TU']),
          skipHolidays: true,
          horizonDays: 90,
        })
      );
    });
  });

  it('toggles recurring section via checkbox in standard mode and submits CreatePatternPayload when checked (wdvf3aeeyx)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(
      <VisitForm
        mode="standard"
        initialDate="2026-11-25"
        initialStartTime="09:00"
        initialEndTime="10:30"
        onSubmit={onSubmit}
      />
    );

    const recurringCheckbox = screen.getByLabelText(/recurring visit schedule/i);
    expect(recurringCheckbox).not.toBeChecked();
    expect(screen.queryByTestId('visit-frequency')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/end date/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create visit/i })).toBeInTheDocument();

    // Toggle recurring ON
    fireEvent.click(recurringCheckbox);
    expect(recurringCheckbox).toBeChecked();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByTestId('visit-frequency')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create recurring schedule/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.change(screen.getByTestId('visit-frequency'), { target: { value: 'WEEKLY' } });
    fireEvent.click(screen.getByRole('button', { name: /create recurring schedule/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          frequency: 'WEEKLY',
          startDate: '2026-11-25',
          startTime: '09:00',
          duration: 90,
          horizonDays: 90,
        })
      );
    });
  });

  it('allows unchecking recurring checkbox in recurring mode to submit a single CreateVisitPayload (wdvf3aeeyx)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithQueryClient(
      <VisitForm
        mode="recurring"
        initialDate="2026-11-25"
        initialStartTime="09:00"
        initialEndTime="10:00"
        onSubmit={onSubmit}
      />
    );

    const recurringCheckbox = screen.getByLabelText(/recurring visit schedule/i);
    expect(recurringCheckbox).toBeChecked();

    // Uncheck recurring
    fireEvent.click(recurringCheckbox);
    expect(recurringCheckbox).not.toBeChecked();
    expect(screen.queryByTestId('visit-frequency')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create visit/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('visit-client'), { target: { value: 'client-1' } });
    fireEvent.click(screen.getByRole('button', { name: /create visit/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          serviceTypeId: 'st-1',
          scheduledDate: '2026-11-25',
          scheduledStartTime: '09:00',
          scheduledEndTime: '10:00',
        })
      );
    });
  });
});
