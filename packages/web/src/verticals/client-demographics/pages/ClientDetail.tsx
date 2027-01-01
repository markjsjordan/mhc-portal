import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Edit,
  Trash2,
  Phone,
  Mail,
  MapPin,
  Calendar,
  User,
  Pill,
  AlertTriangle,
  FileText,
  Stethoscope,
  Shield,
  ClipboardList,
  FileCheck,
  CheckCircle2,
  XCircle,
  Pencil,
} from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { LoadingSpinner, ErrorMessage, StatusBadge, DemoBadge } from '@/core/components';
import { usePermissions, useSectionAccess } from '@/core/hooks';
import { useApiClient } from '@/core/hooks/api';
import { formatDate, formatPhone } from '@/core/utils';
import { createClientApiService } from '../services/client-api';
import type { ClientVisitHistoryEntry } from '../services/client-api';
import type { AdlLevel, CodeStatus, AllergySeverity } from '../types';
import { useClient, useDeleteClient } from '../hooks';
import {
  FamilyPortalAccessCard,
  ClientPortalAccessCard,
  VisitHistoryCard,
  EmergencyContactsCard,
  ClientImportantNotesCard,
  ClientPreferredScheduleCard,
} from '../components';

const TERMINAL_VISIT_STATUSES = new Set([
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW_CLIENT',
  'NO_SHOW_CAREGIVER',
  'INCOMPLETE',
]);

const ADL_LABELS: Record<string, string> = {
  bathing: 'Bathing',
  dressing: 'Dressing',
  toileting: 'Toileting',
  transferring: 'Transferring',
  feeding: 'Feeding',
};

const IADL_LABELS: Record<string, string> = {
  housekeeping: 'Housekeeping',
  laundry: 'Laundry',
  mealPrep: 'Meal Prep',
  medication: 'Med Mgmt',
  transportation: 'Transport',
};

const LEVEL_LABELS: Record<AdlLevel, string> = {
  independent: 'Independent',
  assistance: 'Assistance',
  dependent: 'Dependent',
};

const LEVEL_BADGE_STYLES: Record<AdlLevel, string> = {
  independent: 'bg-green-100 text-green-800 border-green-200',
  assistance: 'bg-amber-100 text-amber-800 border-amber-200',
  dependent: 'bg-red-100 text-red-800 border-red-200',
};

const CODE_STATUS_LABELS: Record<CodeStatus, string> = {
  full_code: 'Full Code',
  dnr: 'DNR',
  dni: 'DNI',
  dnr_dni: 'DNR / DNI',
  comfort_care: 'Comfort Care',
  unknown: 'Code Status Unknown',
};

const ALERT_CODE_STATUSES = new Set<CodeStatus>(['dnr', 'dni', 'dnr_dni', 'comfort_care']);

const ALLERGY_SEVERITY_STYLES: Record<AllergySeverity, string> = {
  MILD: 'bg-yellow-50 text-yellow-800 border-yellow-200',
  MODERATE: 'bg-orange-50 text-orange-800 border-orange-200',
  SEVERE: 'bg-red-50 text-red-800 border-red-200',
  LIFE_THREATENING: 'bg-red-100 text-red-900 border-red-300 font-semibold',
};

function calculateAge(dob?: string): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function isUnassignedVisit(visit: ClientVisitHistoryEntry): boolean {
  if (visit.status === 'UNASSIGNED') return true;
  if (TERMINAL_VISIT_STATUSES.has(visit.status)) return false;
  return !visit.caregiverFirstName && !visit.caregiverLastName;
}

function hasText(value: string | number | undefined | null): boolean {
  if (value === undefined || value === null) return false;
  return String(value).trim().length > 0;
}

const getUtilizationBarColor = (pct: number): string => {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-blue-600';
};

export const ClientDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { canAny } = usePermissions();
  const { canWrite, readOnly } = useSectionAccess('clients');
  const apiClient = useApiClient();
  const clientApi = useMemo(() => createClientApiService(apiClient), [apiClient]);
  const { data: client, isLoading, error, refetch } = useClient(id);
  const deleteClient = useDeleteClient();

  const { data: visitHistoryData } = useQuery({
    queryKey: ['client-upcoming-visits', client?.id],
    queryFn: () => clientApi.getClientVisitHistory(client!.id, { page: 1, limit: 50 }),
    enabled: Boolean(client?.id),
    retry: 1,
  });

  const isInactive = client?.status === 'INACTIVE';

  const upcomingVisits = useMemo(() => {
    if (!visitHistoryData?.items) return [];
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return visitHistoryData.items.filter(
      (visit) =>
        !TERMINAL_VISIT_STATUSES.has(visit.status) &&
        visit.scheduledDate.slice(0, 10) >= todayStr
    );
  }, [visitHistoryData]);

  const unassignedVisitsCount = useMemo(() => {
    if (!visitHistoryData?.items) return 0;
    return visitHistoryData.items.filter(isUnassignedVisit).length;
  }, [visitHistoryData]);

  const scheduledHours = useMemo(() => {
    if (!visitHistoryData?.items) return 0;
    const totalMinutes = visitHistoryData.items
      .filter((v) => !['CANCELLED', 'NO_SHOW_CLIENT', 'NO_SHOW_CAREGIVER'].includes(v.status))
      .reduce((sum, v) => sum + v.scheduledDuration, 0);
    return Math.round((totalMinutes / 60) * 10) / 10;
  }, [visitHistoryData]);

  const handleDelete = async () => {
    if (!client || !window.confirm('Are you sure you want to delete this client?')) {
      return;
    }

    try {
      await deleteClient.mutateAsync(client.id);
      await navigate('/clients');
    } catch {
      // Error is handled by mutation
    }
  };

  const handleScrollToNotes = () => {
    const el = document.getElementById('clinical-notes');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !client) {
    return (
      <ErrorMessage
        message={(error as Error).message || 'Failed to load client'}
        retry={() => {
          void refetch();
        }}
      />
    );
  }

  const fullName = [client.firstName, client.middleName, client.lastName]
    .filter(Boolean)
    .join(' ');
  const age = calculateAge(client.dateOfBirth);
  const canEdit = canAny(['clients:update', 'clients:write']) && canWrite;

  // Clinical alert derivations
  const evvUnsigned = !client.consents?.evv;
  const assessment = client.assessmentData;
  const codeStatus = assessment?.codeStatus;
  const conditions = (assessment?.conditions ?? []).filter((c) => hasText(c));
  const medicalDiagnoses = (assessment?.medicalDiagnoses ?? []).filter((d) =>
    hasText(d.description)
  );
  const primaryDiagnosis = medicalDiagnoses[0]?.description ?? conditions[0];
  const isFallRisk =
    conditions.some((c) => /fall/i.test(c)) ||
    medicalDiagnoses.some((d) => /fall/i.test(d.description)) ||
    assessment?.mobility === 'walker' ||
    assessment?.mobility === 'wheelchair';

  const structuredAllergies = (client.allergies ?? []).filter((a) => hasText(a.allergen));
  const legacyAllergies = (assessment?.allergies ?? []).filter((a) => hasText(a));
  const isNkda = Boolean(client.noKnownAllergies ?? assessment?.noKnownAllergies);

  const auth = client.authorizationInfo;
  const approvedHours = auth?.approvedHours ?? 0;
  const authUtilizationPct =
    approvedHours > 0 ? Math.min(100, Math.round((scheduledHours / approvedHours) * 100)) : 0;

  const adlEntries = Object.entries(assessment?.adls ?? {}).filter(
    (entry): entry is [string, AdlLevel] => Boolean(entry[1])
  );
  const iadlEntries = Object.entries(assessment?.iadls ?? {}).filter(
    (entry): entry is [string, AdlLevel] => Boolean(entry[1])
  );

  const physician = client.primaryPhysician;
  const consents = client.consents;
  const consentItems = [
    { key: 'careAgreement', label: 'Care Agreement', signed: Boolean(consents?.careAgreement) },
    { key: 'hipaa', label: 'HIPAA Privacy', signed: Boolean(consents?.hipaa) },
    {
      key: 'financialResponsibility',
      label: 'Financial Resp.',
      signed: Boolean(consents?.financialResponsibility),
    },
    { key: 'evv', label: 'EVV Consent', signed: Boolean(consents?.evv) },
  ];

  return (
    <div className="w-full space-y-5">
      {/* Back navigation */}
      <div className="w-full flex items-center">
        <Link to="/clients">
          <Button variant="ghost" size="sm" className="min-h-[40px] px-3">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back
          </Button>
        </Link>
      </div>

      {/* Clinical Header Banner */}
      <div
        data-testid="clinical-header-banner"
        className="w-full rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-col gap-4 md:flex-row md:justify-between md:items-start">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 break-words">
                {client.preferredName ?? fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                {client.isDemoData && <DemoBadge size="md" />}
                {readOnly && <Badge variant="secondary">Read-only</Badge>}
                <StatusBadge status={client.status} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
              <span className="font-medium text-gray-900">{client.clientNumber}</span>
              <span>•</span>
              <span>
                DOB: {formatDate(client.dateOfBirth)}
                {age !== null ? ` (${age} yrs)` : ''}
              </span>
              {client.gender && (
                <>
                  <span>•</span>
                  <span>{client.gender}</span>
                </>
              )}
              {client.preferredName && (
                <>
                  <span>•</span>
                  <span>Legal: {fullName}</span>
                </>
              )}
            </div>

            {/* Scannable Clinical Alert Badges */}
            <div
              className="flex flex-wrap items-center gap-2 pt-1"
              data-testid="clinical-alert-badges"
            >
              {evvUnsigned && (
                <Badge
                  variant="outline"
                  className="bg-amber-50 text-amber-800 border-amber-300 font-medium"
                >
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  EVV Consent Unsigned
                </Badge>
              )}
              {isFallRisk && (
                <Badge
                  variant="outline"
                  className="bg-red-50 text-red-800 border-red-300 font-medium"
                >
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  Fall Risk
                </Badge>
              )}
              {unassignedVisitsCount > 0 && (
                <Badge
                  variant="outline"
                  className="bg-orange-50 text-orange-800 border-orange-300 font-medium"
                >
                  {unassignedVisitsCount} Unassigned Visit{unassignedVisitsCount !== 1 ? 's' : ''}
                </Badge>
              )}
              {codeStatus && (
                <Badge
                  variant="outline"
                  className={
                    ALERT_CODE_STATUSES.has(codeStatus)
                      ? 'bg-red-100 text-red-900 border-red-400 font-semibold'
                      : 'bg-blue-50 text-blue-800 border-blue-200 font-medium'
                  }
                >
                  {CODE_STATUS_LABELS[codeStatus]}
                </Badge>
              )}
              {primaryDiagnosis && (
                <Badge
                  variant="outline"
                  className="bg-slate-100 text-slate-800 border-slate-300 font-medium"
                >
                  Dx: {primaryDiagnosis}
                </Badge>
              )}
            </div>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 md:shrink-0">
              <Link to={`/clients/${client.id}/edit`}>
                <Button variant="outline" className="min-h-[40px] px-3">
                  <Edit className="h-4 w-4 mr-1.5" />
                  Edit
                </Button>
              </Link>
              <Button
                variant="destructive"
                className="min-h-[40px] px-3"
                onClick={() => {
                  void handleDelete();
                }}
                disabled={deleteClient.isPending}
              >
                <Trash2 className="h-4 w-4 mr-1.5" />
                {deleteClient.isPending ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Horizontal Quick Actions Bar */}
      <div
        data-testid="sticky-quick-actions-bar"
        className="sticky top-0 z-20 w-full rounded-lg border border-gray-200 bg-white/95 backdrop-blur px-4 py-2.5 shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/clients/${client.id}/medications`}>
            <Button variant="outline" size="sm" className="h-9">
              <Pill className="h-4 w-4 mr-1.5" />
              Medications
            </Button>
          </Link>
          <Link to={`/incidents/new?clientId=${client.id}`}>
            <Button variant="outline" size="sm" className="h-9">
              <AlertTriangle className="h-4 w-4 mr-1.5" />
              Report Incident
            </Button>
          </Link>
          <Link to={`/scheduling?clientId=${client.id}`}>
            <Button variant="outline" size="sm" className="h-9">
              <Calendar className="h-4 w-4 mr-1.5" />
              Schedule Visit
            </Button>
          </Link>
          <Link to={`/scheduling?clientId=${client.id}&assign=true`}>
            <Button variant="outline" size="sm" className="h-9">
              <User className="h-4 w-4 mr-1.5" />
              Assign Caregiver
            </Button>
          </Link>
          {client.primaryPhone?.number ? (
            <a href={`tel:${client.primaryPhone.number}`}>
              <Button variant="outline" size="sm" className="h-9">
                <Phone className="h-4 w-4 mr-1.5" />
                Call Client
              </Button>
            </a>
          ) : (
            <Button variant="outline" size="sm" className="h-9" disabled title="No phone number on file">
              <Phone className="h-4 w-4 mr-1.5" />
              Call Client
            </Button>
          )}
          <Button variant="outline" size="sm" className="h-9" onClick={handleScrollToNotes}>
            <FileText className="h-4 w-4 mr-1.5" />
            Add Clinical Note
          </Button>
        </div>
      </div>

      {/* Inactive Client Upcoming Visits Warning */}
      {isInactive && upcomingVisits.length > 0 && (
        <div
          role="alert"
          data-testid="inactive-upcoming-visits-warning"
          className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-900"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">
              Inactive client has {upcomingVisits.length} upcoming{' '}
              {upcomingVisits.length === 1 ? 'visit' : 'visits'}
            </p>
            <p className="mt-1 text-amber-800">
              Visits are not automatically cancelled when a client is marked Inactive. Please review
              and reschedule or cancel them in{' '}
              <Link
                to={`/scheduling?clientId=${client.id}`}
                className="font-medium underline hover:text-amber-950"
              >
                Scheduling
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Upper 3-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Column 1: Demographics & Care Team */}
        <div className="space-y-4">
          <Card data-testid="demographics-care-team-card">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base font-semibold">Demographics &amp; Care Team</CardTitle>
              {canEdit && (
                <Link to={`/clients/${client.id}/edit`}>
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    Edit Details
                  </Button>
                </Link>
              )}
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Client Contact
                </h4>
                {client.primaryPhone ? (
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-gray-400 shrink-0" />
                    <div>
                      <p className="font-medium text-gray-900">
                        {formatPhone(client.primaryPhone.number)}
                      </p>
                      <p className="text-xs text-gray-500">
                        {client.primaryPhone.type}
                        {client.primaryPhone.canReceiveSMS && ' • SMS Enabled'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-500">No phone number on file</p>
                )}
                {client.email && (
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-gray-400 shrink-0" />
                    <p className="text-gray-900 break-all">{client.email}</p>
                  </div>
                )}
                {client.primaryAddress.line1 ? (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-gray-900">{client.primaryAddress.line1}</p>
                      {client.primaryAddress.line2 && (
                        <p className="text-gray-900">{client.primaryAddress.line2}</p>
                      )}
                      <p className="text-gray-900">
                        {client.primaryAddress.city}, {client.primaryAddress.state}{' '}
                        {client.primaryAddress.postalCode}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-500">No address on file</p>
                )}
              </div>

              {physician && (hasText(physician.name) || hasText(physician.phone?.number)) && (
                <div className="pt-3 border-t border-gray-100 space-y-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <Stethoscope className="h-3.5 w-3.5" />
                    Primary Physician
                  </h4>
                  {hasText(physician.name) && (
                    <p className="font-medium text-gray-900">{physician.name}</p>
                  )}
                  {physician.phone?.number && hasText(physician.phone.number) && (
                    <p className="text-gray-600">{formatPhone(physician.phone.number)}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <EmergencyContactsCard client={client} />
        </div>

        {/* Column 2: Clinical Alerts & Notes */}
        <div id="clinical-notes" className="space-y-4">
          <Card data-testid="clinical-alerts-card">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base font-semibold">Clinical Alerts &amp; Notes</CardTitle>
              {canEdit && (
                <Link to={`/clients/${client.id}/edit`}>
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    Edit Alerts
                  </Button>
                </Link>
              )}
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                  Allergies
                </h4>
                {(() => {
                  if (structuredAllergies.length > 0) {
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {structuredAllergies.map((a, idx) => (
                          <Badge
                            key={a.id ?? `allergy-${idx}`}
                            variant="outline"
                            className={ALLERGY_SEVERITY_STYLES[a.severity]}
                          >
                            {a.allergen} ({a.severity.replace(/_/g, ' ')})
                          </Badge>
                        ))}
                      </div>
                    );
                  }
                  if (legacyAllergies.length > 0) {
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {legacyAllergies.map((a, idx) => (
                          <Badge
                            key={`legacy-${idx}`}
                            variant="outline"
                            className="bg-red-50 text-red-800 border-red-200"
                          >
                            {a}
                          </Badge>
                        ))}
                      </div>
                    );
                  }
                  if (isNkda) {
                    return <p className="text-gray-700 font-medium">No Known Drug Allergies (NKDA)</p>;
                  }
                  return <p className="text-gray-500">Not documented</p>;
                })()}
              </div>

              <div className="pt-3 border-t border-gray-100">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">
                  Diet / Nutrition
                </h4>
                <p className="text-gray-900">
                  {hasText(assessment?.dietaryNeeds)
                    ? assessment?.dietaryNeeds
                    : 'No dietary restrictions documented'}
                </p>
              </div>
            </CardContent>
          </Card>

          <ClientImportantNotesCard clientId={client.id} />
        </div>

        {/* Column 3: Authorization & Utilization */}
        <Card data-testid="authorization-utilization-card" className="h-fit">
          <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-gray-500" />
              Authorization &amp; Utilization
            </CardTitle>
            {canEdit && (
              <Link to={`/clients/${client.id}/edit`}>
                <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
                  <Pencil className="h-3.5 w-3.5 mr-1" />
                  Edit Auth
                </Button>
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {auth && (hasText(auth.number) || approvedHours > 0 || hasText(auth.validFrom)) ? (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-xs font-medium text-gray-500">Auth #</dt>
                    <dd className="mt-0.5 font-semibold text-gray-900">
                      {auth.number ?? 'N/A'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-gray-500">Valid Dates</dt>
                    <dd className="mt-0.5 text-gray-900">
                      {auth.validFrom ? formatDate(auth.validFrom) : '—'} –{' '}
                      {auth.validTo ? formatDate(auth.validTo) : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-1.5 pt-2 border-t border-gray-100">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-gray-700">Hours Utilization</span>
                    <span className="text-gray-600">
                      {scheduledHours} / {approvedHours} hrs ({authUtilizationPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${getUtilizationBarColor(authUtilizationPct)}`}
                      style={{ width: `${authUtilizationPct}%` }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-gray-500">No active authorization on file.</p>
            )}

            {unassignedVisitsCount > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-2">
                <span>
                  <strong>{unassignedVisitsCount}</strong> pending unassigned{' '}
                  {unassignedVisitsCount === 1 ? 'visit' : 'visits'}
                </span>
                <Link
                  to={`/scheduling?clientId=${client.id}&assign=true`}
                  className="font-semibold underline hover:text-amber-950 whitespace-nowrap"
                >
                  Assign now
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Mid-Page 2-Column Clinical Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card data-testid="care-assessment-card">
          <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-gray-500" />
              Care Assessment (ADLs &amp; IADLs)
            </CardTitle>
            {canEdit && (
              <Link to={`/clients/${client.id}/edit`}>
                <Button variant="outline" size="sm" className="h-8 text-xs">
                  Update Assessment
                </Button>
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {adlEntries.length > 0 || iadlEntries.length > 0 ? (
              <>
                {adlEntries.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                      ADLs
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {adlEntries.map(([key, level]) => (
                        <Badge
                          key={key}
                          variant="outline"
                          className={LEVEL_BADGE_STYLES[level]}
                        >
                          {ADL_LABELS[key] ?? key}: {LEVEL_LABELS[level]}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                {iadlEntries.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                      IADLs
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {iadlEntries.map(([key, level]) => (
                        <Badge
                          key={key}
                          variant="outline"
                          className={LEVEL_BADGE_STYLES[level]}
                        >
                          {IADL_LABELS[key] ?? key}: {LEVEL_LABELS[level]}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-gray-500">No ADL/IADL assessment recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <ClientPreferredScheduleCard clientId={client.id} />
      </div>

      {/* Full-Width Visit History & Caregiver Assignments Table */}
      <div id="visit-history">
        <VisitHistoryCard clientId={client.id} />
      </div>

      {/* Compact Full-Width Compliance & Access Strip */}
      <Card data-testid="compliance-access-strip">
        <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <FileCheck className="h-4 w-4 text-gray-500" />
            Compliance &amp; Access
          </CardTitle>
          {canEdit && (
            <Link to={`/clients/${client.id}/edit`}>
              <Button variant="outline" size="sm" className="h-8 text-xs">
                Request Signature
              </Button>
            </Link>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {consentItems.map((item) => (
              <Badge
                key={item.key}
                variant="outline"
                className={
                  item.signed
                    ? 'bg-green-50 text-green-800 border-green-200'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }
              >
                {item.signed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-green-600" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 mr-1 text-amber-600" />
                )}
                {item.label}: {item.signed ? 'Signed' : 'Unsigned'}
              </Badge>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
            <ClientPortalAccessCard clientId={client.id} />
            <FamilyPortalAccessCard clientId={client.id} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
