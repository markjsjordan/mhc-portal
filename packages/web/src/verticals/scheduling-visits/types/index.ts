/**
 * Scheduling & Visits types for web application
 *
 * These types align with the backend Visit types but include
 * only the fields needed for UI display.
 */

export interface Visit {
  id: string;
  organizationId: string;
  branchId: string;
  clientId: string;
  patternId?: string | null;
  scheduleId?: string;

  // Visit identity
  visitNumber: string;
  visitType: VisitType;
  serviceTypeId: string;
  serviceTypeName: string;

  // Timing
  scheduledDate: Date | string;
  scheduledStartTime: string; // HH:MM format
  scheduledEndTime: string; // HH:MM format
  scheduledDuration: number; // Minutes
  timezone: string;

  // Actual timing
  actualStartTime?: Date | string;
  actualEndTime?: Date | string;
  actualDuration?: number;

  // Assignment
  assignedCaregiverId?: string;
  assignedCaregiverName?: string;
  assignedAt?: Date | string;
  assignmentMethod?: AssignmentMethod;

  // Caregiver info (denormalized for display)
  caregiverFirstName?: string;
  caregiverLastName?: string;
  caregiverName?: string;
  lastCaregiverId?: string;
  lastCaregiverName?: string;

  // Client info (denormalized for display)
  clientFirstName?: string;
  clientLastName?: string;
  clientPhone?: {
    number: string;
    type: string;
    canReceiveSMS: boolean;
  };

  // Location
  address: VisitAddress;

  // Status
  status: VisitStatus;

  // Flags
  isUrgent: boolean;
  isPriority: boolean;
  requiresSupervision: boolean;

  // Completion
  completionNotes?: string;
  tasksCompleted?: number;
  tasksTotal?: number;
  tasks?: Array<{
    id?: string;
    name: string;
    status?: string;
    carePlanId?: string | null;
    templateId?: string | null;
    category?: string;
    instructions?: string;
    sortOrder?: number;
  }>;

  // Timestamps
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface VisitAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  latitude?: number;
  longitude?: number;
  accessInstructions?: string;
}

export type VisitType =
  | 'HOME_CARE'
  | 'MED_CHECK'
  | 'NURSING'
  | 'CARE_MANAGEMENT'
  | 'CONCIERGE';

export type VisitStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'CONFIRMED'
  | 'EN_ROUTE'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'COMPLETED'
  | 'INCOMPLETE'
  | 'CANCELLED'
  | 'NO_SHOW_CLIENT'
  | 'NO_SHOW_CAREGIVER'
  | 'REJECTED';

export type AssignmentMethod =
  | 'MANUAL'
  | 'AUTO_MATCH'
  | 'SELF_ASSIGN'
  | 'PREFERRED'
  | 'OVERFLOW';

export interface VisitSearchFilters {
  query?: string;
  organizationId?: string;
  branchId?: string;
  branchIds?: string[];
  clientId?: string;
  caregiverId?: string;
  status?: VisitStatus[];
  visitType?: VisitType[];
  dateFrom?: Date | string;
  dateTo?: Date | string;
  isUnassigned?: boolean;
  isUrgent?: boolean;
}

export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
  DRAFT: 'Draft',
  SCHEDULED: 'Scheduled',
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  CONFIRMED: 'Confirmed',
  EN_ROUTE: 'En Route',
  ARRIVED: 'Arrived',
  IN_PROGRESS: 'In Progress',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  INCOMPLETE: 'Incomplete',
  CANCELLED: 'Cancelled',
  NO_SHOW_CLIENT: 'No Show (Client)',
  NO_SHOW_CAREGIVER: 'No Show (Caregiver)',
  REJECTED: 'Rejected',
};

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  HOME_CARE: 'Home Care Visit',
  MED_CHECK: 'Med Check',
  NURSING: 'Nurse Visit',
  CARE_MANAGEMENT: 'Care Management',
  CONCIERGE: 'Concierge Visit',
};

export const VISIT_STATUS_COLORS: Record<VisitStatus, string> = {
  DRAFT: 'gray',
  SCHEDULED: 'blue',
  UNASSIGNED: 'yellow',
  ASSIGNED: 'cyan',
  CONFIRMED: 'green',
  EN_ROUTE: 'indigo',
  ARRIVED: 'purple',
  IN_PROGRESS: 'blue',
  PAUSED: 'orange',
  COMPLETED: 'green',
  INCOMPLETE: 'yellow',
  CANCELLED: 'gray',
  NO_SHOW_CLIENT: 'red',
  NO_SHOW_CAREGIVER: 'red',
  REJECTED: 'red',
};

export function isVisitUnassigned(visit: Pick<Visit, 'status' | 'assignedCaregiverId'>): boolean {
  if (visit.status === 'CANCELLED' || visit.status === 'COMPLETED') {
    return false;
  }
  return visit.status === 'UNASSIGNED' || !visit.assignedCaregiverId;
}

export const PLACEHOLDER_CAREGIVER_NAME_REGEX = /^(care ?giver|caregiver name)$/i;

export function isPlaceholderCaregiverName(name?: string | null): boolean {
  if (!name) return false;
  return PLACEHOLDER_CAREGIVER_NAME_REGEX.test(name.trim());
}

export function hasInvalidCaregiverRecord(
  visit: Pick<Visit, 'assignedCaregiverName' | 'caregiverName' | 'caregiverFirstName' | 'caregiverLastName'>
): boolean {
  const fullName =
    visit.caregiverFirstName && visit.caregiverLastName
      ? `${visit.caregiverFirstName} ${visit.caregiverLastName}`
      : undefined;
  return (
    isPlaceholderCaregiverName(visit.assignedCaregiverName) ||
    isPlaceholderCaregiverName(visit.caregiverName) ||
    isPlaceholderCaregiverName(fullName)
  );
}
