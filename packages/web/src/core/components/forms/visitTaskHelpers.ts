export interface VisitTaskItem {
  id?: string;
  name: string;
  status?: string; // e.g. 'SCHEDULED' | 'COMPLETED' | 'SKIPPED'
  carePlanId?: string | null;
  templateId?: string | null;
  category?: string;
  instructions?: string;
  sortOrder?: number;
}

const READ_ONLY_STATUSES = new Set(['COMPLETED', 'SKIPPED']);

export function isVisitTaskReadOnly(task: VisitTaskItem): boolean {
  return Boolean(task.status && READ_ONLY_STATUSES.has(task.status.toUpperCase()));
}

export function serializeVisitTasksForPayload(tasks: VisitTaskItem[]): VisitTaskItem[] {
  return tasks
    .map((task) => ({
      ...task,
      name: task.name.trim(),
    }))
    .filter((task) => task.name.length > 0)
    .map((task, index) => ({
      ...task,
      sortOrder: index,
    }));
}
