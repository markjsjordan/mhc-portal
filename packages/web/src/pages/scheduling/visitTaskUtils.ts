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

export const PAPER_LOG_TASK_CATEGORIES = [
  'Personal Care',
  'Meals',
  'Activity',
  'Homemaker',
  'Other',
] as const;

export type PaperLogTaskCategory = (typeof PAPER_LOG_TASK_CATEGORIES)[number];

export interface PaperLogTaskDefinition {
  id: string;
  title: string;
  category: PaperLogTaskCategory;
  required: boolean;
}

/**
 * 26 exact paper-log care tasks across 5 groups (VIS-05):
 * Personal Care (6), Meals (2), Activity (6), Homemaker (8), Other (4).
 */
export const PAPER_LOG_TASKS: readonly PaperLogTaskDefinition[] = [
  // Personal Care (6)
  { id: 'pc-bathing', title: 'Bathing / Shower', category: 'Personal Care', required: false },
  { id: 'pc-dressing', title: 'Dressing / Grooming', category: 'Personal Care', required: false },
  { id: 'pc-oral-care', title: 'Oral Care', category: 'Personal Care', required: false },
  { id: 'pc-toileting', title: 'Toileting / Incontinence Care', category: 'Personal Care', required: false },
  { id: 'pc-skin-care', title: 'Skin Care / Lotion', category: 'Personal Care', required: false },
  { id: 'pc-medication-reminder', title: 'Medication Reminder', category: 'Personal Care', required: false },
  // Meals (2)
  { id: 'meals-prep', title: 'Meal Preparation', category: 'Meals', required: false },
  { id: 'meals-assist', title: 'Feeding / Meal Assistance', category: 'Meals', required: false },
  // Activity (6)
  { id: 'act-ambulation', title: 'Ambulation / Walking', category: 'Activity', required: false },
  { id: 'act-transfers', title: 'Transfers / Positioning', category: 'Activity', required: false },
  { id: 'act-rom', title: 'Range of Motion Exercises', category: 'Activity', required: false },
  { id: 'act-companionship', title: 'Companionship / Conversation', category: 'Activity', required: false },
  { id: 'act-cognitive', title: 'Cognitive / Recreational Activity', category: 'Activity', required: false },
  { id: 'act-errands', title: 'Outing / Escort / Errands', category: 'Activity', required: false },
  // Homemaker (8)
  { id: 'hm-light-housekeeping', title: 'Light Housekeeping', category: 'Homemaker', required: false },
  { id: 'hm-dishes', title: 'Wash Dishes / Clean Kitchen', category: 'Homemaker', required: false },
  { id: 'hm-laundry', title: 'Laundry / Folding', category: 'Homemaker', required: false },
  { id: 'hm-linens', title: 'Change Bed Linens', category: 'Homemaker', required: false },
  { id: 'hm-trash', title: 'Take Out Trash', category: 'Homemaker', required: false },
  { id: 'hm-sweep-vacuum', title: 'Sweep / Vacuum Floors', category: 'Homemaker', required: false },
  { id: 'hm-bathroom', title: 'Clean Bathroom', category: 'Homemaker', required: false },
  { id: 'hm-grocery', title: 'Grocery Shopping / Supplies', category: 'Homemaker', required: false },
  // Other (4)
  { id: 'oth-safety-check', title: 'Home Safety Check', category: 'Other', required: false },
  { id: 'oth-vitals', title: 'Wellness / Vitals Observation', category: 'Other', required: false },
  { id: 'oth-pet-care', title: 'Pet / Plant Care', category: 'Other', required: false },
  { id: 'oth-misc', title: 'Other Authorized Task', category: 'Other', required: false },
];
