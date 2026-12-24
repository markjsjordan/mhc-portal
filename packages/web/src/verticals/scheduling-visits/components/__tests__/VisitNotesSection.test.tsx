import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VisitNotesSection } from '../VisitNotesSection';

const mockCreateMutateAsync = vi.fn();
const mockUpdateMutateAsync = vi.fn();
const mockRefetch = vi.fn();
const mockUseVisitNotes = vi.fn();
const mockUsePermissions = vi.fn();
const mockUseAuth = vi.fn();
const mockUseSectionAccess = vi.fn();

vi.mock('../../hooks/useVisits', () => ({
  useVisitNotes: (...args: unknown[]) => mockUseVisitNotes(...args),
  useCreateVisitNote: () => ({
    mutateAsync: mockCreateMutateAsync,
    isPending: false,
  }),
  useUpdateVisitNote: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: false,
  }),
}));

vi.mock('@/core/hooks', () => ({
  usePermissions: () => mockUsePermissions(),
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/core/hooks/permissions', () => ({
  useSectionAccess: (...args: unknown[]) => mockUseSectionAccess(...args),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock shadcn Select with native <select> for reliable unit testing in jsdom
vi.mock('@/components/ui/select.js', () => ({
  Select: ({
    value,
    onValueChange,
    disabled,
    children,
  }: {
    value?: string;
    onValueChange?: (val: string) => void;
    disabled?: boolean;
    children: React.ReactNode;
  }) => {
    const triggerChild = React.Children.toArray(children).find(
      (child): child is React.ReactElement<{ 'data-testid'?: string; id?: string }> =>
        React.isValidElement(child) &&
        Boolean((child.props as { 'data-testid'?: string })['data-testid'])
    );
    const contentChild = React.Children.toArray(children).find(
      (child): child is React.ReactElement<{ children?: React.ReactNode }> =>
        React.isValidElement(child) &&
        !(child.props as { 'data-testid'?: string })['data-testid']
    );

    return (
      <select
        id={triggerChild?.props.id}
        data-testid={triggerChild?.props['data-testid']}
        value={value}
        disabled={disabled}
        onChange={(e) => onValueChange?.(e.target.value)}
      >
        {contentChild?.props.children}
      </select>
    );
  },
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({
    value,
    disabled,
    children,
  }: {
    value: string;
    disabled?: boolean;
    children: React.ReactNode;
  }) => (
    <option value={value} disabled={disabled}>
      {children}
    </option>
  ),
}));

describe('VisitNotesSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 'user-1', name: 'Jane Caregiver', roles: ['CAREGIVER'] },
    });
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });
    mockUseSectionAccess.mockReturnValue({
      canWrite: true,
      readOnly: false,
    });
    mockUseVisitNotes.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });
  });

  it('renders empty state when there are no notes', () => {
    render(<VisitNotesSection visitId="visit-1" />);
    const section = screen.getByTestId('visit-notes-section');
    expect(section).toBeInTheDocument();
    expect(section).toHaveAttribute('id', 'visit-notes');
    expect(screen.getByTestId('visit-notes-empty')).toHaveTextContent(
      'No notes have been added to this visit yet.'
    );
    expect(screen.getByTestId('visit-notes-count')).toHaveTextContent('0');
  });

  it('renders existing notes with author, category, and visibility badge', () => {
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-1',
          visitId: 'visit-1',
          noteType: 'CLINICAL',
          noteText: 'Client vitals were normal.',
          visibility: 'INTERNAL',
          authorName: 'Jane Coordinator',
          createdAt: '2026-11-22T12:00:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.getByTestId('visit-notes-count')).toHaveTextContent('1');
    const noteItem = screen.getByTestId('visit-note-item');
    expect(noteItem).toHaveTextContent('Client vitals were normal.');
    expect(noteItem).toHaveTextContent('Jane Coordinator');
    expect(noteItem).toHaveTextContent('Clinical');
    expect(screen.getByTestId('visit-note-visibility-badge')).toHaveTextContent('Internal Only');
  });

  it('submits a new note with default INTERNAL visibility and clears the input', async () => {
    mockCreateMutateAsync.mockResolvedValueOnce({
      id: 'note-2',
      visitId: 'visit-1',
      noteType: 'GENERAL',
      noteText: 'Left spare keys with family.',
      visibility: 'INTERNAL',
      createdAt: '2026-11-22T12:05:00Z',
    });

    render(<VisitNotesSection visitId="visit-1" />);

    const input = screen.getByTestId('visit-note-input');
    const submit = screen.getByTestId('visit-note-submit');
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Left spare keys with family.' } });
    expect(submit).not.toBeDisabled();

    fireEvent.click(submit);

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-1',
        payload: {
          noteText: 'Left spare keys with family.',
          noteType: 'GENERAL',
          visibility: 'INTERNAL',
          isIncident: false,
        },
      });
    });

    await waitFor(() => {
      expect(input).toHaveValue('');
    });
  });

  it('submits FAMILY_VISIBLE when selected and resets visibility to INTERNAL', async () => {
    mockCreateMutateAsync.mockResolvedValueOnce({
      id: 'note-3',
      visitId: 'visit-1',
      noteType: 'GENERAL',
      noteText: 'Enjoyed afternoon walk.',
      visibility: 'FAMILY_VISIBLE',
      createdAt: '2026-11-22T12:10:00Z',
    });

    render(<VisitNotesSection visitId="visit-1" />);

    const visibilitySelect = screen.getByTestId('visit-note-visibility-select');
    fireEvent.change(visibilitySelect, { target: { value: 'FAMILY_VISIBLE' } });
    fireEvent.change(screen.getByTestId('visit-note-input'), {
      target: { value: 'Enjoyed afternoon walk.' },
    });
    fireEvent.click(screen.getByTestId('visit-note-submit'));

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-1',
        payload: {
          noteText: 'Enjoyed afternoon walk.',
          noteType: 'GENERAL',
          visibility: 'FAMILY_VISIBLE',
          isIncident: false,
        },
      });
    });

    await waitFor(() => {
      expect(visibilitySelect).toHaveValue('INTERNAL');
    });
  });

  it('locks visibility to INTERNAL when noteType is switched to INCIDENT', () => {
    render(<VisitNotesSection visitId="visit-1" />);

    const visibilitySelect = screen.getByTestId('visit-note-visibility-select');
    fireEvent.change(visibilitySelect, { target: { value: 'FAMILY_VISIBLE' } });
    expect(visibilitySelect).toHaveValue('FAMILY_VISIBLE');

    const typeSelect = screen.getByTestId('visit-note-type-select');
    fireEvent.change(typeSelect, { target: { value: 'INCIDENT' } });

    expect(visibilitySelect).toHaveValue('INTERNAL');
    expect(visibilitySelect).toBeDisabled();
    expect(
      screen.getByText('Incident notes are strictly internal to the care team.')
    ).toBeInTheDocument();
  });

  it('filters notes by visibility using filter pills', () => {
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-int',
          visitId: 'visit-1',
          noteType: 'CLINICAL',
          noteText: 'Internal handoff note',
          visibility: 'INTERNAL',
          authorName: 'Nurse A',
          createdAt: '2026-11-22T12:00:00Z',
        },
        {
          id: 'note-fam',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Family update note',
          visibility: 'FAMILY_VISIBLE',
          authorName: 'Caregiver B',
          createdAt: '2026-11-22T12:05:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.getAllByTestId('visit-note-item')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('visit-notes-filter-internal'));
    expect(screen.getAllByTestId('visit-note-item')).toHaveLength(1);
    expect(screen.getByText('Internal handoff note')).toBeInTheDocument();
    expect(screen.queryByText('Family update note')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('visit-notes-filter-family'));
    expect(screen.getAllByTestId('visit-note-item')).toHaveLength(1);
    expect(screen.getByText('Family update note')).toBeInTheDocument();
    expect(screen.queryByText('Internal handoff note')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('visit-notes-filter-all'));
    expect(screen.getAllByTestId('visit-note-item')).toHaveLength(2);
  });

  it('toggles visibility and saves inline edits via useUpdateVisitNote', async () => {
    mockUpdateMutateAsync.mockResolvedValue({
      id: 'note-1',
      visitId: 'visit-1',
      noteType: 'GENERAL',
      noteText: 'Updated note text',
      visibility: 'FAMILY_VISIBLE',
      createdAt: '2026-11-22T12:00:00Z',
    });

    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-1',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Original note text',
          visibility: 'INTERNAL',
          createdBy: 'user-1',
          isLocked: false,
          authorName: 'Jane Caregiver',
          createdAt: '2026-11-22T12:00:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);

    const toggleBtn = screen.getByTestId('visit-note-toggle-visibility');
    expect(toggleBtn).toHaveTextContent('Share with Family');
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-1',
        noteId: 'note-1',
        payload: { visibility: 'FAMILY_VISIBLE' },
      });
    });

    fireEvent.click(screen.getByTestId('visit-note-edit-btn'));
    expect(screen.getByTestId('visit-note-edit-form')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('visit-note-edit-input'), {
      target: { value: 'Updated note text' },
    });
    fireEvent.change(screen.getByTestId('visit-note-edit-visibility-select'), {
      target: { value: 'FAMILY_VISIBLE' },
    });
    fireEvent.click(screen.getByTestId('visit-note-edit-save'));

    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        visitId: 'visit-1',
        noteId: 'note-1',
        payload: {
          noteText: 'Updated note text',
          noteType: 'GENERAL',
          visibility: 'FAMILY_VISIBLE',
          isIncident: false,
        },
      });
    });
  });

  it('hides edit and toggle controls and shows Locked badge for locked notes', () => {
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-locked',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Historical locked note',
          visibility: 'FAMILY_VISIBLE',
          createdBy: 'user-1',
          isLocked: true,
          authorName: 'Jane Caregiver',
          createdAt: '2026-11-20T12:00:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.getByTestId('visit-note-locked-badge')).toHaveTextContent('Locked');
    expect(screen.queryByTestId('visit-note-edit-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-note-toggle-visibility')).not.toBeInTheDocument();
  });

  it('hides the add-note form when user lacks write access', () => {
    mockUseSectionAccess.mockReturnValue({
      canWrite: false,
      readOnly: true,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.queryByTestId('visit-note-form')).not.toBeInTheDocument();
  });

  it('hides add and edit controls for FAMILY/CLIENT roles even if section access allows write', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('FAMILY'),
    });
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-fam',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Shared family summary',
          visibility: 'FAMILY_VISIBLE',
          authorName: 'Jane Caregiver',
          createdAt: '2026-11-22T12:00:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.queryByTestId('visit-note-form')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-note-edit-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-note-toggle-visibility')).not.toBeInTheDocument();
  });

  it('filters out INTERNAL notes and hides filter pills for FAMILY role (VIS-04)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => false,
      hasAnyRole: (roles: string[]) => roles.includes('FAMILY'),
    });
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-int',
          visitId: 'visit-1',
          noteType: 'CLINICAL',
          noteText: 'Confidential internal clinical note',
          visibility: 'INTERNAL',
          authorName: 'Nurse A',
          createdAt: '2026-11-22T12:00:00Z',
        },
        {
          id: 'note-fam',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Shared family summary',
          visibility: 'FAMILY_VISIBLE',
          authorName: 'Caregiver B',
          createdAt: '2026-11-22T12:05:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    expect(screen.getByTestId('visit-notes-count')).toHaveTextContent('1');
    expect(screen.getByText('Shared family summary')).toBeInTheDocument();
    expect(screen.queryByText('Confidential internal clinical note')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-notes-filter-all')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-notes-filter-internal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-notes-filter-family')).not.toBeInTheDocument();
  });

  it('renders distinct amber vs emerald color badges for Internal Only and Family-Visible notes (VIS-07)', () => {
    mockUseVisitNotes.mockReturnValue({
      data: [
        {
          id: 'note-int',
          visitId: 'visit-1',
          noteType: 'CLINICAL',
          noteText: 'Internal handoff note',
          visibility: 'INTERNAL',
          authorName: 'Nurse A',
          createdAt: '2026-11-22T12:00:00Z',
        },
        {
          id: 'note-fam',
          visitId: 'visit-1',
          noteType: 'GENERAL',
          noteText: 'Family update note',
          visibility: 'FAMILY_VISIBLE',
          authorName: 'Caregiver B',
          createdAt: '2026-11-22T12:05:00Z',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: mockRefetch,
    });

    render(<VisitNotesSection visitId="visit-1" />);
    const badges = screen.getAllByTestId('visit-note-visibility-badge');
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveTextContent('Internal Only');
    expect(badges[0].className).toContain('bg-amber-50');
    expect(badges[1]).toHaveTextContent('Family-Visible');
    expect(badges[1].className).toContain('bg-emerald-50');
  });
});
