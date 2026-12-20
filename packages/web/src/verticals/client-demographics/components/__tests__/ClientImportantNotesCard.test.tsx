import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ClientImportantNotesCard } from '../ClientImportantNotesCard';
import type { ClientImportantNote } from '../../types';

let mockCanAny = true;
let mockCanWrite = true;
let mockNotes: ClientImportantNote[] = [];
const mockAddMutateAsync = vi.fn();
const mockUpdateMutateAsync = vi.fn();

vi.mock('@/core/hooks', () => ({
  usePermissions: () => ({ canAny: () => mockCanAny }),
  useSectionAccess: () => ({ canWrite: mockCanWrite, readOnly: !mockCanWrite }),
}));

vi.mock('../../hooks', () => ({
  useClientImportantNotes: () => ({
    data: mockNotes,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  useAddClientImportantNote: () => ({
    mutateAsync: mockAddMutateAsync,
    isPending: false,
  }),
  useUpdateClientImportantNote: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: false,
  }),
}));

const sampleNote: ClientImportantNote = {
  id: 'note-1',
  clientId: 'client-1',
  organizationId: 'org-1',
  content: 'Use side gate; dog in backyard',
  createdBy: 'user-1',
  authorName: 'Jane Coordinator',
  updatedBy: null,
  updatedByName: null,
  createdAt: '2026-12-19T10:00:00.000Z',
  updatedAt: '2026-12-19T10:00:00.000Z',
};

describe('ClientImportantNotesCard', () => {
  beforeEach(() => {
    mockCanAny = true;
    mockCanWrite = true;
    mockNotes = [];
    mockAddMutateAsync.mockReset().mockResolvedValue(sampleNote);
    mockUpdateMutateAsync.mockReset().mockResolvedValue({
      ...sampleNote,
      content: 'Updated gate code 4321',
      updatedAt: '2026-12-19T11:00:00.000Z',
    });
  });

  it('renders empty state when there are no notes', () => {
    render(<ClientImportantNotesCard clientId="client-1" />);
    expect(screen.getByTestId('client-important-notes-card')).toBeInTheDocument();
    expect(
      screen.getByText('No important notes recorded for this client yet.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('add-important-note-btn')).toBeInTheDocument();
  });

  it('renders notes with author name, timestamp, and (Edited) indicator when updated', () => {
    mockNotes = [
      sampleNote,
      {
        ...sampleNote,
        id: 'note-2',
        content: 'Edited note content',
        updatedAt: '2026-12-19T12:00:00.000Z',
      },
    ];
    render(<ClientImportantNotesCard clientId="client-1" />);
    expect(screen.getAllByTestId('important-note-item')).toHaveLength(2);
    expect(screen.getByText('Use side gate; dog in backyard')).toBeInTheDocument();
    expect(screen.getAllByText('Jane Coordinator')).toHaveLength(2);
    expect(screen.getByText('(Edited)')).toBeInTheDocument();
    // Ensure edit button does not have bare accessible name "Edit"
    expect(screen.queryAllByRole('button', { name: /^edit$/i })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /edit note/i })).toHaveLength(2);
  });

  it('validates blank input and submits a new note', async () => {
    render(<ClientImportantNotesCard clientId="client-1" />);
    fireEvent.click(screen.getByTestId('add-important-note-btn'));

    fireEvent.click(screen.getByRole('button', { name: /save note/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Note content is required.');
    expect(mockAddMutateAsync).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Important Note'), {
      target: { value: '  Allergic to latex  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save note/i }));

    await waitFor(() => {
      expect(mockAddMutateAsync).toHaveBeenCalledWith({
        clientId: 'client-1',
        input: { content: 'Allergic to latex' },
      });
    });
  });

  it('edits an existing note', async () => {
    mockNotes = [sampleNote];
    render(<ClientImportantNotesCard clientId="client-1" />);

    fireEvent.click(screen.getByRole('button', { name: /edit note/i }));
    const textarea = screen.getByLabelText('Important Note') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Use side gate; dog in backyard');

    fireEvent.change(textarea, { target: { value: 'Updated gate code 4321' } });
    fireEvent.click(screen.getByRole('button', { name: /update note/i }));

    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        clientId: 'client-1',
        noteId: 'note-1',
        input: { content: 'Updated gate code 4321' },
      });
    });
  });

  it('hides Add and Edit controls when user lacks write permissions', () => {
    mockCanAny = false;
    mockNotes = [sampleNote];
    render(<ClientImportantNotesCard clientId="client-1" />);

    expect(screen.queryByTestId('add-important-note-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit note/i })).not.toBeInTheDocument();
    expect(screen.getByText('Use side gate; dog in backyard')).toBeInTheDocument();
  });
});
