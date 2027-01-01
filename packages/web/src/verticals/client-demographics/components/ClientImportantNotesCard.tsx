import React, { useState } from 'react';
import { StickyNote, Plus, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Label } from '@/components/ui/label.js';
import { Textarea } from '@/components/ui/textarea.js';
import { LoadingSpinner, ErrorMessage } from '@/core/components';
import { usePermissions, useSectionAccess } from '@/core/hooks';
import {
  useClientImportantNotes,
  useAddClientImportantNote,
  useUpdateClientImportantNote,
} from '../hooks';
import type { ClientImportantNote } from '../types';

const MAX_NOTE_LENGTH = 5000;

interface ClientImportantNotesCardProps {
  clientId: string;
}

function formatNoteTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const ClientImportantNotesCard: React.FC<ClientImportantNotesCardProps> = ({
  clientId,
}) => {
  const { canAny } = usePermissions();
  const { canWrite } = useSectionAccess('clients');
  const editable = canAny(['clients:update', 'clients:write']) && canWrite !== false;

  const { data: notes = [], isLoading, error, refetch } = useClientImportantNotes(clientId);
  const addNote = useAddClientImportantNote();
  const updateNote = useUpdateClientImportantNote();

  const [mode, setMode] = useState<'idle' | 'add' | 'edit'>('idle');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const openAddForm = () => {
    setMode('add');
    setEditingNoteId(null);
    setContent('');
    setValidationError(null);
  };

  const openEditForm = (note: ClientImportantNote) => {
    setMode('edit');
    setEditingNoteId(note.id);
    setContent(note.content);
    setValidationError(null);
  };

  const closeForm = () => {
    setMode('idle');
    setEditingNoteId(null);
    setContent('');
    setValidationError(null);
  };

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) {
      setValidationError('Note content is required.');
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setValidationError(`Note must be ${MAX_NOTE_LENGTH} characters or fewer.`);
      return;
    }

    setValidationError(null);
    try {
      if (mode === 'add') {
        await addNote.mutateAsync({ clientId, input: { content: trimmed } });
      } else if (mode === 'edit' && editingNoteId) {
        await updateNote.mutateAsync({
          clientId,
          noteId: editingNoteId,
          input: { content: trimmed },
        });
      }
      closeForm();
    } catch {
      // Handled by mutation onError toast
    }
  };

  const isSaving = addNote.isPending || updateNote.isPending;

  return (
    <Card data-testid="client-important-notes-card">
      <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-2">
          <StickyNote className="h-5 w-5 text-amber-600" />
          <CardTitle className="text-lg font-medium">Important Notes</CardTitle>
        </div>
        {editable && mode === 'idle' && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="add-important-note-btn"
            onClick={openAddForm}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Note
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {mode !== 'idle' && (
          <form onSubmit={handleSubmit} className="space-y-3 rounded-md border p-3 bg-muted/30">
            <div className="space-y-1.5">
              <Label htmlFor="important-note-content">Important Note</Label>
              <Textarea
                id="important-note-content"
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                maxLength={MAX_NOTE_LENGTH}
                rows={4}
                placeholder="Enter important clinical, safety, or operational guidance for staff..."
                disabled={isSaving}
              />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {validationError ? (
                    <span role="alert" className="text-destructive font-medium">
                      {validationError}
                    </span>
                  ) : (
                    'Visible to authorized staff only.'
                  )}
                </span>
                <span>
                  {content.length} / {MAX_NOTE_LENGTH}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={closeForm} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSaving}>
                {mode === 'add' ? 'Save Note' : 'Update Note'}
              </Button>
            </div>
          </form>
        )}

        {(() => {
          if (isLoading) {
            return (
              <div className="flex justify-center py-4">
                <LoadingSpinner size="sm" />
              </div>
            );
          }
          if (error) {
            return (
              <ErrorMessage
                message={(error as Error).message || 'Failed to load important notes'}
                retry={() => {
                  void refetch();
                }}
              />
            );
          }
          if (notes.length === 0) {
            return (
              <p className="text-sm text-muted-foreground">
                No important notes recorded for this client yet.
              </p>
            );
          }
          return (
          <ul className="space-y-3">
            {notes.map((note) => {
              const isEdited =
                note.updatedAt &&
                note.createdAt &&
                new Date(note.updatedAt).getTime() !== new Date(note.createdAt).getTime();

              return (
                <li
                  key={note.id}
                  data-testid="important-note-item"
                  className="rounded-md border p-3 space-y-2 bg-background"
                >
                  <p className="text-sm text-foreground whitespace-pre-wrap break-words">
                    {note.content}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground">{note.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={note.createdAt}>{formatNoteTimestamp(note.createdAt)}</time>
                      {isEdited && <span className="italic">(Edited)</span>}
                    </div>
                    {editable && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        aria-label="Edit note"
                        onClick={() => openEditForm(note)}
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit Note
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          );
        })()}
      </CardContent>
    </Card>
  );
};
