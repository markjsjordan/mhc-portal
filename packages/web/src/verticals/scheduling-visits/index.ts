/**
 * Scheduling & Visits Vertical - Web UI
 */

// Pages
export { VisitList, CalendarView } from './pages';

// Components
export { VisitCard, EditVisitModal, VisitClockControl, VisitNotesSection } from './components';

// Hooks
export { useVisits, useVisit, useUpdateVisit, useVisitNotes, useCreateVisitNote, useMyVisits, useVisitApi, useCalendarVisits, useCaregiverAvailability, useDeleteVisit } from './hooks/useVisits';
export type { UpdateVisitPayload, VisitNoteItem, VisitNoteType, CreateVisitNotePayload } from './services/visit-api';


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

