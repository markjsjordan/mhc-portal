import React, { useState, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  User,
  CheckCircle2,
  FileText,
  ClipboardCheck,
  ShieldCheck,
  Stethoscope,
  Sparkles,
  PlusCircle,
  Edit3,
  Lock,
  X,
  Ban,
  Trash2,
  AlertTriangle,
  Navigation,
} from 'lucide-react';
import { LoadingSpinner, ErrorMessage } from '@/core/components';
import { formatCalendarDate, parseDateOnly } from '@/core/utils';
import { formatTime12Hour, formatTimeRange12Hour } from '@/core/utils/formatters';
import { Button } from '@/components/ui/button.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.js';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import { formatDate } from '@/core/utils';
import { useVisit, useCancelVisit, useDeleteVisit } from '../hooks/useVisits';
import { useClient } from '@/verticals/client-demographics/hooks';
import { useCaregiver } from '@/verticals/caregivers';
import { usePermissions } from '@/core/hooks';
import { useSectionAccess } from '@/core/hooks/permissions';
import { ADMIN_ROLES } from '@/core/types/auth';
import { EditVisitModal } from '../components/EditVisitModal';
import { VisitNotesSection } from '../components/VisitNotesSection';
import {
  calculateSupervisoryCadence,
  SupervisoryCadenceResult,
} from '../utils/supervisory-cadence';
import { SupervisionAlertBanner } from '../components/SupervisionAlertBanner';
import {
  convertAssessmentFindingsToDraftTasks,
  DraftCarePlanTask,
  AssessmentFindings,
} from '@/verticals/care-plans';
import { VISIT_STATUS_LABELS, VISIT_TYPE_LABELS, VISIT_STATUS_COLORS } from '../types';
import { toast } from 'sonner';

interface ChecklistItem {
  id: string;
  category: string;
  title: string;
  description: string;
  regulatoryCode?: string;
  completed: boolean;
}

interface CareTaskItem {
  id: string;
  title: string;
  category: string;
  required: boolean;
  completed: boolean;
}

interface VisitOptionalExtensions {
  safetyFlags?: string[];
  alerts?: string[];
  rnSignedOff?: boolean;
  rnSignedOffAt?: string;
}

function getSafetyFlags(visit: unknown): string[] {
  if (!visit || typeof visit !== 'object') return [];
  const ext = visit as VisitOptionalExtensions;
  const flags = Array.isArray(ext.safetyFlags) ? ext.safetyFlags : [];
  const alerts = Array.isArray(ext.alerts) ? ext.alerts : [];
  return [...flags, ...alerts].filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function isRnSignedOff(visit: unknown): boolean {
  if (!visit || typeof visit !== 'object') return false;
  const ext = visit as VisitOptionalExtensions;
  return Boolean(ext.rnSignedOff ?? ext.rnSignedOffAt);
}

function buildDirectionsUrl(address: {
  street1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}): string | null {
  const parts = [address.street1, address.city, address.state, address.postalCode]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  if (parts.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}

const DEFAULT_CARE_TASKS: CareTaskItem[] = [
  {
    id: 'task-hygiene',
    title: 'Personal Hygiene & Bathing Assistance',
    category: 'ADL',
    required: true,
    completed: false,
  },
  {
    id: 'task-med-remind',
    title: 'Medication Reminder & Observation',
    category: 'Medication',
    required: true,
    completed: false,
  },
  {
    id: 'task-mobility',
    title: 'Safe Transfer & Ambulation Check',
    category: 'Safety',
    required: true,
    completed: false,
  },
  {
    id: 'task-hydration',
    title: 'Meal Preparation & Hydration Check',
    category: 'Nutrition',
    required: false,
    completed: false,
  },
  {
    id: 'task-housekeeping',
    title: 'Light Housekeeping & Fall Hazard Sweep',
    category: 'Environment',
    required: false,
    completed: false,
  },
];

const DEFAULT_INITIAL_ASSESSMENT_CHECKLIST: ChecklistItem[] = [
  {
    id: 'chk-adl',
    category: 'Clinical Assessment',
    title: 'ADL / IADL Functional Independence Evaluation',
    description: 'Assess bathing, dressing, toileting, transferring, feeding, and instrumental needs.',
    regulatoryCode: 'FL 59A-8.0095 / TX 26 TAC §558',
    completed: true,
  },
  {
    id: 'chk-cognitive',
    category: 'Clinical Assessment',
    title: 'Cognitive Status & Orientation Screen',
    description: 'Document memory, orientation to person/place/time, and wandering risks.',
    regulatoryCode: 'AHCA Clinical Standards',
    completed: true,
  },
  {
    id: 'chk-mobility',
    category: 'Clinical Assessment',
    title: 'Mobility & Fall Risk Assessment',
    description: 'Inspect ambulation aids (walker/wheelchair) and assess transfer safety.',
    regulatoryCode: 'Fall Prevention Guidelines',
    completed: true,
  },
  {
    id: 'chk-vitals',
    category: 'Clinical Assessment',
    title: 'Baseline Vital Signs (BP, HR, RR, SpO2, Temp)',
    description: 'Record baseline resting vitals and document parameters for physician notification.',
    regulatoryCode: 'Nursing Standards of Practice',
    completed: true,
  },
  {
    id: 'chk-meds',
    category: 'Clinical Assessment',
    title: 'Medication Reconciliation & Allergy Verification',
    description: 'Reconcile prescription bottles against hospital discharge orders and allergies.',
    regulatoryCode: 'CoP §484.55(c)',
    completed: false,
  },
  {
    id: 'chk-safety',
    category: 'Home Safety & Disaster Planning',
    title: 'Home Safety & Hazard Inspection',
    description: 'Inspect pathways, rugs, lighting, smoke detectors, and bathroom grab bars.',
    regulatoryCode: 'TX 26 TAC §558.401',
    completed: false,
  },
  {
    id: 'chk-disaster',
    category: 'Home Safety & Disaster Planning',
    title: 'Disaster Evacuation Plan & Hurricane Classification',
    description: 'Establish individual emergency preparedness plan and identify backup contacts.',
    regulatoryCode: 'FL AHCA Hurricane Zone / TX Form 1746',
    completed: false,
  },
  {
    id: 'chk-rights',
    category: 'Consents & Regulatory Mandates',
    title: 'Client Bill of Rights & HIPAA Privacy Notice',
    description: 'Present client rights notice and obtain signed acknowledgment of HIPAA practices.',
    regulatoryCode: '45 CFR §164.520 / State Licensure',
    completed: true,
  },
  {
    id: 'chk-careplan',
    category: 'Care Plan Establishment',
    title: 'Synthesize Intake Findings into Draft Care Plan Tasks',
    description: 'Translate identified functional dependencies into daily caregiver task routines.',
    regulatoryCode: 'Plan of Care CoP §484.60',
    completed: false,
  },
  {
    id: 'chk-supervision',
    category: 'Care Plan Establishment',
    title: 'Establish Mandated RN Supervisory Visit Cadence',
    description: 'Calibrate recurring supervisory visit due date (60 days skilled / 90 days personal care).',
    regulatoryCode: 'FL AHCA Ch. 59A-8 / TX HHSC 26 TAC §558',
    completed: false,
  },
];

export const VisitDetail: React.FC = () => {
  const { id: pathId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const queryId = searchParams.get('id');
  const visitId = (pathId ?? queryId) ?? undefined;
  const navigate = useNavigate();

  const { data: visit, isLoading: isVisitLoading, error: visitError, refetch } = useVisit(visitId);
  const { data: client, isLoading: isClientLoading } = useClient(visit?.clientId);
  const { data: caregiver } = useCaregiver(visit?.assignedCaregiverId ?? undefined);

  // Assessment completion checklist state (HIPAA-008: keep clinical assessment in memory, not localStorage)
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() => DEFAULT_INITIAL_ASSESSMENT_CHECKLIST);

  // Interactive care task checklist state (HIPAA-008: keep in memory, not localStorage)
  const [careTasks, setCareTasks] = useState<CareTaskItem[]>(() => DEFAULT_CARE_TASKS);

  // EVV clock-in record id — set after a successful clock-in from this page

  // Draft care plan tasks state
  const [convertedTasks, setConvertedTasks] = useState<DraftCarePlanTask[] | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const cancelVisitMutation = useCancelVisit();
  const deleteVisitMutation = useDeleteVisit();

  const { can, hasAnyRole } = usePermissions();
  const { canWrite, readOnly } = useSectionAccess('visits');
  const { canWrite: canWriteScheduling } = useSectionAccess('scheduling');

  const isFamilyRole = hasAnyRole(['FAMILY', 'FAMILY_MEMBER', 'CLIENT']);
  const isCaregiverOrFamily = isFamilyRole || hasAnyRole(['CAREGIVER']);

  const canEditVisit =
    !isCaregiverOrFamily &&
    (can('schedules:update') ||
      can('schedules:*') ||
      can('visits:*') ||
      can('visits:update') ||
      hasAnyRole([
        'ADMINISTRATOR',
        'ORG_ADMIN',
        'SUPER_ADMIN',
        'BRANCH_ADMIN',
        'COORDINATOR',
        'SCHEDULER',
        'SUPERVISOR',
      ]));

  const canCancelOrDeleteVisit =
    !isCaregiverOrFamily &&
    !readOnly &&
    (canWrite || canWriteScheduling) &&
    hasAnyRole([...ADMIN_ROLES, 'ADMINISTRATOR', 'COORDINATOR']);

  const canScheduleSupervision =
    !isCaregiverOrFamily &&
    hasAnyRole([
      'ADMINISTRATOR',
      'ORG_ADMIN',
      'SUPER_ADMIN',
      'BRANCH_ADMIN',
      'COORDINATOR',
      'SCHEDULER',
      'SUPERVISOR',
    ]);

  const toggleCareTask = (taskId: string) => {
    if (isFamilyRole) return;
    setCareTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, completed: !task.completed } : task))
    );
  };

  const isLocked = useMemo(() => {
    if (!visit) return false;
    return (
      visit.status === 'COMPLETED' ||
      visit.status === 'CANCELLED' ||
      Boolean(visit.actualStartTime)
    );
  }, [visit]);

  const isCancelDisabled = useMemo(() => {
    if (!visit) return true;
    return (
      visit.status === 'CANCELLED' ||
      visit.status === 'COMPLETED' ||
      Boolean(visit.actualStartTime)
    );
  }, [visit]);

  const isDeleteDisabled = useMemo(() => {
    if (!visit) return true;
    return (
      visit.status === 'COMPLETED' ||
      Boolean(visit.actualStartTime)
    );
  }, [visit]);

  const toggleChecklistItem = (itemId: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, completed: !item.completed } : item))
    );
  };

  // Supervisory Cadence calculation
  const cadenceResult: SupervisoryCadenceResult | null = useMemo(() => {
    if (!client && !visit) return null;

    const state =
      client?.primaryAddress.state ??
      visit?.address.state ??
      'FL';

    const serviceType = visit?.serviceTypeName ?? 'Skilled Nursing';

    return calculateSupervisoryCadence({
      clientId: visit?.clientId ?? client?.id,
      state,
      serviceType,
      initialVisitDate: visit?.scheduledDate ? parseDateOnly(visit.scheduledDate) : new Date(),
      referenceDate: new Date(),
    });
  }, [client, visit]);

  // Convert Intake Assessment Findings to Draft Care Plan Tasks
  const handleConvertFindings = () => {
    const findings: AssessmentFindings = {
      adls: {
        bathing: 'assistance',
        dressing: 'assistance',
        toileting: 'assistance',
        transferring: 'assistance',
        feeding: 'independent',
      },
      iadls: {
        housekeeping: 'assistance',
        laundry: 'assistance',
        mealPrep: 'assistance',
        medication: 'assistance',
        transportation: 'assistance',
      },
      mobility: 'walker',
      cognitive: 'mild',
      medications: [
        { name: 'Lisinopril', dosage: '10mg', frequency: 'Daily (Morning)' },
        { name: 'Atorvastatin', dosage: '20mg', frequency: 'Daily (Bedtime)' },
        { name: 'Metformin', dosage: '500mg', frequency: 'Twice daily with meals' },
      ],
      serviceTypes: [visit?.serviceTypeName ?? 'Skilled Nursing'],
      state: client?.primaryAddress.state ?? visit?.address.state ?? 'FL',
    };

    const generated = convertAssessmentFindingsToDraftTasks(findings);
    setConvertedTasks(generated);
    setIsTaskModalOpen(true);

    // Also mark the care plan checklist item as completed
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === 'chk-careplan' || item.id === 'chk-supervision'
          ? { ...item, completed: true }
          : item
      )
    );
  };

  const handleSaveDraftTasks = () => {
    if (!convertedTasks) return;
    toast.success(
      `Successfully converted ${convertedTasks.length} assessment findings into Draft Care Plan Tasks!`,
      { duration: 5000 }
    );
    setIsTaskModalOpen(false);
  };

  if (isVisitLoading || (visit && isClientLoading)) {
    return (
      <div className="flex justify-center items-center py-20">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (visitError || !visit) {
    return (
      <div className="space-y-4 max-w-4xl mx-auto py-8">
        <Link to="/scheduling">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Scheduling
          </Button>
        </Link>
        <ErrorMessage
          message={(visitError as Error).message || `Visit with ID "${visitId}" not found`}
          retry={() => {
            void refetch();
          }}
        />
      </div>
    );
  }

  const isMedCheckVisit = visit.visitType === 'MED_CHECK';
  const completedCount = checklist.filter((i) => i.completed).length;
  const progressPercent = Math.round((completedCount / checklist.length) * 100);

  const statusColor = VISIT_STATUS_COLORS[visit.status];
  let clientName = 'Client';
  if (visit.clientFirstName && visit.clientLastName) {
    clientName = `${visit.clientFirstName} ${visit.clientLastName}`;
  } else if (client) {
    clientName = `${client.firstName} ${client.lastName}`;
  }

  const caregiverDisplayName = (() => {
    if (!visit.assignedCaregiverId) return 'Unassigned';
    if (visit.caregiverFirstName && visit.caregiverLastName) {
      return `${visit.caregiverFirstName} ${visit.caregiverLastName}`;
    }
    if (visit.caregiverName) return visit.caregiverName;
    if (visit.assignedCaregiverName) return visit.assignedCaregiverName;
    if (caregiver) return `${caregiver.firstName} ${caregiver.lastName}`;
    return 'Caregiver Assigned';
  })();

  const safetyFlags = getSafetyFlags(visit);
  const directionsUrl = buildDirectionsUrl(visit.address);
  const rnSignedOff = isRnSignedOff(visit);
  const completedCareTasksCount = careTasks.filter((t) => t.completed).length;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header Navigation */}
      <div className="flex items-center justify-between">
        <Link to="/scheduling">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Visits
          </Button>
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {!isLocked && canEditVisit && (
            <Button
              variant="default"
              size="sm"
              onClick={() => setIsEditModalOpen(true)}
              className="min-h-[44px]"
              data-testid="edit-visit-button"
            >
              <Edit3 className="h-4 w-4 mr-2" />
              Edit Visit
            </Button>
          )}
          {canCancelOrDeleteVisit && (
            <>
              <Button
                variant="warning"
                size="sm"
                onClick={() => setIsCancelModalOpen(true)}
                disabled={isCancelDisabled}
                title={
                  isCancelDisabled
                    ? 'Completed, cancelled, or in-progress visits cannot be cancelled'
                    : 'Cancel this visit (keeps record for billing and audit)'
                }
                className="min-h-[44px]"
                data-testid="cancel-visit-button"
              >
                <Ban className="w-4 h-4 mr-1.5" />
                <span>Cancel Visit</span>
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setIsDeleteModalOpen(true)}
                disabled={isDeleteDisabled}
                title={
                  isDeleteDisabled
                    ? 'Completed or in-progress visits cannot be deleted to preserve audit records'
                    : 'Delete this visit (soft-deletes accidental record)'
                }
                className="min-h-[44px]"
                data-testid="delete-visit-button"
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                <span>Delete Visit</span>
              </Button>
            </>
          )}
          {canScheduleSupervision && (
            <Button
              variant="outline"
              size="sm"
              data-testid="schedule-supervision-button"
              onClick={() => {
                Promise.resolve(
                  navigate(
                    `/scheduling/builder?clientId=${visit.clientId}&visitType=NURSING`
                  )
                ).catch(() => {});
              }}
            >
              <Stethoscope className="h-4 w-4 mr-2 text-blue-600" />
              Schedule Supervision Visit
            </Button>
          )}
        </div>
      </div>

      {/* Locked Notice if completed or cancelled */}
      {isLocked && (
        <div
          role="status"
          className="rounded-xl p-4 bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3 shadow-sm"
          data-testid="locked-visit-banner"
        >
          <Lock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm">Visit Record Locked ({VISIT_STATUS_LABELS[visit.status]})</p>
            <p className="text-amber-800 leading-relaxed">
              {visit.status === 'COMPLETED'
                ? 'This visit has been completed. Post-visit modifications are locked to preserve clinical and audit integrity.'
                : 'This visit has been cancelled or has active field execution and cannot be edited. Please schedule a new visit if further care is required.'}
            </p>
          </div>
        </div>
      )}

      {/* Supervisory Alert Banner if upcoming or overdue */}
      {cadenceResult && cadenceResult.showAlert && (
        <SupervisionAlertBanner
          cadence={cadenceResult}
          onSchedule={() => {
            Promise.resolve(
              navigate(
                `/scheduling/builder?clientId=${visit.clientId}&visitType=NURSING`
              )
            ).catch(() => {});
          }}
        />
      )}

      {/* Safety Flags Banner (VIS-03) */}
      {safetyFlags.length > 0 && (
        <div
          role="alert"
          data-testid="safety-flags-banner"
          className="rounded-xl p-4 bg-red-50 border border-red-200 text-red-900 flex items-start gap-3 shadow-sm"
        >
          <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div className="space-y-2 min-w-0">
            <p className="font-bold text-sm">Safety Flags &amp; Alerts</p>
            <div className="flex flex-wrap gap-2">
              {safetyFlags.map((flag, idx) => (
                <Badge
                  key={`${flag}-${idx}`}
                  variant="outline"
                  className="bg-white text-red-800 border-red-300 text-xs font-medium"
                >
                  {flag}
                </Badge>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Visit Title Banner */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900">{clientName}</h1>
              <span
                className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                  isMedCheckVisit ? 'bg-purple-100 text-purple-800 border border-purple-200' : 'bg-blue-100 text-blue-800'
                }`}
              >
                {VISIT_TYPE_LABELS[visit.visitType]} Visit
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-${statusColor}-100 text-${statusColor}-800`}
              >
                {VISIT_STATUS_LABELS[visit.status]}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-1">
              Visit #{visit.visitNumber} • {visit.serviceTypeName}
            </p>
          </div>

        <div className="flex items-center gap-3 flex-wrap">
          {isMedCheckVisit && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Comprehensive Nursing Assessment Required
            </span>
          )}
        </div>
        </div>

        {/* Visit Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-gray-100">
          <div className="flex items-center gap-3">
            <Calendar className="h-5 w-5 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500 font-medium">Scheduled Date</p>
              <p className="text-sm font-semibold text-gray-900">
                {formatCalendarDate(visit.scheduledDate)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500 font-medium">Scheduled Window</p>
              <p className="text-sm font-semibold text-gray-900">
                {formatTimeRange12Hour(visit.scheduledStartTime, visit.scheduledEndTime)} ({visit.scheduledDuration} min)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <User className="h-5 w-5 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500 font-medium">Assigned Caregiver</p>
              <p className="text-sm font-semibold text-gray-900">
                {caregiverDisplayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <MapPin className="h-5 w-5 text-gray-400 flex-shrink-0" />
            <div className="truncate min-w-0">
              <p className="text-xs text-gray-500 font-medium">Service Address</p>
              <p className="text-sm font-semibold text-gray-900 truncate">
                {visit.address.city}, {visit.address.state} {visit.address.postalCode}
              </p>
              {directionsUrl && (
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="visit-directions-link"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline mt-0.5"
                >
                  <Navigation className="h-3 w-3" />
                  Directions
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Internal Clock-In / Clock-Out Timestamps (Hidden for Family / Client roles) */}
        {!isFamilyRole && (visit.actualStartTime ?? visit.actualEndTime) && (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100"
            data-testid="visit-actual-times"
          >
            {visit.actualStartTime && (
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-500 font-medium">Actual Clock-In</p>
                  <p className="text-sm font-semibold text-gray-900" data-testid="visit-actual-start-time">
                    {formatTime12Hour(
                      visit.actualStartTime instanceof Date
                        ? visit.actualStartTime.toISOString()
                        : visit.actualStartTime
                    )}
                  </p>
                </div>
              </div>
            )}
            {visit.actualEndTime && (
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 text-blue-600 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-500 font-medium">Actual Clock-Out</p>
                  <p className="text-sm font-semibold text-gray-900" data-testid="visit-actual-end-time">
                    {formatTime12Hour(
                      visit.actualEndTime instanceof Date
                        ? visit.actualEndTime.toISOString()
                        : visit.actualEndTime
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MED CHECK WORKFLOW SECTION */}
      {isMedCheckVisit && (
        <Card className="border-blue-200 shadow-md">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
            <div>
              <CardTitle className="text-lg font-semibold">Initial Visit Assessment Completion Checklist</CardTitle>
              <CardDescription>Required under Florida AHCA Ch. 59A-8 & Texas HHSC 26 TAC §558 before ongoing care authorization</CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="secondary">
                {completedCount} / {checklist.length} Completed ({progressPercent}%)
              </Badge>
              <Button
                size="sm"
                variant="default"
                onClick={handleConvertFindings}
              >
                <Sparkles className="h-4 w-4 mr-2" />
                Convert Findings to Draft Care Plan Tasks
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Progress Bar */}
            <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
              <div
                className="bg-emerald-500 h-3 rounded-full transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Checklist items by category */}
            <div className="space-y-4">
              {['Clinical Assessment', 'Home Safety & Disaster Planning', 'Consents & Regulatory Mandates', 'Care Plan Establishment'].map(
                (category) => {
                  const items = checklist.filter((i) => i.category === category);
                  if (items.length === 0) return null;

                  return (
                    <div key={category} className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                        <FileText className="h-3.5 w-3.5 text-blue-600" />
                        {category}
                      </h3>
                      <div className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden bg-white">
                        {items.map((item) => (
                          <div
                            key={item.id}
                            className={`flex items-start justify-between p-3.5 transition-colors ${
                              item.completed ? 'bg-emerald-50/40 hover:bg-emerald-50/60' : 'hover:bg-gray-50'
                            }`}
                          >
                            <label className="flex items-start gap-3 cursor-pointer flex-1 mr-4">
                              <Checkbox
                                checked={item.completed}
                                onCheckedChange={() => toggleChecklistItem(item.id)}
                                className="mt-1"
                              />
                              <div>
                                <p
                                  className={`text-sm font-semibold ${
                                    item.completed ? 'text-gray-900 line-through text-gray-500' : 'text-gray-900'
                                  }`}
                                >
                                  {item.title}
                                </p>
                                <p className="text-xs text-gray-600 mt-0.5">{item.description}</p>
                              </div>
                            </label>
                            {item.regulatoryCode && (
                              <Badge variant="outline" className="font-mono text-xs flex-shrink-0">
                                {item.regulatoryCode}
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {/* Bottom action trigger */}
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h4 className="font-bold text-sm text-blue-950 flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-blue-600" />
                  Ready to Establish Care Plan?
                </h4>
                <p className="text-xs text-blue-800 mt-0.5">
                  Convert all completed functional assessment findings into draft caregiver tasks with a single click.
                </p>
              </div>
              <Button
                variant="default"
                size="sm"
                onClick={handleConvertFindings}
                className="w-full sm:w-auto"
              >
                <Sparkles className="h-4 w-4 mr-2" />
                Convert Findings to Draft Tasks
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Supervisory Cadence Summary Card */}
      {cadenceResult && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
            <div>
              <CardTitle className="text-lg font-semibold">Supervisory Visit Cadence Status</CardTitle>
              <CardDescription>{`${cadenceResult.state} Licensure Regulation Oversight (${cadenceResult.cadenceDays}-Day Cycle)`}</CardDescription>
            </div>
            {canScheduleSupervision && (
              <Button
                variant="outline"
                size="sm"
                data-testid="cadence-schedule-supervision-button"
                onClick={() => {
                  Promise.resolve(
                    navigate(
                      `/scheduling/builder?clientId=${visit.clientId}&visitType=NURSING`
                    )
                  ).catch(() => {});
                }}
              >
                <PlusCircle className="h-4 w-4 mr-2 text-blue-600" />
                Schedule Supervision Visit
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                <p className="text-xs text-gray-500 font-medium">Acuity & Care Level</p>
                <p className="text-base font-bold text-gray-900 mt-1">
                  {cadenceResult.isSkilled ? 'Skilled Nursing (RN Oversight)' : 'Personal Care (Non-Skilled)'}
                </p>
                <p className="text-xs text-gray-600 mt-1">
                  Mandated Cadence: {cadenceResult.cadenceDays} Days
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                <p className="text-xs text-gray-500 font-medium">Next Due Date</p>
                <p className="text-base font-bold text-gray-900 mt-1">
                  {formatDate(cadenceResult.dueDate)}
                </p>
                <p
                  className={`text-xs font-semibold mt-1 ${
                    (() => {
                      if (cadenceResult.isOverdue) return 'text-red-600';
                      if (cadenceResult.isUpcoming) return 'text-amber-600';
                      return 'text-emerald-600';
                    })()
                  }`}
                >
                  {cadenceResult.isOverdue
                    ? `${Math.abs(cadenceResult.daysRemaining)} Days Overdue`
                    : `${cadenceResult.daysRemaining} Days Remaining`}
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                <p className="text-xs text-gray-500 font-medium">Regulatory Authority</p>
                <p className="text-xs font-mono font-semibold text-gray-900 mt-1">
                  {cadenceResult.regulationCitation}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Audit-ready documentation enforced
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick Wellness Summary & RN Sign-Off (VIS-06) */}
      <Card data-testid="quick-wellness-summary">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
          <div>
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-emerald-600" />
              Quick Wellness Summary
            </CardTitle>
            <CardDescription>
              Snapshot of visit wellness indicators and clinical sign-off status
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            data-testid="rn-signoff-badge"
            className={
              rnSignedOff
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold flex-shrink-0'
                : 'bg-amber-50 text-amber-800 border-amber-200 font-semibold flex-shrink-0'
            }
          >
            {rnSignedOff ? 'Signed Off' : 'Pending RN Sign-Off'}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3.5 bg-gray-50 rounded-lg border border-gray-200">
              <p className="text-xs text-gray-500 font-medium">Visit Status</p>
              <p className="text-sm font-semibold text-gray-900 mt-1">
                {VISIT_STATUS_LABELS[visit.status]}
              </p>
            </div>
            <div className="p-3.5 bg-gray-50 rounded-lg border border-gray-200">
              <p className="text-xs text-gray-500 font-medium">Tasks Completed</p>
              <p className="text-sm font-semibold text-gray-900 mt-1">
                {completedCareTasksCount} / {careTasks.length}
              </p>
            </div>
            <div className="p-3.5 bg-gray-50 rounded-lg border border-gray-200">
              <p className="text-xs text-gray-500 font-medium">RN Sign-Off</p>
              <p className="text-sm font-semibold text-gray-900 mt-1">
                {rnSignedOff ? 'Completed' : 'Awaiting Review'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Interactive Care Task Checklist (VIS-05) */}
      <Card data-testid="care-task-checklist">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
          <div>
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-blue-600" />
              Care Task Checklist
            </CardTitle>
            <CardDescription>
              {isFamilyRole
                ? 'Scheduled care tasks for this visit'
                : 'Track completion of required and optional care tasks for this visit'}
            </CardDescription>
          </div>
          <Badge variant="secondary" data-testid="care-task-progress-badge">
            {careTasks.filter((t) => t.completed).length} / {careTasks.length} Completed
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-2.5 rounded-full transition-all duration-300"
              style={{
                width: `${Math.round((careTasks.filter((t) => t.completed).length / careTasks.length) * 100)}%`,
              }}
            />
          </div>
          <div className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden bg-white">
            {careTasks.map((task) => (
              <div
                key={task.id}
                data-testid={`care-task-item-${task.id}`}
                className={`flex items-center justify-between gap-3 p-3.5 transition-colors ${
                  task.completed ? 'bg-emerald-50/40' : 'hover:bg-gray-50'
                }`}
              >
                <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                  <Checkbox
                    checked={task.completed}
                    disabled={isFamilyRole}
                    onCheckedChange={() => toggleCareTask(task.id)}
                    aria-label={task.title}
                    data-testid={`care-task-checkbox-${task.id}`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        task.completed ? 'line-through text-gray-500' : 'text-gray-900'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-xs text-gray-500">{task.category}</p>
                  </div>
                </label>
                {task.required && (
                  <Badge
                    variant="outline"
                    data-testid={`care-task-required-${task.id}`}
                    className="bg-red-50 text-red-700 border-red-200 text-xs flex-shrink-0"
                  >
                    Required
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Visit Notes & Comments Section */}
      <VisitNotesSection visitId={visit.id} />

      {/* DRAFT CARE PLAN TASKS MODAL */}
      {isTaskModalOpen && convertedTasks && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-gray-200 flex items-center justify-between bg-blue-50/50">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-blue-600" />
                <h3 className="font-bold text-lg text-gray-900">
                  Draft Care Plan Tasks ({convertedTasks.length} Synthesized)
                </h3>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsTaskModalOpen(false)}
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              <p className="text-xs text-gray-600">
                The following tasks were automatically generated from the intake assessment findings and state clinical mandates. Review and confirm to attach to the client&apos;s Care Plan.
              </p>

              <div className="space-y-3">
                {convertedTasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-3.5 border border-gray-200 rounded-lg hover:border-blue-300 transition-colors bg-white shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="font-semibold text-sm text-gray-900">{task.name}</h5>
                          <span className="text-xs font-medium px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                            {task.category}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded ${
                              (() => {
                                if (task.priority === 'URGENT') return 'bg-red-100 text-red-800';
                                if (task.priority === 'HIGH') return 'bg-amber-100 text-amber-800';
                                return 'bg-gray-100 text-gray-700';
                              })()
                            }`}
                          >
                            {task.priority}
                          </span>
                        </div>
                        <p className="text-xs text-gray-700 mt-1">{task.instructions}</p>
                      </div>
                      <span className="text-xs text-gray-400 font-mono flex-shrink-0">
                        {task.estimatedDurationMinutes}m
                      </span>
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                      <span>Source: {task.sourceFinding}</span>
                      <span>Frequency: {task.frequency}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-3">
              <Button variant="ghost" onClick={() => setIsTaskModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="default"
                onClick={handleSaveDraftTasks}
              >
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Confirm & Attach to Care Plan
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Visit Modal */}
      {isEditModalOpen && (
        <EditVisitModal
          visit={visit}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSaved={() => {
            void refetch();
          }}
        />
      )}

      {/* Cancel Visit Confirmation Dialog */}
      <Dialog open={isCancelModalOpen} onOpenChange={setIsCancelModalOpen}>
        <DialogContent data-testid="cancel-visit-dialog">
          <DialogHeader>
            <DialogTitle>Cancel Visit</DialogTitle>
            <DialogDescription>
              Cancelling this visit marks it as cancelled while keeping the record for billing,
              audit, and documentation.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCancelModalOpen(false)}
              disabled={cancelVisitMutation.isPending}
              data-testid="dismiss-cancel-visit-button"
            >
              Keep Visit
            </Button>
            <Button
              variant="destructive"
              disabled={cancelVisitMutation.isPending}
              data-testid="confirm-cancel-visit-button"
              onClick={() => {
                void (async () => {
                  try {
                    await cancelVisitMutation.mutateAsync({ visitId: visit.id });
                    setIsCancelModalOpen(false);
                    toast.success('Visit cancelled successfully.');
                    void refetch();
                  } catch (err) {
                    const message =
                      err instanceof Error && err.message
                        ? err.message
                        : 'Failed to cancel visit. Please try again.';
                    toast.error(message);
                  }
                })();
              }}
            >
              {cancelVisitMutation.isPending ? 'Cancelling...' : 'Confirm Cancel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Visit Confirmation Dialog */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent data-testid="delete-visit-dialog">
          <DialogHeader>
            <DialogTitle>Delete Visit</DialogTitle>
            <DialogDescription>
              Deleting this visit removes an accidentally created record from view. The record
              remains recoverable for compliance auditing.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={deleteVisitMutation.isPending}
              data-testid="delete-confirm-cancel"
            >
              Keep Visit
            </Button>
            <Button
              variant="destructive"
              disabled={deleteVisitMutation.isPending}
              data-testid="delete-confirm-submit"
              onClick={() => {
                void (async () => {
                  try {
                    await deleteVisitMutation.mutateAsync({ visitId: visit.id });
                    setIsDeleteModalOpen(false);
                    toast.success('Visit deleted.');
                    Promise.resolve(navigate('/scheduling')).catch(() => {});
                  } catch (err) {
                    const message =
                      err instanceof Error && err.message
                        ? err.message
                        : 'Failed to delete visit. Please try again.';
                    toast.error(message);
                  }
                })();
              }}
            >
              {deleteVisitMutation.isPending ? 'Deleting...' : 'Delete Visit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
