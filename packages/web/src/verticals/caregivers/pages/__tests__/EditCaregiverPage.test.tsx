/**
 * Tests for Edit Caregiver Page
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderWithQueryClient as render } from '@/test/renderWithQueryClient';
import userEvent from '@testing-library/user-event';
import { EditCaregiverPage } from '../EditCaregiverPage.js';
import { useCaregiver, useCaregiverApi } from '../../hooks/index.js';
import { toast } from 'sonner';
import type { Caregiver } from '../../types/index.js';

const mockNavigate = vi.fn();
const mockUpdateCaregiver = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../hooks/index.js', () => ({
  useCaregiver: vi.fn(),
  useCaregiverApi: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockCaregiver: Caregiver = {
  id: '123',
  organizationId: 'org-1',
  firstName: 'Sarah',
  lastName: 'Martinez',
  middleName: 'Ann',
  preferredName: 'Sarah',
  email: 'sarah@example.com',
  status: 'ACTIVE',
  employmentStatus: 'ACTIVE',
  role: 'CAREGIVER',
  employeeNumber: 'EMP-001',
  version: 1,
  primaryBranchId: 'branch-1',
  branchIds: ['branch-1'],
  hireDate: '2024-01-15T00:00:00.000Z',
  dateOfBirth: '1990-05-20T00:00:00.000Z',
  employmentType: 'FULL_TIME',
  primaryPhone: { number: '(555) 123-4567', type: 'MOBILE', canReceiveSMS: true },
  primaryAddress: {
    line1: '123 Main St',
    line2: '',
    city: 'San Francisco',
    state: 'CA',
    postalCode: '94102',
  },
  emergencyContacts: [
    { name: 'Jane Doe', relationship: 'Sister', phone: '(555) 987-6543' },
  ],
  credentials: [],
  training: [],
  payRate: { amount: 25, unit: 'HOURLY', effectiveDate: '2024-01-15T00:00:00.000Z' },
  complianceStatus: 'COMPLIANT',
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

function renderPage(initialPath = '/caregivers/123/edit') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/caregivers/:id/edit" element={<EditCaregiverPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('EditCaregiverPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useCaregiverApi as ReturnType<typeof vi.fn>).mockReturnValue({
      updateCaregiver: mockUpdateCaregiver,
    });
    (useCaregiver as ReturnType<typeof vi.fn>).mockReturnValue({
      data: mockCaregiver,
      isLoading: false,
      error: null,
      refetch: vi.fn().mockResolvedValue(undefined),
    });
  });

  test('renders loading state while fetching caregiver', () => {
    (useCaregiver as ReturnType<typeof vi.fn>).mockReturnValue({
      data: undefined,
      isLoading: true,
      error: null,
      refetch: vi.fn(),
    });

    const { container } = renderPage();
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();
  });

  test('renders error state when caregiver fails to load', () => {
    (useCaregiver as ReturnType<typeof vi.fn>).mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error('Network error'),
      refetch: vi.fn(),
    });

    renderPage();
    expect(screen.getByText('Network error')).toBeInTheDocument();
  });

  test('renders page heading and pre-populates form with caregiver data', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: /edit caregiver: sarah/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Martinez')).toBeInTheDocument();
    expect(screen.getByDisplayValue('sarah@example.com')).toBeInTheDocument();
  });

  test('disables save button until changes are made', () => {
    renderPage();

    const saveButton = screen.getByRole('button', { name: /save changes/i });
    expect(saveButton).toBeDisabled();
  });

  test('calls updateCaregiver API, shows toast, and navigates back on save', async () => {
    const user = userEvent.setup();
    mockUpdateCaregiver.mockResolvedValue(mockCaregiver);

    renderPage();

    const firstNameInput = screen.getByLabelText(/first name/i);
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Jennifer');

    const saveButton = screen.getByRole('button', { name: /save changes/i });
    await waitFor(() => {
      expect(saveButton).not.toBeDisabled();
    });

    await user.click(saveButton);

    await waitFor(() => {
      expect(mockUpdateCaregiver).toHaveBeenCalledWith(
        '123',
        expect.objectContaining({
          firstName: 'Jennifer',
          version: 1,
        })
      );
      expect(toast.success).toHaveBeenCalledWith('Caregiver updated successfully');
      expect(mockNavigate).toHaveBeenCalledWith('/caregivers/123');
    });
  });

  test('handles optimistic locking error', async () => {
    const user = userEvent.setup();
    const error = new Error('Optimistic lock failure') as Error & {
      response?: { data?: { error?: string; message?: string } };
    };
    error.response = {
      data: {
        error: 'OPTIMISTIC_LOCK_FAILURE',
        message: 'Record was modified by another user',
      },
    };
    mockUpdateCaregiver.mockRejectedValue(error);

    renderPage();

    const firstNameInput = screen.getByLabelText(/first name/i);
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Jennifer');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'Record was modified by another user. Please refresh and try again.'
      );
    });
  });

  test('handles general validation error', async () => {
    const user = userEvent.setup();
    const error = new Error('Validation error') as Error & {
      response?: { data?: { message?: string } };
    };
    error.response = {
      data: { message: 'Invalid email format' },
    };
    mockUpdateCaregiver.mockRejectedValue(error);

    renderPage();

    const firstNameInput = screen.getByLabelText(/first name/i);
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Jennifer');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Invalid email format');
    });
  });

  test('shows loading state during save', async () => {
    const user = userEvent.setup();
    let resolveSave!: (value: unknown) => void;
    const pendingSave = new Promise((resolve) => {
      resolveSave = resolve;
    });
    mockUpdateCaregiver.mockReturnValue(pendingSave);

    renderPage();

    const firstNameInput = screen.getByLabelText(/first name/i);
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Jennifer');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /saving/i })).toBeInTheDocument();
    });

    resolveSave(mockCaregiver);
  });

  test('cancels without confirmation when no changes were made', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');

    renderPage();

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/caregivers/123');
    confirmSpy.mockRestore();
  });

  test('prompts to discard unsaved changes on cancel', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    renderPage();

    const firstNameInput = screen.getByLabelText(/first name/i);
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Jennifer');

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved changes?');
    expect(mockNavigate).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/caregivers/123');

    confirmSpy.mockRestore();
  });
});
