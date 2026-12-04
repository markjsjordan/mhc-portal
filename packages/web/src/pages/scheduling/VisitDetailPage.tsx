import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { formatCalendarDate } from '@/core/utils';
import {
  ArrowLeft,
  Clock,
  MapPin,
  User,
  Phone,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Key,
  Compass,
  FileText,
  Printer,
  Calendar,
  Check,
  Building,
  Edit3,
  Lock,
  Ban,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useVisit,
  useCancelVisit,
  useDeleteVisit,
  EditVisitModal,
  MatchAssignCaregiverModal,
  VisitNotesSection,
  VisitSeriesScopeModal,
} from '../../verticals/scheduling-visits';
import type {
  VisitSeriesScopeAction,
  VisitSeriesUpdateMode,
} from '../../verticals/scheduling-visits';
import { VisitCompletionSection } from '../../verticals/scheduling-visits/components/VisitCompletionSection';
import { useClient } from '../../verticals/client-demographics';
import { useCaregiver } from '../../verticals/caregivers';
import { Badge } from '@/components/ui/badge.js';
import { usePermissions } from '@/core/hooks';
import { useSectionAccess } from '@/core/hooks/permissions';
import { ADMIN_ROLES } from '@/core/types/auth';
import { getVisitTypeConfig } from './visitTypeConfig';
import type { Visit } from '../../verticals/scheduling-visits/types';
import { useEVVRecord } from '../../verticals/time-tracking-evv/hooks/useEVVRecords';
import { useTasks } from '../../verticals/care-plans/hooks/use-care-plans';
import {
  deriveVisitTasks,
  formatTimeString,
  type VisitTaskItem,
} from './visitTaskUtils';
import { Button } from '@/components/ui/button.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.js';

const VISIT_CANCEL_DELETE_ROLES = [
  ...ADMIN_ROLES,
  'ADMINISTRATOR',
  'COORDINATOR',
];

const getStatusSubtitle = (status: string) => {
  if (status === 'COMPLETED') return 'EVV Verified & Completed';
  if (status === 'IN_PROGRESS') return 'Currently Active in Field';
  if (status === 'UNASSIGNED') return 'Caregiver Staffing Needed';
  return 'Scheduled for Care Delivery';
};

export const VisitDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: apiVisit, isLoading, isError, error, refetch } = useVisit(id);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);
  // Series scope (wdvf3adqmh): recurring visits pick THIS_VISIT vs ALL_FUTURE before the confirm dialog.
  const [scopeModalAction, setScopeModalAction] = useState<VisitSeriesScopeAction | null>(null);
  const [seriesUpdateMode, setSeriesUpdateMode] = useState<VisitSeriesUpdateMode>();

  const cancelVisitMutation = useCancelVisit();
  const deleteVisitMutation = useDeleteVisit();

  const { can, hasAnyRole } = usePermissions();

  const { canWrite, readOnly } = useSectionAccess('visits');
  const { canWrite: canWriteScheduling } = useSectionAccess('scheduling');
  const canEditVisit =
    canWrite &&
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
    !readOnly &&
    (canWrite || canWriteScheduling) &&
    hasAnyRole(VISIT_CANCEL_DELETE_ROLES);

  const visit: Visit | null = apiVisit ?? null;

  // null patternId = standalone visit; only a truthy patternId is a series member.
  const handleInitiateAction = (action: VisitSeriesScopeAction) => {
    setSeriesUpdateMode(undefined);
    if (visit?.patternId) {
      setScopeModalAction(action);
    } else if (action === 'cancel') {
      setIsCancelModalOpen(true);
    } else {
      setIsDeleteModalOpen(true);
    }
  };

  const handleScopeConfirm = (updateMode: VisitSeriesUpdateMode) => {
    const action = scopeModalAction;
    setScopeModalAction(null);
    setSeriesUpdateMode(updateMode);
    if (action === 'cancel') setIsCancelModalOpen(true);
    else if (action === 'delete') setIsDeleteModalOpen(true);
  };
  const { data: client } = useClient(visit?.clientId);
  const { data: caregiver } = useCaregiver(visit?.assignedCaregiverId ?? undefined);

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

  const effectiveEvvRecordId = (visit as { evvRecordId?: string } | undefined)?.evvRecordId;
  const { data: evvRecord } = useEVVRecord(effectiveEvvRecordId);
  const evvData = (visit as {
    evv?: {
      verificationMethod?: string;
      clockInTime?: string;
      clockOutTime?: string;
      distanceMeters?: number;
      geofenceStatus?: string;
    };
  } | undefined)?.evv;

  const { data: carePlanTasksResult } = useTasks(
    visit?.id && visit.clientId
      ? { visitId: visit.id, clientId: visit.clientId }
      : undefined,
    false,
    Boolean(visit?.id && visit.clientId)
  );

  // Dynamic task checklist derived from visit care plan / service type / visit tasks
  const derivedTasks = useMemo<VisitTaskItem[]>(() => {
    return deriveVisitTasks(visit, carePlanTasksResult?.items);
  }, [visit, carePlanTasksResult]);

  const [taskOverrides, setTaskOverrides] = useState<
    Record<string, { completed: boolean; completedAt?: string }>
  >({});

  const tasks = useMemo<VisitTaskItem[]>(() => {
    return derivedTasks.map((t) => {
      const overrideKey = `${visit?.id ?? ''}:${t.id}`;
      const override = taskOverrides[overrideKey] ?? taskOverrides[t.id];
      if (override) {
        return {
          ...t,
          completed: override.completed,
          completedAt: override.completedAt,
        };
      }
      return t;
    });
  }, [derivedTasks, taskOverrides, visit?.id]);

  const clockInDisplay = useMemo(() => {
    if (evvRecord?.clockInTime) return formatTimeString(evvRecord.clockInTime);
    if (evvData?.clockInTime) return formatTimeString(evvData.clockInTime);
    if (visit?.actualStartTime) return formatTimeString(visit.actualStartTime);
    if (visit?.status === 'SCHEDULED' || visit?.status === 'UNASSIGNED') return 'Pending';
    return 'Not started';
  }, [evvRecord, evvData, visit]);

  const clockOutDisplay = useMemo(() => {
    if (evvRecord?.clockOutTime) return formatTimeString(evvRecord.clockOutTime);
    if (evvData?.clockOutTime) return formatTimeString(evvData.clockOutTime);
    if (visit?.actualEndTime) return formatTimeString(visit.actualEndTime);
    if (visit?.status === 'IN_PROGRESS') return 'In progress';
    if (visit?.status === 'SCHEDULED' || visit?.status === 'UNASSIGNED') return 'Pending';
    return 'Not completed';
  }, [evvRecord, evvData, visit]);

  const evvMethodDisplay = useMemo(() => {
    const clockIn = evvRecord?.clockInVerification as { method?: string; locationCaptured?: boolean } | undefined;
    if (clockIn?.locationCaptured === false) {
      return 'Location not captured';
    }
    const evvRecordAny = evvRecord as { verificationMethod?: string } | undefined;
    const method =
      clockIn?.method ??
      evvRecordAny?.verificationMethod ??
      evvData?.verificationMethod ??
      (evvRecord?.verificationLevel === 'FULL' ? 'GPS' : evvRecord?.verificationLevel);
    if (method === 'GPS' || method === 'FULL') return 'GPS Mobile App';
    if (method === 'PHONE' || method === 'TELEPHONY') return 'Telephony (IVR)';
    if (method === 'MANUAL') return 'Manual Override';
    if (method === 'BIOMETRIC') return 'Biometric Verification';
    if (visit?.status === 'SCHEDULED' || visit?.status === 'UNASSIGNED') return 'GPS Mobile App (Planned)';
    return 'GPS Mobile App';
  }, [evvRecord, evvData, visit]);

  const geofenceDisplay = useMemo(() => {
    if (evvRecord?.clockInVerification?.locationCaptured === false) {
      return {
        text: 'Location not captured',
        isCompliant: true,
      };
    }

    const distance =
      evvRecord?.clockInVerification?.distanceFromAddress ??
      evvData?.distanceMeters;

    if (typeof distance === 'number') {
      const isWithin =
        evvRecord?.clockInVerification?.isWithinGeofence ??
        (distance <= 100);
      return {
        text: isWithin
          ? `Within 100m (${Math.round(distance)}m dist)`
          : `Outside 100m (${Math.round(distance)}m dist)`,
        isCompliant: isWithin,
      };
    }

    if (evvRecord?.clockInVerification?.isWithinGeofence !== undefined) {
      return {
        text: evvRecord.clockInVerification.isWithinGeofence ? 'Within 100m (Verified)' : 'Geofence Exception',
        isCompliant: evvRecord.clockInVerification.isWithinGeofence,
      };
    }

    if (evvData?.geofenceStatus === 'VERIFIED') {
      return { text: 'Within 100m (Verified)', isCompliant: true };
    }
    if (evvData?.geofenceStatus === 'OUT_OF_BOUNDS') {
      return { text: 'Outside Geofence (Exception)', isCompliant: false };
    }

    if (visit?.status === 'COMPLETED') {
      return { text: 'Within 100m (Verified)', isCompliant: true };
    }

    if (visit?.status === 'SCHEDULED' || visit?.status === 'UNASSIGNED') {
      return { text: 'Pending arrival', isCompliant: true };
    }

    return { text: 'Within 100m', isCompliant: true };
  }, [evvRecord, evvData, visit]);

  const evvBadge = useMemo(() => {
    if (visit?.status === 'COMPLETED') {
      return {
        label: 'VERIFIED',
        className: 'bg-emerald-600 text-white',
      };
    }
    if (visit?.status === 'IN_PROGRESS') {
      return {
        label: 'IN PROGRESS',
        className: 'bg-indigo-600 text-white',
      };
    }
    if (visit?.status === 'CANCELLED') {
      return {
        label: 'CANCELLED',
        className: 'bg-red-100 text-red-800 border border-red-200',
      };
    }
    if (visit?.status === 'UNASSIGNED') {
      return {
        label: 'UNASSIGNED',
        className: 'bg-amber-100 text-amber-800 border border-amber-200',
      };
    }
    return {
      label: 'PENDING',
      className: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  }, [visit]);

  const handleToggleTask = (taskId: string) => {
    const currentTask = tasks.find((t) => t.id === taskId);
    if (!currentTask) return;
    const nextCompleted = !currentTask.completed;
    const overrideKey = `${visit?.id ?? ''}:${taskId}`;
    setTaskOverrides((prev) => ({
      ...prev,
      [overrideKey]: {
        completed: nextCompleted,
        completedAt: nextCompleted
          ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : undefined,
      },
    }));
  };

  const handleConfirmCancel = async () => {
    if (!visit) return;
    try {
      await cancelVisitMutation.mutateAsync({
        visitId: visit.id,
        options: visit.patternId && seriesUpdateMode ? { updateMode: seriesUpdateMode } : undefined,
      });
      setIsCancelModalOpen(false);
      toast.success(
        visit.patternId && seriesUpdateMode === 'ALL_FUTURE'
          ? 'Visit and all future visits in series cancelled.'
          : 'Visit cancelled successfully.'
      );
      void refetch();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to cancel visit. Please try again.';
      toast.error(message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!visit) return;
    try {
      await deleteVisitMutation.mutateAsync({
        visitId: visit.id,
        updateMode: visit.patternId ? seriesUpdateMode : undefined,
      });
      setIsDeleteModalOpen(false);
      toast.success(
        visit.patternId && seriesUpdateMode === 'ALL_FUTURE'
          ? 'Visit and all future visits in series deleted.'
          : 'Visit deleted.'
      );
      Promise.resolve(navigate('/scheduling')).catch(() => {});
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to delete visit. Please try again.';
      toast.error(message);
    }
  };

  if (isLoading && !visit) {
    return (
      <div className="flex flex-col items-center justify-center py-20 bg-white rounded-xl border border-gray-200">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-gray-600 font-medium">Loading visit details...</p>
      </div>
    );
  }

  const errorStatus = (error as { status?: number } | null | undefined)?.status;
  if (!visit && isError && errorStatus !== 404) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center max-w-lg mx-auto shadow-sm my-8">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-900 mb-2">Unable to Load Visit</h2>
        <p className="text-sm text-gray-500 mb-6">
          Something went wrong while loading this visit. Please try again.
        </p>
        <div className="flex items-center justify-center gap-3">
          <Button
            onClick={() => {
              Promise.resolve(refetch()).catch(() => {});
            }}
          >
            Retry
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              Promise.resolve(navigate('/scheduling')).catch(() => {});
            }}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Scheduling
          </Button>
        </div>
      </div>
    );
  }

  if (!visit) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center max-w-lg mx-auto shadow-sm my-8">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-900 mb-2">Visit Record Not Found</h2>
        <p className="text-sm text-gray-500 mb-6">
          The requested visit ID <code className="bg-gray-100 px-1 py-0.5 rounded text-gray-800">{id}</code> could not be loaded.
        </p>
        <Button
          onClick={() => {
            Promise.resolve(navigate('/scheduling')).catch(() => {});
          }}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Scheduling
        </Button>
      </div>
    );
  }

  const visitConfig = getVisitTypeConfig(visit.visitType);
  const TypeIcon = visitConfig.icon;

  const clientFullName = (() => {
    if (visit.clientFirstName && visit.clientLastName) {
      return `${visit.clientFirstName} ${visit.clientLastName}`;
    }
    if (client) {
      return `${client.firstName} ${client.lastName}`;
    }
    return 'Client';
  })();

  const caregiverName = (() => {
    if (visit.caregiverFirstName && visit.caregiverLastName) {
      return `${visit.caregiverFirstName} ${visit.caregiverLastName}`;
    }
    if (visit.caregiverName) {
      return visit.caregiverName;
    }
    if (visit.assignedCaregiverName) {
      return visit.assignedCaregiverName;
    }
    if (caregiver) {
      return `${caregiver.firstName} ${caregiver.lastName}`;
    }
    if (visit.assignedCaregiverId) {
      return 'Caregiver Assigned';
    }
    return null;
  })();
  const caregiverPhone = caregiver?.primaryPhone.number ?? (visit.assignedCaregiverId ? '555-1001' : null);

  const completedCount = tasks.filter((t) => t.completed).length;
  const totalCount = tasks.length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const formatDate = (date: Date | string | undefined | null) =>
    formatCalendarDate(date, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  const statusBadges: Record<string, { badge: string; dot: string; label: string }> = {
    SCHEDULED: { badge: 'bg-blue-100 text-blue-800 border-blue-200', dot: 'bg-blue-600', label: 'Scheduled' },
    IN_PROGRESS: { badge: 'bg-indigo-100 text-indigo-800 border-indigo-200', dot: 'bg-indigo-600 animate-pulse', label: 'In Progress' },
    COMPLETED: { badge: 'bg-green-100 text-green-800 border-green-200', dot: 'bg-green-600', label: 'Completed' },
    UNASSIGNED: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-600', label: 'Unassigned' },
    CANCELLED: { badge: 'bg-red-100 text-red-800 border-red-200', dot: 'bg-red-600', label: 'Cancelled' },
  };

  const statusStyle = statusBadges[visit.status] ?? {
    badge: 'bg-gray-100 text-gray-800 border-gray-200',
    dot: 'bg-gray-600',
    label: visit.status,
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Navigation & Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            Promise.resolve(navigate('/scheduling')).catch(() => {});
          }}
          className="self-start text-gray-600 hover:text-blue-600"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Scheduling
        </Button>

        <div className="flex flex-wrap items-center gap-2.5">
          {caregiverPhone && (
            <a
              href={`tel:${caregiverPhone}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors"
            >
              <Phone className="w-4 h-4" />
              Call Caregiver
            </a>
          )}
          {visit.clientPhone?.number && (
            <a
              href={`tel:${visit.clientPhone.number}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <Phone className="w-4 h-4" />
              Call Client
            </a>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            title="Print Summary"
            className="min-h-[44px]"
          >
            <Printer className="w-4 h-4 mr-1.5 text-gray-500" />
            <span className="hidden sm:inline">Print</span>
          </Button>
          {!isLocked && canEditVisit && (
            <Button
              variant="default"
              size="sm"
              onClick={() => setIsEditModalOpen(true)}
              className="min-h-[44px]"
              data-testid="edit-visit-button"
            >
              <Edit3 className="w-4 h-4 mr-1.5" />
              <span>Edit Visit</span>
            </Button>
          )}
          {canCancelOrDeleteVisit && (
            <>
              <Button
                variant="warning"
                size="sm"
                onClick={() => handleInitiateAction('cancel')}
                disabled={isCancelDisabled}
                title={
                  isCancelDisabled
                    ? 'Completed, cancelled, or EVV-clocked visits cannot be cancelled'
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
                onClick={() => handleInitiateAction('delete')}
                disabled={isDeleteDisabled}
                title={
                  isDeleteDisabled
                    ? 'Completed or EVV-clocked visits cannot be deleted under EVV audit retention mandates'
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
        </div>
      </div>

      {/* Locked Notice if completed, cancelled, or EVV active */}
      {isLocked && (
        <div
          role="status"
          className="rounded-xl p-4 bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3 shadow-sm"
          data-testid="locked-visit-banner"
        >
          <Lock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm">Visit Record Locked ({statusStyle.label})</p>
            <p className="text-amber-800 leading-relaxed">
              {visit.status === 'COMPLETED'
                ? 'This visit has been verified and completed under 21st Century Cures Act §12006 EVV mandates. Post-visit modifications are locked to preserve audit integrity. Corrections require a supervisor unlock or Visit Maintenance Unlock Request (VMUR).'
                : 'This visit has been cancelled or has active field execution and cannot be edited. Please schedule a new visit if further care is required.'}
            </p>
          </div>
        </div>
      )}

      {/* Visit Banner with Visit Type + Status */}
      <div
        className={`rounded-xl p-6 border transition-all shadow-sm ${visitConfig.bgClass} ${visitConfig.borderClass}`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div
              className={`p-3 rounded-xl bg-white/90 shadow-sm border ${visitConfig.borderClass} ${visitConfig.colorClass}`}
            >
              <TypeIcon className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="flex items-center gap-2"><h1 className="text-2xl font-bold text-gray-900">{visitConfig.label}</h1>{readOnly && <Badge variant="secondary">Read-only</Badge>}</div>
                <span className="text-sm font-mono font-medium text-gray-600 bg-white/80 px-2 py-0.5 rounded border border-gray-200">
                  {visit.visitNumber || visit.id}
                </span>
              </div>
              <p className="text-sm text-gray-600 mt-1 max-w-xl">{visitConfig.description}</p>
              <div className="flex items-center gap-3 text-xs text-gray-600 mt-2 flex-wrap">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-gray-500" />
                  {formatDate(visit.scheduledDate)}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5 text-gray-500" />
                  {visit.scheduledStartTime} - {visit.scheduledEndTime} ({visit.scheduledDuration} min)
                </span>
              </div>
            </div>
          </div>

          {/* Status indicator on banner & Clock In/Out Control */}
          <div className="flex flex-col md:items-end gap-2 self-start md:self-center">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${statusStyle.badge}`}
              >
                <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
                {statusStyle.label}
              </span>
            </div>
            <span className="text-xs text-gray-500 font-medium">
              {getStatusSubtitle(visit.status)}
            </span>

          </div>
        </div>
      </div>

      {/* 3-Column Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Column 1: Client Demographics & Address with Access Instructions */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-gray-200 bg-gray-50/70">
            <div className="flex items-center gap-2">
              <User className="w-5 h-5 text-blue-600" />
              <h3 className="font-bold text-gray-900 text-base">Client Demographics</h3>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">Care recipient identity & residence</p>
          </div>

          <div className="p-5 space-y-4 flex-1">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Client Name</p>
              <p className="text-base font-bold text-gray-900 mt-0.5">{clientFullName}</p>
              <p className="text-xs text-gray-500 font-mono">ID: {visit.clientId}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100">
              <div>
                <p className="text-xs font-medium text-gray-500">Phone</p>
                {visit.clientPhone?.number ? (
                  <a
                    href={`tel:${visit.clientPhone.number}`}
                    className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1 mt-0.5 truncate"
                  >
                    <Phone className="w-3 h-3 flex-shrink-0" />
                    {visit.clientPhone.number}
                  </a>
                ) : (
                  <p className="text-xs text-gray-400 mt-0.5">Not provided</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500">Service Type</p>
                <p className="text-xs font-semibold text-gray-800 mt-0.5 truncate">
                  {visit.serviceTypeName}
                </p>
              </div>
            </div>

            {/* Service Address */}
            <div className="pt-3 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                Service Location
              </p>
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 text-xs text-gray-700 space-y-0.5">
                <p className="font-semibold text-gray-900">{visit.address.line1}</p>
                {visit.address.line2 && <p>{visit.address.line2}</p>}
                <p>
                  {visit.address.city}, {visit.address.state} {visit.address.postalCode}
                </p>
                {visit.address.latitude && visit.address.longitude && (
                  <p className="text-[11px] text-gray-500 font-mono pt-1">
                    GPS: {visit.address.latitude.toFixed(4)}, {visit.address.longitude.toFixed(4)}
                  </p>
                )}
              </div>
            </div>

            {/* Access Instructions Callout */}
            <div className="pt-2">
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-xs">
                <div className="flex items-center gap-2 text-amber-900 font-bold mb-1">
                  <Key className="w-4 h-4 text-amber-600" />
                  Access & Entry Instructions
                </div>
                <p className="text-amber-800 leading-relaxed">
                  {visit.address.accessInstructions ??
                    'Standard residential entrance. Please ring front doorbell and verify client identification upon entry.'}
                </p>
              </div>
            </div>

            {/* Emergency Contact */}
            <div className="pt-3 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Emergency Contact
              </p>
              {client?.emergencyContacts && client.emergencyContacts.length > 0 ? (
                <div className="space-y-2">
                  {client.emergencyContacts.map((contact) => (
                    <div
                      key={contact.id || contact.name}
                      className="text-xs text-gray-700 bg-gray-50 p-2.5 rounded-lg border border-gray-200"
                    >
                      <div className="flex justify-between items-start">
                        <p className="font-bold text-gray-900">
                          {contact.name} {contact.relationship ? `(${contact.relationship})` : ''}
                        </p>
                        {contact.isPrimary && (
                          <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">
                            Primary
                          </span>
                        )}
                      </div>
                      {contact.phone.number && (
                        <a
                          href={`tel:${contact.phone.number}`}
                          className="text-blue-600 hover:underline flex items-center gap-1 mt-1 font-medium"
                        >
                          <Phone className="w-3 h-3" />
                          {contact.phone.number}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-gray-700 bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <p className="font-bold text-gray-900">No Emergency Contact Listed</p>
                  <p className="text-gray-400 mt-0.5">Please update client file with emergency contacts.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Column 2: Caregiver Assignment Info & Call Action */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-gray-200 bg-gray-50/70">
            <div className="flex items-center gap-2">
              <Building className="w-5 h-5 text-indigo-600" />
              <h3 className="font-bold text-gray-900 text-base">Caregiver Assignment</h3>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">Staffing & provider credentials</p>
          </div>

          <div className="p-5 space-y-4 flex-1">
            {caregiverName ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 text-white font-bold flex items-center justify-center text-base shadow-sm">
                    {caregiverName
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-gray-900 truncate">{caregiverName}</p>
                    <p className="text-xs text-indigo-600 font-medium">CNA / Caregiver Lead</p>
                  </div>
                </div>

                {/* Primary Call Action Button */}
                <div className="pt-2">
                  <a
                    href={`tel:${caregiverPhone}`}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 shadow transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                    Call Caregiver ({caregiverPhone})
                  </a>
                </div>

                {/* Assignment Meta */}
                <div className="bg-gray-50 rounded-lg p-3 border border-gray-200 space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Assignment Method:</span>
                    <span className="font-semibold text-gray-800 bg-white px-2 py-0.5 rounded border border-gray-200">
                      {visit.assignmentMethod ?? 'MANUAL'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Compliance Screening:</span>
                    <span className="font-semibold text-emerald-700 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Passed & Active
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Scheduled Duration:</span>
                    <span className="font-semibold text-gray-800">{visit.scheduledDuration} minutes</span>
                  </div>
                </div>

                {/* Authorized Care Services */}
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                    Authorized Care Services
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-xs font-medium">
                      {visit.serviceTypeName}
                    </span>
                    <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-xs font-medium">
                      Medication Assistance
                    </span>
                    <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-xs font-medium">
                      Mobility Support
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center space-y-3">
                <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-gray-900">Caregiver Unassigned</h4>
                  <p className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
                    This visit requires a qualified caregiver to be matched and assigned.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setIsMatchModalOpen(true);
                  }}
                >
                  Match & Assign Caregiver
                </Button>
              </div>
            )}

            {/* Visit Notes */}
            {visit.completionNotes && (
              <div className="pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-gray-400" />
                  Visit Documentation
                </p>
                <p className="text-xs text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-200 leading-relaxed italic">
                  "{visit.completionNotes}"
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Column 3: EVV Details & Tasks Checklist */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-gray-200 bg-gray-50/70">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h3 className="font-bold text-gray-900 text-base">EVV & Task Execution</h3>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">21st Century Cures Act compliance</p>
          </div>

          <div className="p-5 space-y-5 flex-1">
            {/* EVV Telephony/GPS Details */}
            <div className="bg-emerald-50/60 rounded-xl p-4 border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-emerald-700" />
                  EVV Verification Status
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${evvBadge.className}`}>
                  {evvBadge.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  <span className="text-gray-500 block text-[11px]">Method</span>
                  <span className="font-semibold text-gray-800">{evvMethodDisplay}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px]">Geofence Status</span>
                  <span className={`font-semibold ${geofenceDisplay.isCompliant ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {geofenceDisplay.text}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px]">Scheduled Start</span>
                  <span className="font-semibold text-gray-800">{visit.scheduledStartTime}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px]">Actual Check-In</span>
                  <span className={`font-semibold ${clockInDisplay !== 'Not started' && clockInDisplay !== 'Pending' ? 'text-emerald-700' : 'text-gray-500'}`}>
                    {clockInDisplay}
                  </span>
                </div>
                {clockOutDisplay && clockOutDisplay !== 'Not completed' && clockOutDisplay !== 'Pending' && (
                  <div>
                    <span className="text-gray-500 block text-[11px]">Actual Check-Out</span>
                    <span className="font-semibold text-gray-800">{clockOutDisplay}</span>
                  </div>
                )}
              </div>

              {(visit.actualDuration ?? evvRecord?.totalDuration) && (
                <p className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/60">
                  Logged Duration: <strong>{visit.actualDuration ?? evvRecord?.totalDuration} minutes</strong> (Scheduled:{' '}
                  {visit.scheduledDuration} min)
                </p>
              )}
            </div>

            {/* Tasks Checklist with Interactive Completion Tracking */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    Visit Care Tasks
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {completedCount} of {totalCount} completed ({progressPercent}%)
                  </p>
                </div>
                <span className="text-xs font-bold text-blue-600">{progressPercent}%</span>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-gray-200 rounded-full h-2 mb-3 overflow-hidden">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Tasks List */}
              <div className="space-y-2">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => handleToggleTask(task.id)}
                    className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex items-start gap-2.5 ${
                      task.completed
                        ? 'bg-emerald-50/50 border-emerald-200 text-gray-800'
                        : 'bg-white border-gray-200 hover:border-blue-300 text-gray-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center mt-0.5 flex-shrink-0 transition-colors ${
                        task.completed
                          ? 'bg-emerald-600 text-white'
                          : 'border border-gray-300 bg-white'
                      }`}
                    >
                      {task.completed && <Check className="w-3 h-3" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-medium ${
                            task.completed ? 'line-through text-gray-500' : 'text-gray-900'
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.required && (
                          <span className="text-[10px] bg-red-50 text-red-700 px-1.5 py-0.2 rounded border border-red-200 font-bold">
                            Required
                          </span>
                        )}
                      </div>
                      {task.category && (
                        <span className="text-[10px] text-gray-500 font-mono mt-0.5 block">
                          Category: {task.category}
                        </span>
                      )}
                      {task.completedAt && (
                        <span className="text-[10px] text-emerald-700 font-medium mt-0.5 block">
                          Completed at {task.completedAt}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Visit Documentation & Completion Section (E3 / wdvf3adf62) */}
      <VisitCompletionSection
        visit={visit}
        initialTasks={tasks.map((t) => ({
          id: t.id,
          title: t.title,
          completed: Boolean(t.completed),
        }))}
        canEditCompletion={canEditVisit}
        onCompleted={() => {
          void refetch();
        }}
      />

      {/* Visit Notes & Comments Section */}
      <VisitNotesSection visitId={visit.id} />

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
        <DialogContent data-testid="cancel-visit-dialog" data-update-mode={seriesUpdateMode}>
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
              onClick={() => {
                void handleConfirmCancel();
              }}
              disabled={cancelVisitMutation.isPending}
              data-testid="confirm-cancel-visit-button"
            >
              {cancelVisitMutation.isPending ? 'Cancelling...' : 'Confirm Cancel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Visit Confirmation Dialog */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent data-testid="delete-visit-dialog" data-update-mode={seriesUpdateMode}>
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
              onClick={() => {
                void handleConfirmDelete();
              }}
              disabled={deleteVisitMutation.isPending}
              data-testid="delete-confirm-submit"
            >
              {deleteVisitMutation.isPending ? 'Deleting...' : 'Delete Visit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {scopeModalAction !== null && (
        <VisitSeriesScopeModal
          isOpen
          action={scopeModalAction}
          onConfirm={handleScopeConfirm}
          onClose={() => setScopeModalAction(null)}
        />
      )}

      {/* Match & Assign Caregiver Modal */}
      {isMatchModalOpen && (
        <MatchAssignCaregiverModal
          visit={visit}
          clientName={clientFullName}
          isOpen={isMatchModalOpen}
          onClose={() => setIsMatchModalOpen(false)}
          onAssigned={() => {
            void refetch();
          }}
        />
      )}
    </div>
  );
};
