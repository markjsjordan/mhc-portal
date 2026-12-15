import type { Visit } from '../../verticals/scheduling-visits/types';

export interface VisitTaskItem {
  id: string;
  title: string;
  category?: string;
  completed: boolean;
  required?: boolean;
  completedAt?: string;
  notes?: string;
}

interface RawTask {
  id?: string;
  name?: string;
  title?: string;
  category?: string;
  status?: string;
  completed?: boolean;
  required?: boolean;
  isOptional?: boolean;
  completedAt?: string;
  notes?: string;
  completionNote?: string;
}

interface VisitWithTasks extends Omit<Visit, 'tasks'> {
  tasks?: RawTask[];
}

function isTaskRequired(required: unknown, isOptional: unknown): boolean {
  if (typeof required === 'boolean') return required;
  if (typeof isOptional === 'boolean') return !isOptional;
  return true;
}

export function formatTimeString(time?: Date | string | null): string | null {
  if (!time) return null;
  if (typeof time === 'string') {
    const trimmed = time.trim();
    if (/^\d{1,2}:\d{2}(\s*(am|pm))?$/i.test(trimmed)) {
      return trimmed;
    }
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    }
    return trimmed;
  }
  if (time instanceof Date && !isNaN(time.getTime())) {
    return time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return null;
}

export function deriveVisitTasks(
  visit: Visit | null,
  externalTasks?: RawTask[]
): VisitTaskItem[] {
  if (!visit) return [];

  // 1. External task instances (e.g. from care plan task instances API)
  if (externalTasks && externalTasks.length > 0) {
    return externalTasks.map((t, idx: number) => ({
      id: t.id ?? `task-${idx + 1}`,
      title: t.name ?? t.title ?? 'Care Task',
      category: t.category,
      completed: t.status === 'COMPLETED' || Boolean(t.completed),
      required: isTaskRequired(t.required, t.isOptional),
      completedAt: t.completedAt ? (formatTimeString(t.completedAt) ?? undefined) : undefined,
      notes: t.notes ?? t.completionNote,
    }));
  }

  // 2. Embedded visit tasks
  const visitTasks = (visit as VisitWithTasks).tasks;
  if (Array.isArray(visitTasks) && visitTasks.length > 0) {
    return visitTasks.map((t, idx: number) => ({
      id: t.id ?? `task-${idx + 1}`,
      title: t.title ?? t.name ?? 'Care Task',
      category: t.category,
      completed: Boolean(t.completed),
      required: t.required ?? true,
      completedAt: t.completedAt ? (formatTimeString(t.completedAt) ?? undefined) : undefined,
      notes: t.notes,
    }));
  }

  // No persisted tasks: never fabricate clinical/care tasks (audit compliance).
  return [];
}
