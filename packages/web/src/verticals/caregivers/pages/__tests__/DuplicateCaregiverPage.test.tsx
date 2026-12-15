/**
 * Tests for Duplicate Caregiver Page
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderWithQueryClient as render } from '@/test/renderWithQueryClient';
import userEvent from '@testing-library/user-event';
import { DuplicateCaregiverPage } from '../DuplicateCaregiverPage.js';
import { useCaregiver, useCaregiverApi } from '../../hooks/index.js';
import { toast } from 'sonner';
import type { Caregiver } from '../../types/index.js';

const mockNavigate = vi.fn();
const mockDuplicateCaregiver = vi.fn();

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
  primaryPhone: { number: '5551234567', type: 'MOBILE', canReceiveSMS: true },
  primaryAddress: { line1: '123 Main St', city: 'San Francisco', state: 'CA', postalCode: '94102' },
  emergencyContacts: [],
  credentials: [],
  training: [],
  payRate: { amount: 25, unit: 'HOURLY', effectiveDate: '2024-01-15T00:00:00.000Z' },
  complianceStatus: 'COMPLIANT',
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

function renderPage(initialPath = '/caregivers/123/duplicate') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/caregivers/:id/duplicate" element={<DuplicateCaregiverPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('DuplicateCaregiverPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useCaregiverApi as ReturnType<typeof vi.fn>).mockReturnValue({
      duplicateCaregiver: mockDuplicateCaregiver,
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
      error: new Error('Failed to load'),
      refetch: vi.fn(),
    });

    renderPage();
    expect(screen.getByText('Failed to load')).toBeInTheDocument();
  });

  test('renders page heading, source info, and pre-populated name fields', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: /duplicate caregiver/i })).toBeInTheDocument();
    expect(screen.getByText(/Sarah Martinez/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Sarah')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Martinez-Copy')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /new status/i })).toHaveTextContent(
      'Pending Onboarding'
    );
  });

  test('has default field checkboxes and respects SHOW_CAREGIVER_CREDENTIALS', () => {
    renderPage();

    expect(screen.getByRole('checkbox', { name: /skills & competencies/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /work preferences/i })).toBeChecked();
    expect(
      screen.queryByRole('checkbox', { name: /certifications & credentials/i })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /availability pattern/i })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /employment history/i })).not.toBeChecked();
  });

  test('validates required employee number and email', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /create duplicate/i }));
    expect(toast.error).toHaveBeenCalledWith('Employee number is required');

    const employeeInput = screen.getByPlaceholderText(/e.g., EMP-2024-999/);
    await user.type(employeeInput, 'EMP-2024-999');
    await user.click(screen.getByRole('button', { name: /create duplicate/i }));
    expect(toast.error).toHaveBeenCalledWith('Email is required');
  });

  test('calls duplicateCaregiver API and navigates to new caregiver on success', async () => {
    const user = userEvent.setup();
    const newCaregiver = { ...mockCaregiver, id: 'new-id', employeeNumber: 'EMP-999' };
    mockDuplicateCaregiver.mockResolvedValue(newCaregiver);

    renderPage();

    await user.type(screen.getByPlaceholderText(/e.g., EMP-2024-999/), 'EMP-2024-999');
    await user.type(screen.getByLabelText(/new email/i), 'sarah.copy@example.com');
    await user.click(screen.getByRole('button', { name: /create duplicate/i }));

    await waitFor(() => {
      expect(mockDuplicateCaregiver).toHaveBeenCalledWith(
        '123',
        expect.objectContaining({
          newEmployeeNumber: 'EMP-2024-999',
          newFirstName: 'Sarah',
          newLastName: 'Martinez-Copy',
          newEmail: 'sarah.copy@example.com',
          newStatus: 'PENDING_ONBOARDING',
        })
      );
      expect(toast.success).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/caregivers/new-id');
    });
  });

  test('shows error on duplicate email', async () => {
    const user = userEvent.setup();
    const error = new Error('Duplicate email') as Error & {
      response?: { data?: { error?: string; message?: string } };
    };
    error.response = {
      data: { error: 'DUPLICATE_EMAIL', message: 'Email already in use' },
    };
    mockDuplicateCaregiver.mockRejectedValue(error);

    renderPage();

    await user.type(screen.getByPlaceholderText(/e.g., EMP-2024-999/), 'EMP-999');
    await user.type(screen.getByLabelText(/new email/i), 'existing@example.com');
    await user.click(screen.getByRole('button', { name: /create duplicate/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Email already in use');
    });
  });

  test('toggles field checkboxes and allows changing status dropdown', async () => {
    const user = userEvent.setup();
    renderPage();

    const skillsCheckbox = screen.getByRole('checkbox', { name: /skills & competencies/i });
    expect(skillsCheckbox).toBeChecked();
    await user.click(skillsCheckbox);
    expect(skillsCheckbox).not.toBeChecked();

    const statusSelect = screen.getByRole('combobox', { name: /new status/i });
    fireEvent.keyDown(statusSelect, { key: 'ArrowDown' });
    const option = await screen.findByRole('option', { name: /^Active$/ });
    fireEvent.click(option);
    expect(statusSelect).toHaveTextContent('Active');
  });

  test('navigates back to caregiver detail on cancel', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/caregivers/123');
  });
});
