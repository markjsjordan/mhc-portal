import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { renderWithQueryClient } from '@/test/renderWithQueryClient';
import ClientIntakeWorkflow from '../ClientIntakeWorkflow';
import { findIntakeFormatError } from '../intake-payload';
import { ClientValidator } from '../../../../../../verticals/client-demographics/src/validation/client-validator';

const { createMutateAsync, updateMutateAsync, toastError } = vi.hoisted(() => ({
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { error: toastError, success: vi.fn() },
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'test-user', organizationId: 'test-org', branchIds: ['branch-1'] },
  }),
  useApiClient: () => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

vi.mock('@/verticals/client-demographics/hooks', () => ({
  useCreateClient: () => ({ mutateAsync: createMutateAsync }),
  useUpdateClient: () => ({ mutateAsync: updateMutateAsync }),
  useClients: () => ({ data: { items: [{ id: 'client-1', branchId: 'branch-1' }] } }),
  useBranches: () => ({ data: [{ id: 'branch-1', name: 'Main Branch', code: 'MB' }] }),
}));

const validEmergencyContacts = [{ name: 'Sam Smith', relationship: 'Son', phone: '(512) 555-0100' }];

const base = {
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1980-05-15',
  emergencyContacts: validEmergencyContacts,
  consents: { careAgreement: true, hipaa: true, financialResponsibility: true },
  signature: 'Jane Doe',
};

function renderAtReview(props: Record<string, unknown>) {
  renderWithQueryClient(
    <BrowserRouter>
      <ClientIntakeWorkflow {...props} />
    </BrowserRouter>
  );
  for (let i = 0; i < 4; i += 1) {
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
  }
  expect(screen.getByText('Review & Submit')).toBeInTheDocument();
}

const fullAddress = { line1: '1 Main', line2: 'Apt 2', city: 'Austin', state: 'TX', postalCode: '78701' };
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Submit & Create Client/i }));

describe('ClientIntakeWorkflow partial address safety (wdvf3acxnq)', () => {
  beforeEach(() => {
    createMutateAsync.mockReset();
    createMutateAsync.mockResolvedValue({ id: 'new-client-id' });
    updateMutateAsync.mockReset();
    updateMutateAsync.mockResolvedValue({ id: 'client-1' });
    toastError.mockReset();
  });

  it.each([
    ['line1', 'Street address is required'],
    ['city', 'City is required'],
    ['state', 'State is required'],
    ['postalCode', 'ZIP code is required'],
  ] as const)(
    'create mode: Next on step 1 is blocked with toast when %s is missing',
    (missing, expectedToast) => {
      const address: Record<string, string> = { ...fullAddress };
      delete address[missing];
      renderWithQueryClient(
        <BrowserRouter>
          <ClientIntakeWorkflow initialData={{ ...base, address }} />
        </BrowserRouter>
      );
      fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
      expect(toastError).toHaveBeenCalledWith(expectedToast);
      expect(screen.queryByText('Assessment')).toBeInTheDocument();
      expect(screen.queryByText('Review & Submit')).not.toBeInTheDocument();
    }
  );

  it('create mode: Next on step 1 advances when all 4 required address fields are present and line2 is blank', () => {
    const { line2: _line2, ...addressWithoutLine2 } = fullAddress;
    renderWithQueryClient(
      <BrowserRouter>
        <ClientIntakeWorkflow initialData={{ ...base, address: addressWithoutLine2 }} />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(toastError).not.toHaveBeenCalled();
  });

  it('edit mode: partial initialData.address is blocked on step 1 with toast', () => {
    renderWithQueryClient(
      <BrowserRouter>
        <ClientIntakeWorkflow
          isEditMode
          clientId="client-1"
          initialData={{ ...base, address: { line2: 'Apt 2' } }}
        />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(toastError).toHaveBeenCalledWith('Street address is required');
  });

  it('partial emergency contact (missing fields) does not throw and blocks advancing past Step 1', () => {
    renderWithQueryClient(
      <BrowserRouter>
        <ClientIntakeWorkflow
          initialData={{ ...base, address: fullAddress, emergencyContacts: [{ name: 'Bob', relationship: '', phone: '' }] }}
        />
      </BrowserRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(toastError).toHaveBeenCalledWith('Emergency contact relationship is required');
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('a server 400 rejection leaves the user on the form without an uncaught error', async () => {
    // The mutation hook's onError surfaces the server message; the component must not throw or navigate.
    createMutateAsync.mockRejectedValue(new Error('Invalid postal code'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    renderAtReview({ initialData: { ...base, address: fullAddress } });
    submit();
    await waitFor(() => expect(createMutateAsync).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText('Review & Submit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit & Create Client/i })).toBeInTheDocument();
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
  });

  it('payload for a full address passes the real server createClient schema', async () => {
    renderAtReview({ initialData: { ...base, address: fullAddress } });
    submit();
    await waitFor(() => expect(createMutateAsync).toHaveBeenCalledTimes(1));
    const payload = createMutateAsync.mock.calls[0]?.[0] as Record<string, unknown>;
    const withIds = { ...payload, organizationId: '11111111-1111-4111-8111-111111111111', branchId: '22222222-2222-4222-8222-222222222222' };
    const result = new ClientValidator().validateCreate(withIds as never);
    expect(result.success).toBe(true);
  });

  it('findIntakeFormatError tolerates partial address and contacts', () => {
    expect(findIntakeFormatError({ address: { line2: 'x' } as never })).toBeNull();
    expect(findIntakeFormatError({ emergencyContacts: [{ phone: '5125550100' } as never] })).toBeNull();
  });
});
