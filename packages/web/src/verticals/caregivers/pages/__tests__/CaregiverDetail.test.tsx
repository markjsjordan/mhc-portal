import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CaregiverDetail } from '../CaregiverDetail.js';

vi.mock('../../hooks/index.js', () => ({
  useCaregiver: () => ({
    data: {
      id: 'cg-1',
      firstName: 'Sarah',
      lastName: 'Jenkins',
      employeeNumber: 'EMP-001',
      role: 'RN',
      status: 'ACTIVE',
      employmentStatus: 'ACTIVE',
      employmentType: 'FULL_TIME',
      email: 'sarah@example.com',
      primaryPhone: { number: '5125551234' },
      hireDate: new Date('2025-01-15T00:00:00Z'),
      complianceStatus: 'PENDING_VERIFICATION',
      credentials: [
        {
          id: 'cred-1',
          name: 'RN License',
          type: 'LICENSE',
          status: 'EXPIRING_SOON',
          expirationDate: new Date('2027-01-01T00:00:00Z'),
        },
      ],
      training: [
        {
          id: 'trn-1',
          name: 'HIPAA Basics',
          category: 'COMPLIANCE',
          status: 'COMPLETED',
          completionDate: new Date('2025-02-01T00:00:00Z'),
        },
      ],
    },
    isLoading: false,
    error: null,
    refetch: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../components/index.js', () => ({
  CaregiverActionButtons: () => <div data-testid="caregiver-action-buttons" />,
  EditCaregiverModal: () => null,
  DeleteCaregiverConfirmation: () => null,
  DuplicateCaregiverModal: () => null,
  PortalAccessCard: () => <div data-testid="portal-access-card" />,
  CaregiverAvailabilityManager: () => <div data-testid="caregiver-availability-manager" />,
}));

describe('CaregiverDetail (wdvf3aeeyv)', () => {
  it('hides Training & Compliance button and Compliance Status, Credentials, and Training cards when SHOW_CAREGIVER_CREDENTIALS is false', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/caregivers/cg-1']}>
          <Routes>
            <Route path="/caregivers/:id" element={<CaregiverDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Core profile info remains visible
    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    expect(screen.getByText('Contact')).toBeInTheDocument();
    expect(screen.getByTestId('portal-access-card')).toBeInTheDocument();

    // Non-functional credential/compliance surfaces are hidden
    expect(screen.queryByText(/training & compliance/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Compliance Status')).not.toBeInTheDocument();
    expect(screen.queryByText('Credentials')).not.toBeInTheDocument();
    expect(screen.queryByText('Training')).not.toBeInTheDocument();
    expect(screen.queryByText('RN License')).not.toBeInTheDocument();
    expect(screen.queryByText('HIPAA Basics')).not.toBeInTheDocument();
  });
});
