import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CaregiverAvailabilityRail } from '../CaregiverAvailabilityRail';

describe('CaregiverAvailabilityRail', () => {
  const mockCaregivers = [
    {
      id: 'cg-1',
      name: 'Helen Brown',
      color: '#3B82F6',
      visitCount: 4,
      scheduledHours: 14.5,
    },
    {
      id: 'cg-2',
      name: 'Laci Mitchell',
      color: '#10B981',
      visitCount: 6,
      scheduledHours: 24.0,
    },
    {
      id: 'cg-3',
      name: 'Zero Visit Caregiver',
      color: '#EF4444',
      visitCount: 0,
      scheduledHours: 0,
    },
  ];

  it('renders active caregivers and hours', () => {
    render(
      <CaregiverAvailabilityRail
        isOpen={true}
        onClose={vi.fn()}
        caregivers={mockCaregivers}
        selectedCaregiverIds={[]}
        onToggleCaregiver={vi.fn()}
      />
    );

    expect(screen.getByText('Caregiver Availability')).toBeInTheDocument();
    expect(screen.getByText('Helen Brown')).toBeInTheDocument();
    expect(screen.getByText('4 visits | 14.5 hrs')).toBeInTheDocument();
    expect(screen.getByText('Laci Mitchell')).toBeInTheDocument();
    expect(screen.getByText('6 visits | 24.0 hrs')).toBeInTheDocument();
  });

  it('collapses zero-visit caregivers in accordion', () => {
    render(
      <CaregiverAvailabilityRail
        isOpen={true}
        onClose={vi.fn()}
        caregivers={mockCaregivers}
        selectedCaregiverIds={[]}
        onToggleCaregiver={vi.fn()}
      />
    );

    expect(screen.getByText('No visits in range (1)')).toBeInTheDocument();
    expect(screen.queryByText('Zero Visit Caregiver')).not.toBeInTheDocument();
  });

  it('calls onToggleCaregiver when a caregiver card is clicked', async () => {
    const mockToggle = vi.fn();
    const user = userEvent.setup();

    render(
      <CaregiverAvailabilityRail
        isOpen={true}
        onClose={vi.fn()}
        caregivers={mockCaregivers}
        selectedCaregiverIds={['cg-1']}
        onToggleCaregiver={mockToggle}
      />
    );

    const helenCard = screen.getByText('Helen Brown');
    await user.click(helenCard);

    expect(mockToggle).toHaveBeenCalledWith('cg-1');
  });

  it('calls onClose when Collapse button is clicked', async () => {
    const mockClose = vi.fn();
    const user = userEvent.setup();

    render(
      <CaregiverAvailabilityRail
        isOpen={true}
        onClose={mockClose}
        caregivers={mockCaregivers}
        selectedCaregiverIds={[]}
        onToggleCaregiver={vi.fn()}
      />
    );

    const collapseBtn = screen.getByTitle('Collapse Availability Panel');
    await user.click(collapseBtn);

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('displays daily availability window and weekly capacity bar while hiding compliance badges (wdvf3ae5c8, wdvf3aeeyv)', () => {
    const enrichedCaregivers = [
      {
        id: 'cg-1',
        name: 'Helen Brown',
        color: '#0D9488',
        visitCount: 5,
        scheduledHours: 10.5,
        availabilityWindow: '08:00–16:00',
        bookedHours: 32,
        maxHoursPerWeek: 40,
        overtimeRisk: false,
        complianceStatus: 'COMPLIANT',
      },
      {
        id: 'cg-2',
        name: 'John Smith',
        color: '#3B82F6',
        visitCount: 2,
        scheduledHours: 4.0,
        availabilityWindow: 'PTO / Off',
        isBlackout: true,
        bookedHours: 42,
        maxHoursPerWeek: 40,
        overtimeRisk: true,
        complianceStatus: 'NON_COMPLIANT',
      },
      {
        id: 'cg-3',
        name: 'Inactive Caregiver',
        color: '#6366F1',
        visitCount: 0,
        scheduledHours: 0,
        complianceStatus: 'EXPIRING_SOON',
      },
    ];

    render(
      <CaregiverAvailabilityRail
        isOpen={true}
        onClose={vi.fn()}
        caregivers={enrichedCaregivers}
        selectedCaregiverIds={[]}
        onToggleCaregiver={vi.fn()}
      />
    );

    expect(screen.getByTestId('rail-availability-window-cg-1')).toHaveTextContent('08:00–16:00');
    expect(screen.getByTestId('rail-capacity-bar-cg-1')).toHaveTextContent('32 / 40 hrs');
    expect(screen.queryByTestId('rail-compliance-badge-cg-1')).not.toBeInTheDocument();

    expect(screen.getByTestId('rail-availability-window-cg-2')).toHaveTextContent('PTO / Off');
    expect(screen.getByTestId('rail-capacity-bar-cg-2')).toHaveTextContent('42 / 40 hrs');
    expect(screen.queryByTestId('rail-compliance-badge-cg-2')).not.toBeInTheDocument();

    // Expand inactive caregivers and confirm compliance badge is hidden there too
    fireEvent.click(screen.getByRole('button', { name: /no visits in range/i }));
    expect(screen.getByText('Inactive Caregiver')).toBeInTheDocument();
    expect(screen.queryByTestId('rail-compliance-badge-cg-3')).not.toBeInTheDocument();
  });
});
