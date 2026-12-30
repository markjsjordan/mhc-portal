import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CarePlanPage } from '../CarePlanPage';

const mockUseFamilyDashboard = vi.fn();

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (familyMemberId: string | null) => mockUseFamilyDashboard(familyMemberId),
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'fam-1', name: 'Test Family Member', role: 'FAMILY' },
  }),
}));

describe('CarePlanPage (wdvf3af1wm)', () => {
  it('renders no mock contacts or mock clinical data when an active care plan exists', () => {
    mockUseFamilyDashboard.mockReturnValue({
      isLoading: false,
      data: {
        client: { id: 'client-1', name: 'Jane Doe' },
        activeCarePlan: {
          id: 'cp-1',
          goalsTotal: 5,
          goalsAchieved: 2,
        },
      },
    });

    const { container } = render(<CarePlanPage />);
    const text = container.textContent ?? '';

    expect(text).not.toContain('@folkcare.example');
    expect(text).not.toContain('Sarah Johnson');
    expect(text).not.toContain('Michael Chen');
    expect(text).not.toContain('Emily Rodriguez');
    expect(text).not.toContain('(555)');
    expect(screen.getByText('Detailed Progress Reports Coming Soon')).toBeInTheDocument();
    expect(screen.getByText(/2 of 5 care plan goals achieved/)).toBeInTheDocument();
  });

  it('renders empty states when there is no active care plan', () => {
    mockUseFamilyDashboard.mockReturnValue({
      isLoading: false,
      data: {
        client: { id: 'client-1', name: 'Jane Doe' },
        activeCarePlan: undefined,
      },
    });

    const { container } = render(<CarePlanPage />);
    const text = container.textContent ?? '';

    expect(text).not.toContain('@folkcare.example');
    expect(text).not.toContain('Sarah Johnson');
    expect(text).not.toContain('Michael Chen');
    expect(text).not.toContain('Emily Rodriguez');
    expect(screen.getByText('No Active Care Plan')).toBeInTheDocument();
  });
});
