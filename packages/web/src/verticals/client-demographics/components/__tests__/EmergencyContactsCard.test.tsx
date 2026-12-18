import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EmergencyContactsCard } from '../EmergencyContactsCard';
import type { Client } from '../../types';

const mockAdd = vi.fn();
const mockUpdate = vi.fn();
const mockRemove = vi.fn();
const mockUpdateClient = vi.fn();
let mockCanAny = true;
let mockCanWrite = true;

vi.mock('@/core/hooks', () => ({
  usePermissions: () => ({ canAny: () => mockCanAny }),
  useSectionAccess: () => ({ canWrite: mockCanWrite }),
}));

vi.mock('../../hooks', () => ({
  useAddEmergencyContact: () => ({ mutateAsync: mockAdd }),
  useUpdateEmergencyContact: () => ({ mutateAsync: mockUpdate }),
  useRemoveEmergencyContact: () => ({ mutateAsync: mockRemove }),
  useUpdateClient: () => ({ mutateAsync: mockUpdateClient }),
}));

const baseClient: Client = {
  id: 'client-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientNumber: 'CL-001',
  firstName: 'John',
  lastName: 'Doe',
  dateOfBirth: '1950-01-01',
  primaryAddress: {
    type: 'HOME',
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  emergencyContacts: [
    {
      id: 'ec-1',
      name: 'Jane Smith',
      relationship: 'Daughter',
      phone: { number: '5125550101', type: 'MOBILE', canReceiveSMS: true },
      email: 'jane@example.com',
      isPrimary: true,
      canMakeHealthcareDecisions: true,
      notes: 'Call anytime',
    },
  ],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('EmergencyContactsCard (wdvf3aenar)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCanAny = true;
    mockCanWrite = true;
    mockAdd.mockResolvedValue(baseClient);
    mockUpdate.mockResolvedValue(baseClient);
    mockRemove.mockResolvedValue(baseClient);
    mockUpdateClient.mockResolvedValue(baseClient);
  });

  it('renders emergency contact details and disables Remove when only 1 contact exists', () => {
    render(<EmergencyContactsCard client={baseClient} />);
    expect(screen.getByTestId('client-emergency-contacts-card')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getByText('Daughter')).toBeInTheDocument();
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByText('Authorized for healthcare decisions')).toBeInTheDocument();
    expect(screen.getByText('Call anytime')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remove emergency contact Jane Smith/i })).toBeDisabled();
  });

  it('renders explicit warning alert when emergencyContacts is empty', () => {
    render(<EmergencyContactsCard client={{ ...baseClient, emergencyContacts: [] }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/No emergency contact on file/i);
    expect(screen.getByRole('button', { name: /Add Emergency Contact/i })).toBeInTheDocument();
  });

  it('hides add/edit/remove actions when read-only or lacking permission', () => {
    mockCanAny = false;
    render(<EmergencyContactsCard client={baseClient} />);
    expect(screen.queryByRole('button', { name: /Add Emergency Contact/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit emergency contact/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove emergency contact/i })).not.toBeInTheDocument();
  });

  it('validates required fields before adding and calls addEmergencyContact when valid', async () => {
    render(<EmergencyContactsCard client={baseClient} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Emergency Contact/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Name is required/i);
    expect(mockAdd).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Name \*/i), { target: { value: 'Bob Smith' } });
    fireEvent.change(screen.getByLabelText(/Relationship \*/i), { target: { value: 'Son' } });
    fireEvent.change(screen.getByLabelText(/Phone \*/i), { target: { value: '(512) 555-0202' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: 'client-1',
        input: expect.objectContaining({ name: 'Bob Smith', relationship: 'Son' }),
      })
    );
  });

  it('calls updateEmergencyContact on edit and removeEmergencyContact when >= 2 contacts exist', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const twoContacts: Client = {
      ...baseClient,
      emergencyContacts: [
        ...baseClient.emergencyContacts,
        {
          id: 'ec-2',
          name: 'Bob Smith',
          relationship: 'Son',
          phone: { number: '5125550202', type: 'HOME', canReceiveSMS: false },
          isPrimary: false,
          canMakeHealthcareDecisions: false,
        },
      ],
    };

    render(<EmergencyContactsCard client={twoContacts} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit emergency contact Bob Smith/i }));
    fireEvent.change(screen.getByLabelText(/Relationship \*/i), { target: { value: 'Brother' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));

    const removeBtn = screen.getByRole('button', { name: /Remove emergency contact Bob Smith/i });
    expect(removeBtn).not.toBeDisabled();
    fireEvent.click(removeBtn);
    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith({ clientId: 'client-1', contactId: 'ec-2' }));
    confirmSpy.mockRestore();
  });
});
