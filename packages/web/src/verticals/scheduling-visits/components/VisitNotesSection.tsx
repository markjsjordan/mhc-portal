import React, { useState } from 'react';
import {
  MessageSquare,
  Send,
  Loader2,
  User,
  Clock,
  Lock,
  Eye,
  EyeOff,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { Textarea } from '@/components/ui/textarea.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';
import { useAuth, usePermissions } from '@/core/hooks';
import { useSectionAccess } from '@/core/hooks/permissions';
import { useVisitNotes, useCreateVisitNote, useUpdateVisitNote } from '../hooks/useVisits';
import type { VisitNoteItem, VisitNoteType, VisitNoteVisibility } from '../services/visit-api';
import { toast } from 'sonner';

export interface VisitNotesSectionProps {
  visitId: string;
}

type VisibilityFilter = 'ALL' | VisitNoteVisibility;

const NOTE_TYPE_LABELS: Record<VisitNoteType, string> = {
  GENERAL: 'General',
  CLINICAL: 'Clinical',
  TASK: 'Task',
  INCIDENT: 'Incident',
};

const NOTE_TYPE_STYLES: Record<VisitNoteType, string> = {
  GENERAL: 'bg-slate-100 text-slate-800 border-slate-200',
  CLINICAL: 'bg-blue-100 text-blue-800 border-blue-200',
  TASK: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  INCIDENT: 'bg-red-100 text-red-800 border-red-200',
};

const ELEVATED_STAFF_ROLES = [
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'BRANCH_ADMIN',
  'ADMINISTRATOR',
  'COORDINATOR',
  'SCHEDULER',
  'SUPERVISOR',
];

const formatNoteTimestamp = (isoString: string): string => {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
};

export const VisitNotesSection: React.FC<VisitNotesSectionProps> = ({ visitId }) => {
  const [noteText, setNoteText] = useState('');
  const [noteType, setNoteType] = useState<VisitNoteType>('GENERAL');
  const [visibility, setVisibility] = useState<VisitNoteVisibility>('INTERNAL');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('ALL');

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [editNoteType, setEditNoteType] = useState<VisitNoteType>('GENERAL');
  const [editVisibility, setEditVisibility] = useState<VisitNoteVisibility>('INTERNAL');

  const { user } = useAuth();
  const { can, hasAnyRole } = usePermissions();
  const { canWrite } = useSectionAccess('notes');

  const isFamilyOrClient = hasAnyRole(['FAMILY', 'FAMILY_MEMBER', 'CLIENT']);
  const isElevatedStaff = hasAnyRole(ELEVATED_STAFF_ROLES);

  const canAddNote =
    !isFamilyOrClient &&
    canWrite &&
    (can('notes:create') ||
      can('notes:*') ||
      can('visit_notes:create') ||
      can('visit_notes:*') ||
      can('visits:update') ||
      can('visits:*') ||
      can('schedules:update') ||
      can('schedules:*') ||
      hasAnyRole([
        ...ELEVATED_STAFF_ROLES,
        'CAREGIVER',
        'NURSE',
        'NURSE_RN',
        'NURSE_LPN',
        'CLINICAL',
      ]));

  const { data: notes = [], isLoading, isError, refetch } = useVisitNotes(visitId);
  const createNoteMutation = useCreateVisitNote();
  const updateNoteMutation = useUpdateVisitNote();

  const handleNoteTypeChange = (nextType: VisitNoteType) => {
    setNoteType(nextType);
    if (nextType === 'INCIDENT') {
      setVisibility('INTERNAL');
    }
  };

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) return;

    const effectiveVisibility: VisitNoteVisibility =
      noteType === 'INCIDENT' ? 'INTERNAL' : visibility;

    try {
      await createNoteMutation.mutateAsync({
        visitId,
        payload: {
          noteText: trimmed,
          noteType,
          visibility: effectiveVisibility,
          isIncident: noteType === 'INCIDENT',
          ...(noteType === 'INCIDENT' ? { incidentSeverity: 'MEDIUM' as const } : {}),
        },
      });
      setNoteText('');
      setNoteType('GENERAL');
      setVisibility('INTERNAL');
      toast.success('Note added to visit');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add note';
      toast.error(message);
    }
  };

  const handleStartEdit = (note: VisitNoteItem) => {
    setEditingNoteId(note.id);
    setEditNoteText(note.noteText);
    setEditNoteType(note.noteType);
    setEditVisibility(note.noteType === 'INCIDENT' ? 'INTERNAL' : note.visibility);
  };

  const handleCancelEdit = () => {
    setEditingNoteId(null);
    setEditNoteText('');
    setEditNoteType('GENERAL');
    setEditVisibility('INTERNAL');
  };

  const handleEditNoteTypeChange = (nextType: VisitNoteType) => {
    setEditNoteType(nextType);
    if (nextType === 'INCIDENT') {
      setEditVisibility('INTERNAL');
    }
  };

  const handleSaveEdit = async (e: React.SyntheticEvent, noteId: string) => {
    e.preventDefault();
    const trimmed = editNoteText.trim();
    if (!trimmed) return;

    const effectiveVisibility: VisitNoteVisibility =
      editNoteType === 'INCIDENT' ? 'INTERNAL' : editVisibility;

    try {
      await updateNoteMutation.mutateAsync({
        visitId,
        noteId,
        payload: {
          noteText: trimmed,
          noteType: editNoteType,
          visibility: effectiveVisibility,
          isIncident: editNoteType === 'INCIDENT',
          ...(editNoteType === 'INCIDENT' ? { incidentSeverity: 'MEDIUM' as const } : {}),
        },
      });
      handleCancelEdit();
      toast.success('Visit note updated');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update note';
      toast.error(message);
    }
  };

  const handleToggleVisibility = async (note: VisitNoteItem) => {
    const nextVisibility: VisitNoteVisibility =
      note.visibility === 'FAMILY_VISIBLE' ? 'INTERNAL' : 'FAMILY_VISIBLE';

    try {
      await updateNoteMutation.mutateAsync({
        visitId,
        noteId: note.id,
        payload: {
          visibility: nextVisibility,
        },
      });
      toast.success(
        nextVisibility === 'FAMILY_VISIBLE'
          ? 'Note shared with family'
          : 'Note set to internal only'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update note visibility';
      toast.error(message);
    }
  };

  const visibleNotes = isFamilyOrClient
    ? notes.filter((note) => note.visibility === 'FAMILY_VISIBLE')
    : notes;

  const filteredNotes = visibleNotes.filter((note) => {
    if (visibilityFilter === 'ALL') return true;
    return note.visibility === visibilityFilter;
  });

  const internalCount = visibleNotes.filter((note) => note.visibility === 'INTERNAL').length;
  const familyVisibleCount = visibleNotes.filter(
    (note) => note.visibility === 'FAMILY_VISIBLE'
  ).length;

  return (
    <section
      id="visit-notes"
      className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden"
      data-testid="visit-notes-section"
      aria-labelledby="visit-notes-heading"
    >
      <div className="p-4 border-b border-gray-100 bg-gray-50/70 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-blue-600" />
          <h2 id="visit-notes-heading" className="text-sm font-bold text-gray-900">
            Visit Notes &amp; Comments
          </h2>
          <Badge variant="secondary" className="text-xs" data-testid="visit-notes-count">
            {visibleNotes.length}
          </Badge>
        </div>
        <p className="text-xs text-gray-500">
          {isFamilyOrClient
            ? 'Family-visible care updates'
            : 'Caregiver, coordinator & admin notes'}
        </p>
      </div>

      <div className="p-5 space-y-5">
        {canAddNote && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" data-testid="visit-note-form">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="visit-note-input" className="text-xs font-semibold text-gray-700">
                Add a note
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="visit-note-type-select" className="text-xs text-gray-500">
                    Category:
                  </label>
                  <Select
                    value={noteType}
                    onValueChange={(value) => handleNoteTypeChange(value as VisitNoteType)}
                    disabled={createNoteMutation.isPending}
                  >
                    <SelectTrigger
                      id="visit-note-type-select"
                      data-testid="visit-note-type-select"
                      className="h-8 w-[130px] text-xs"
                    >
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GENERAL">General</SelectItem>
                      <SelectItem value="CLINICAL">Clinical</SelectItem>
                      <SelectItem value="TASK">Task</SelectItem>
                      <SelectItem value="INCIDENT">Incident</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="visit-note-visibility-select" className="text-xs text-gray-500">
                    Visibility:
                  </label>
                  <Select
                    value={noteType === 'INCIDENT' ? 'INTERNAL' : visibility}
                    onValueChange={(value) => setVisibility(value as VisitNoteVisibility)}
                    disabled={createNoteMutation.isPending || noteType === 'INCIDENT'}
                  >
                    <SelectTrigger
                      id="visit-note-visibility-select"
                      data-testid="visit-note-visibility-select"
                      className="h-8 w-[195px] text-xs"
                    >
                      <SelectValue placeholder="Visibility" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INTERNAL">Internal Only (Care Team)</SelectItem>
                      <SelectItem value="FAMILY_VISIBLE" disabled={noteType === 'INCIDENT'}>
                        Family-Visible Summary
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {noteType === 'INCIDENT' && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                Incident notes are strictly internal to the care team.
              </p>
            )}

            <Textarea
              id="visit-note-input"
              data-testid="visit-note-input"
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Write a visit note, care observation, or handoff comment..."
              className="resize-y text-sm"
              disabled={createNoteMutation.isPending}
            />

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                data-testid="visit-note-submit"
                disabled={createNoteMutation.isPending || noteText.trim().length === 0}
              >
                {createNoteMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 mr-2" />
                    Add Note
                  </>
                )}
              </Button>
            </div>
          </form>
        )}

        <div className="border-t border-gray-100 pt-4 space-y-3">
          {!isLoading && !isError && !isFamilyOrClient && visibleNotes.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant={visibilityFilter === 'ALL' ? 'default' : 'outline'}
                className="h-7 text-xs"
                data-testid="visit-notes-filter-all"
                onClick={() => setVisibilityFilter('ALL')}
              >
                All ({visibleNotes.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={visibilityFilter === 'INTERNAL' ? 'default' : 'outline'}
                className="h-7 text-xs"
                data-testid="visit-notes-filter-internal"
                onClick={() => setVisibilityFilter('INTERNAL')}
              >
                Internal Only ({internalCount})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={visibilityFilter === 'FAMILY_VISIBLE' ? 'default' : 'outline'}
                className="h-7 text-xs"
                data-testid="visit-notes-filter-family"
                onClick={() => setVisibilityFilter('FAMILY_VISIBLE')}
              >
                Family-Visible ({familyVisibleCount})
              </Button>
            </div>
          )}

          {isLoading && (
            <div className="flex items-center justify-center py-6 text-sm text-gray-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading notes...
            </div>
          )}

          {!isLoading && isError && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
              <span>Unable to load visit notes.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            </div>
          )}

          {!isLoading && !isError && visibleNotes.length === 0 && (
            <p className="text-sm text-gray-500 text-center py-6" data-testid="visit-notes-empty">
              No notes have been added to this visit yet.
            </p>
          )}

          {!isLoading && !isError && visibleNotes.length > 0 && filteredNotes.length === 0 && (
            <p className="text-sm text-gray-500 text-center py-6" data-testid="visit-notes-filtered-empty">
              No notes match the selected visibility filter.
            </p>
          )}

          {!isLoading && !isError && filteredNotes.length > 0 && (
            <ul className="space-y-3" data-testid="visit-notes-list">
              {filteredNotes.map((note) => {
                const noteVisibility: VisitNoteVisibility = note.visibility;
                const isIncidentNote = Boolean(note.isIncident) || note.noteType === 'INCIDENT';
                const isLockedNote = Boolean(note.isLocked);
                const canEditNote =
                  canAddNote &&
                  !isLockedNote &&
                  (isElevatedStaff || !note.createdBy || note.createdBy === user?.id);
                const canToggleVisibility = canEditNote && !isIncidentNote;
                const isEditing = editingNoteId === note.id;

                return (
                  <li
                    key={note.id}
                    data-testid="visit-note-item"
                    className="p-3.5 rounded-lg border border-gray-200 bg-gray-50/50 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs text-gray-700 font-semibold flex-wrap">
                        <User className="w-3.5 h-3.5 text-gray-400" />
                        <span>{note.authorName ?? 'Staff Member'}</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${NOTE_TYPE_STYLES[note.noteType]}`}
                        >
                          {NOTE_TYPE_LABELS[note.noteType]}
                        </span>
                        <span
                          data-testid="visit-note-visibility-badge"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            noteVisibility === 'FAMILY_VISIBLE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {noteVisibility === 'FAMILY_VISIBLE' ? (
                            <>
                              <Eye className="w-3 h-3" />
                              Family-Visible
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" />
                              Internal Only
                            </>
                          )}
                        </span>
                        {isLockedNote && (
                          <span
                            data-testid="visit-note-locked-badge"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-amber-50 text-amber-700 border-amber-200"
                          >
                            <Lock className="w-3 h-3" />
                            Locked
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                        <Clock className="w-3 h-3" />
                        {formatNoteTimestamp(note.createdAt)}
                      </span>
                    </div>

                    {isEditing ? (
                      <form
                        onSubmit={(e) => void handleSaveEdit(e, note.id)}
                        className="space-y-2.5 pt-1"
                        data-testid="visit-note-edit-form"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={editNoteType}
                            onValueChange={(value) =>
                              handleEditNoteTypeChange(value as VisitNoteType)
                            }
                            disabled={updateNoteMutation.isPending}
                          >
                            <SelectTrigger
                              data-testid="visit-note-edit-type-select"
                              className="h-8 w-[130px] text-xs"
                            >
                              <SelectValue placeholder="Category" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="GENERAL">General</SelectItem>
                              <SelectItem value="CLINICAL">Clinical</SelectItem>
                              <SelectItem value="TASK">Task</SelectItem>
                              <SelectItem value="INCIDENT">Incident</SelectItem>
                            </SelectContent>
                          </Select>

                          <Select
                            value={editNoteType === 'INCIDENT' ? 'INTERNAL' : editVisibility}
                            onValueChange={(value) =>
                              setEditVisibility(value as VisitNoteVisibility)
                            }
                            disabled={updateNoteMutation.isPending || editNoteType === 'INCIDENT'}
                          >
                            <SelectTrigger
                              data-testid="visit-note-edit-visibility-select"
                              className="h-8 w-[195px] text-xs"
                            >
                              <SelectValue placeholder="Visibility" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="INTERNAL">Internal Only (Care Team)</SelectItem>
                              <SelectItem
                                value="FAMILY_VISIBLE"
                                disabled={editNoteType === 'INCIDENT'}
                              >
                                Family-Visible Summary
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {editNoteType === 'INCIDENT' && (
                          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                            Incident notes are strictly internal to the care team.
                          </p>
                        )}

                        <Textarea
                          data-testid="visit-note-edit-input"
                          rows={3}
                          value={editNoteText}
                          onChange={(e) => setEditNoteText(e.target.value)}
                          className="resize-y text-sm"
                          disabled={updateNoteMutation.isPending}
                        />

                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="visit-note-edit-cancel"
                            onClick={handleCancelEdit}
                            disabled={updateNoteMutation.isPending}
                          >
                            <X className="w-3.5 h-3.5 mr-1" />
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            data-testid="visit-note-edit-save"
                            disabled={
                              updateNoteMutation.isPending || editNoteText.trim().length === 0
                            }
                          >
                            {updateNoteMutation.isPending ? (
                              <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5 mr-1" />
                            )}
                            Save
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
                          {note.noteText}
                        </p>

                        {canEditNote && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            {canToggleVisibility && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                data-testid="visit-note-toggle-visibility"
                                disabled={updateNoteMutation.isPending}
                                onClick={() => void handleToggleVisibility(note)}
                              >
                                {noteVisibility === 'FAMILY_VISIBLE' ? (
                                  <>
                                    <EyeOff className="w-3 h-3 mr-1" />
                                    Make Internal Only
                                  </>
                                ) : (
                                  <>
                                    <Eye className="w-3 h-3 mr-1" />
                                    Share with Family
                                  </>
                                )}
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs"
                              data-testid="visit-note-edit-btn"
                              disabled={updateNoteMutation.isPending}
                              onClick={() => handleStartEdit(note)}
                            >
                              <Pencil className="w-3 h-3 mr-1" />
                              Edit
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};
