import { isVisitUnassigned, type Visit } from '../types';

/**
 * Compute consistent visit KPI metrics from a single visit array.
 */
export const computeVisitMetrics = (visits: Visit[]) => {
  let unassigned = 0;
  let inProgress = 0;
  let completed = 0;
  let needsReview = 0;
  let cancelled = 0;

  for (const v of visits) {
    const statusStr = (v.status as string) || '';
    if (isVisitUnassigned(v)) {
      unassigned++;
    } else if (v.status === 'IN_PROGRESS') {
      inProgress++;
    } else if (v.status === 'COMPLETED') {
      completed++;
    } else if (statusStr === 'NEEDS_REVIEW' || v.requiresSupervision) {
      needsReview++;
    } else if (v.status === 'CANCELLED') {
      cancelled++;
    }
  }

  const total = unassigned + inProgress + completed + needsReview + cancelled;
  return { total, unassigned, inProgress, completed, needsReview, cancelled };
};
