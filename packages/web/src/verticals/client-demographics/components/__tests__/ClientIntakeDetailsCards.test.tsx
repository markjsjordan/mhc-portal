import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClientIntakeDetailsCards, isCriticalCodeStatus } from '../ClientIntakeDetailsCards';
import type { Client } from '../../types/client';

const baseClient: Client = {
  id: 'client-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientNumber: 'CL-001',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1945-06-15',
  primaryAddress: {
    type: 'HOME',
    line1: '100 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  emergencyContacts: [],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('ClientIntakeDetailsCards', () => {
  it('renders nothing when client has no assessmentData', () => {
    const { container } = render(<ClientIntakeDetailsCards client={baseClient} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders Full Code with non-critical styling', () => {
    render(
      <ClientIntakeDetailsCards
        client={{
          ...baseClient,
          assessmentData: { codeStatus: 'full_code' },
        }}
      />
    );

    expect(screen.getByTestId('care-assessment-card')).toBeInTheDocument();
    const badge = screen.getByTestId('code-status-badge');
    expect(badge).toHaveTextContent('Full Code');
    expect(badge.className).toContain('bg-emerald-100');
    expect(screen.getByTestId('code-status-banner').className).toContain('bg-gray-50');
  });

  it.each([
    ['dnr', 'DNR (Do Not Resuscitate)'],
    ['dni', 'DNI (Do Not Intubate)'],
    ['dnr_dni', 'DNR/DNI'],
    ['comfort_care', 'Comfort Care'],
  ] as const)('renders %s with critical alert styling and notes', (codeStatus, expectedLabel) => {
    render(
      <ClientIntakeDetailsCards
        client={{
          ...baseClient,
          assessmentData: {
            codeStatus,
            codeStatusNotes: 'Signed POLST posted on refrigerator',
          },
        }}
      />
    );

    const badge = screen.getByTestId('code-status-badge');
    expect(badge).toHaveTextContent(expectedLabel);
    expect(badge.className).toContain('bg-red-100');
    expect(screen.getByTestId('code-status-banner').className).toContain('bg-red-50');
    expect(screen.getByTestId('code-status-notes')).toHaveTextContent(
      'Signed POLST posted on refrigerator'
    );
  });

  it('identifies critical code statuses accurately', () => {
    expect(isCriticalCodeStatus('dnr')).toBe(true);
    expect(isCriticalCodeStatus('dni')).toBe(true);
    expect(isCriticalCodeStatus('dnr_dni')).toBe(true);
    expect(isCriticalCodeStatus('comfort_care')).toBe(true);
    expect(isCriticalCodeStatus('full_code')).toBe(false);
    expect(isCriticalCodeStatus('unknown')).toBe(false);
    expect(isCriticalCodeStatus(undefined)).toBe(false);
  });
});
