/**
 * Scheduling & Visits Vertical - Web UI
 */

// Pages
export { VisitList, CalendarView } from './pages';

// Components
export { VisitCard, EditVisitModal, MatchAssignCaregiverModal, VisitClockControl, VisitNotesSection, VisitSeriesScopeModal } from './components';
export type { VisitSeriesScopeAction, VisitSeriesUpdateMode, VisitSeriesScopeModalProps } from './components';

// Hooks
export { useVisits, useVisit, useUpdateVisit, useAssignCaregiver, useCancelVisit, useDeleteVisit, useVisitNotes, useCreateVisitNote, useMyVisits, useVisitApi, useCalendarVisits, useCaregiverAvailability } from './hooks/useVisits';
export type { CancelVisitVariables } from './hooks/useVisits';
export type { UpdateVisitPayload, UpdatePatternPayload, VisitNoteItem, VisitNoteType, CreateVisitNotePayload } from './services/visit-api';


// Configuration
export { VISIT_TYPES, getVisitTypeConfig } from './config/visitTypeConfig';
export type { VisitTypeConfig } from './config/visitTypeConfig';

// Types
export type {
  Visit,
  VisitSearchFilters,
  VisitStatus,
  VisitType,
  VisitAddress,
} from './types';

