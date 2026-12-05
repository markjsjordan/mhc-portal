import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClientIntakeDetailsCards } from '../ClientIntakeDetailsCards';
import type { Client } from '../../types/client';

const baseClient: Client = {
  id: '00000000-0000-0000-0000-000000000001',
  organizationId: '00000000-0000-0000-0000-000000000010',
  branchId: '00000000-0000-0000-0000-000000000020',
  clientNumber: 'CL-001',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1950-05-15',
  primaryAddress: {
    type: 'HOME',
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  emergencyContacts: [],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ClientIntakeDetailsCards', () => {
  it('renders nothing when client has no assessmentData', () => {
    const { container } = render(<ClientIntakeDetailsCards client={baseClient} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders medical diagnoses with ICD-10 code, primary badge, and notes', () => {
    const clientWithDiagnoses: Client = {
      ...baseClient,
      assessmentData: {
        mobility: 'walker',
        cognitive: 'mild',
        medicalDiagnoses: [
          {
            code: 'I10',
            description: 'Essential (primary) hypertension',
            isPrimary: true,
            notes: 'Controlled with lisinopril',
          },
          {
            description: 'Type 2 diabetes mellitus',
            isPrimary: false,
          },
        ],
      },
    };

    render(<ClientIntakeDetailsCards client={clientWithDiagnoses} />);

    expect(screen.getByText('Care Assessment')).toBeInTheDocument();
    expect(screen.getByText('Medical Diagnoses')).toBeInTheDocument();
    expect(screen.getByText('I10')).toBeInTheDocument();
    expect(screen.getByText('Essential (primary) hypertension')).toBeInTheDocument();
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.getByText('Controlled with lisinopril')).toBeInTheDocument();
    expect(screen.getByText('Type 2 diabetes mellitus')).toBeInTheDocument();
    expect(screen.getByText('Uses Walker')).toBeInTheDocument();
    expect(screen.getByText('Mild Impairment')).toBeInTheDocument();
  });

  it('remains backwards-compatible with legacy conditions-only assessmentData', () => {
    const legacyClient: Client = {
      ...baseClient,
      assessmentData: {
        conditions: ['Arthritis', 'COPD'],
      },
    };

    render(<ClientIntakeDetailsCards client={legacyClient} />);

    expect(screen.getByText('Care Assessment')).toBeInTheDocument();
    expect(screen.getByText('Arthritis')).toBeInTheDocument();
    expect(screen.getByText('COPD')).toBeInTheDocument();
    expect(screen.queryByText('Medical Diagnoses')).not.toBeInTheDocument();
  });
});
