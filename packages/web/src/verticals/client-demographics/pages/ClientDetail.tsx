import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Edit, Trash2, Phone, Mail, MapPin, Calendar, User, Pill, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { LoadingSpinner, ErrorMessage, StatusBadge, DemoBadge } from '@/core/components';
import { usePermissions, useSectionAccess } from '@/core/hooks';
import { useApiClient } from '@/core/hooks/api';
import { formatDate, formatPhone } from '@/core/utils';
import { createClientApiService } from '../services/client-api';
import { useClient, useDeleteClient } from '../hooks';
import {
  FamilyPortalAccessCard,
  ClientPortalAccessCard,
  VisitHistoryCard,
  ClientTimelineCard,
  ClientIntakeDetailsCards,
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

export const ClientDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { canAny } = usePermissions();
  const { canWrite, readOnly } = useSectionAccess('clients');
  const apiClient = useApiClient();
  const clientApi = useMemo(() => createClientApiService(apiClient), [apiClient]);
  const { data: client, isLoading, error, refetch } = useClient(id);
  const deleteClient = useDeleteClient();

  const isInactive = client?.status === 'INACTIVE';
  const { data: visitHistoryData } = useQuery({
    queryKey: ['client-upcoming-visits', client?.id],
    queryFn: () => clientApi.getClientVisitHistory(client!.id, { page: 1, limit: 50 }),
    enabled: Boolean(client?.id && isInactive),
    retry: 1,
  });

  const upcomingVisits = useMemo(() => {
    if (!isInactive || !visitHistoryData?.items) return [];
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return visitHistoryData.items.filter(
      (visit) =>
        !TERMINAL_VISIT_STATUSES.has(visit.status) &&
        visit.scheduledDate.slice(0, 10) >= todayStr
    );
  }, [isInactive, visitHistoryData]);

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

  return (
    <div className="space-y-6">
      <div className="w-full flex items-center">
        <Link to="/clients">
          <Button variant="ghost" size="sm" className="min-h-[44px] px-3">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back
          </Button>
        </Link>
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:justify-between md:items-start">
        <div className="min-w-0 flex-1">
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
          <p className="text-sm text-gray-600 mt-1">{client.clientNumber}</p>
        </div>
        {canAny(['clients:update', 'clients:write']) && canWrite && (
          <div className="flex flex-wrap items-center gap-2 md:shrink-0">
            <Link to={`/clients/${client.id}/edit`}>
              <Button variant="outline" className="min-h-[44px] px-3">
                <Edit className="h-4 w-4 mr-1.5" />
                Edit
              </Button>
            </Link>
            <Button
              variant="destructive"
              className="min-h-[44px] px-3"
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-medium">Personal Information</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <dt className="text-sm font-medium text-gray-500">Full Name</dt>
                  <dd className="mt-1 text-sm text-gray-900">{fullName}</dd>
                </div>
                {client.preferredName && (
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Preferred Name</dt>
                    <dd className="mt-1 text-sm text-gray-900">{client.preferredName}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-sm font-medium text-gray-500">Date of Birth</dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {formatDate(client.dateOfBirth)}
                  </dd>
                </div>
                {client.gender && (
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Gender</dt>
                    <dd className="mt-1 text-sm text-gray-900">{client.gender}</dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-medium">Contact Information</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {client.primaryPhone && (
                  <div className="flex items-center gap-3">
                    <Phone className="h-5 w-5 text-gray-400" />
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {formatPhone(client.primaryPhone.number)}
                      </p>
                      <p className="text-xs text-gray-500">
                        {client.primaryPhone.type}
                        {client.primaryPhone.canReceiveSMS && ' • SMS Enabled'}
                      </p>
                    </div>
                  </div>
                )}
                {client.email && (
                  <div className="flex items-center gap-3">
                    <Mail className="h-5 w-5 text-gray-400" />
                    <p className="text-sm text-gray-900">{client.email}</p>
                  </div>
                )}
                {client.primaryAddress.line1 ? (
                  <div className="flex items-start gap-3">
                    <MapPin className="h-5 w-5 text-gray-400 mt-0.5" />
                    <div>
                      <p className="text-sm text-gray-900">{client.primaryAddress.line1}</p>
                      {client.primaryAddress.line2 && (
                        <p className="text-sm text-gray-900">{client.primaryAddress.line2}</p>
                      )}
                      <p className="text-sm text-gray-900">
                        {client.primaryAddress.city}, {client.primaryAddress.state}{' '}
                        {client.primaryAddress.postalCode}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <MapPin className="h-5 w-5 text-gray-400 mt-0.5" />
                    <p className="text-sm text-gray-500">No address on file</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <EmergencyContactsCard client={client} />

          <ClientImportantNotesCard clientId={client.id} />

          <ClientPreferredScheduleCard clientId={client.id} />

          {/* Intake Details: Physician, Insurance & Authorization, Assessment, Care Plan, Schedule, Consents */}
          <ClientIntakeDetailsCards client={client} />

          {/* Portal Access (client + family) */}
          <ClientPortalAccessCard clientId={client.id} />
          <FamilyPortalAccessCard clientId={client.id} />

          {/* Visit History */}
          <div id="visit-history">
            <VisitHistoryCard clientId={client.id} />
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-medium">Quick Actions</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Link to={`/clients/${client.id}/medications`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-start">
                    <Pill className="h-4 w-4 mr-2" />
                    View Medications
                  </Button>
                </Link>
                <Link to={`/incidents/new?clientId=${client.id}`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-start">
                    <AlertTriangle className="h-4 w-4 mr-2" />
                    Report Incident
                  </Button>
                </Link>
                <Link to={`/scheduling?clientId=${client.id}`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-start">
                    <Calendar className="h-4 w-4 mr-2" />
                    Schedule Visit
                  </Button>
                </Link>
                <Link to={`/scheduling?clientId=${client.id}&assign=true`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-start">
                    <User className="h-4 w-4 mr-2" />
                    Assign Caregiver
                  </Button>
                </Link>
                {client.primaryPhone?.number ? (
                  <a href={`tel:${client.primaryPhone.number}`} className="block">
                    <Button variant="outline" size="sm" className="w-full justify-start">
                      <Phone className="h-4 w-4 mr-2" />
                      Call Client ({formatPhone(client.primaryPhone.number)})
                    </Button>
                  </a>
                ) : (
                  <Button variant="outline" size="sm" className="w-full justify-start" disabled title="No phone number on file">
                    <Phone className="h-4 w-4 mr-2" />
                    Call Client (No phone)
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <ClientTimelineCard
            clientId={client.id}
            createdAt={client.createdAt}
            intakeDate={client.intakeDate}
            dischargeDate={client.dischargeDate}
          />
        </div>
      </div>
    </div>
  );
};
