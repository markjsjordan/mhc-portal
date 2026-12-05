import React from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Edit, Trash2, Phone, Mail, MapPin, Calendar, User, Pill, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { LoadingSpinner, ErrorMessage, StatusBadge, DemoBadge } from '@/core/components';
import { usePermissions, useSectionAccess } from '@/core/hooks';
import { formatDate, formatPhone } from '@/core/utils';
import { useClient, useDeleteClient } from '../hooks';
import { FamilyPortalAccessCard } from '../components';

export const ClientDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const { canWrite, readOnly } = useSectionAccess('clients');
  const { data: client, isLoading, error, refetch } = useClient(id);
  const deleteClient = useDeleteClient();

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

  const allergies = client.allergies ?? [];
  const hasAllergies = allergies.length > 0;
  const hasSevereAllergy = allergies.some(
    (a) => a.severity === 'LIFE_THREATENING' || a.severity === 'SEVERE'
  );
  let allergyCardClassName: string | undefined;
  if (hasAllergies) {
    allergyCardClassName = hasSevereAllergy
      ? 'border-red-300 bg-red-50/40'
      : 'border-amber-300 bg-amber-50/40';
  }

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
        {can('clients:write') && canWrite && (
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

          <Card className={allergyCardClassName}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg font-medium flex items-center gap-2">
                  <AlertTriangle
                    className={
                      hasAllergies
                        ? 'h-5 w-5 text-red-600'
                        : 'h-5 w-5 text-gray-400'
                    }
                  />
                  Allergies
                </CardTitle>
                {hasAllergies && (
                  <Badge variant="destructive">
                    {allergies.length}{' '}
                    {allergies.length === 1 ? 'Allergy' : 'Allergies'}
                  </Badge>
                )}
                {!hasAllergies && client.noKnownAllergies && (
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                    NKDA — No Known Allergies
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {hasAllergies && (
                <ul className="space-y-3">
                  {allergies.map((allergy) => (
                    <li
                      key={allergy.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md border border-red-200 bg-white p-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-gray-900">{allergy.allergen}</p>
                        {allergy.reaction && (
                          <p className="text-xs text-gray-600 mt-0.5">
                            Reaction: {allergy.reaction}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-xs">
                          {allergy.type}
                        </Badge>
                        <Badge
                          variant={
                            allergy.severity === 'LIFE_THREATENING' ||
                            allergy.severity === 'SEVERE'
                              ? 'destructive'
                              : 'secondary'
                          }
                          className="text-xs"
                        >
                          {allergy.severity.replace('_', ' ')}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!hasAllergies && client.noKnownAllergies && (
                <p className="text-sm text-emerald-800">
                  Client has no known drug, food, or environmental allergies (NKDA).
                </p>
              )}
              {!hasAllergies && !client.noKnownAllergies && (
                <p className="text-sm text-gray-500">No allergies recorded on file.</p>
              )}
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

          {client.emergencyContacts.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg font-medium">Emergency Contacts</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {client.emergencyContacts.map((contact) => (
                    <div key={contact.id} className="border-b border-gray-200 last:border-0 pb-4 last:pb-0">
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="font-medium text-gray-900">{contact.name}</p>
                          <p className="text-sm text-gray-600">{contact.relationship}</p>
                        </div>
                        {contact.isPrimary && (
                          <Badge variant="secondary">
                            Primary
                          </Badge>
                        )}
                      </div>
                      <div className="mt-2 space-y-1">
                        <p className="text-sm text-gray-600">
                          {formatPhone(contact.phone.number)}
                        </p>
                        {contact.email && (
                          <p className="text-sm text-gray-600">{contact.email}</p>
                        )}
                        {contact.canMakeHealthcareDecisions && (
                          <p className="text-xs text-gray-500">
                            Authorized for healthcare decisions
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Family Portal Access */}
          <FamilyPortalAccessCard clientId={client.id} />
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

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-medium">Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="h-2 w-2 mt-2 rounded-full bg-green-500" />
                  <div>
                    <p className="text-sm font-medium text-gray-900">Client Created</p>
                    <p className="text-xs text-gray-600">
                      {formatDate(client.createdAt)}
                    </p>
                  </div>
                </div>
                {client.intakeDate && (
                  <div className="flex items-start gap-3">
                    <div className="h-2 w-2 mt-2 rounded-full bg-blue-500" />
                    <div>
                      <p className="text-sm font-medium text-gray-900">Intake Completed</p>
                      <p className="text-xs text-gray-600">
                        {formatDate(client.intakeDate)}
                      </p>
                    </div>
                  </div>
                )}
                {client.dischargeDate && (
                  <div className="flex items-start gap-3">
                    <div className="h-2 w-2 mt-2 rounded-full bg-red-500" />
                    <div>
                      <p className="text-sm font-medium text-gray-900">Discharged</p>
                      <p className="text-xs text-gray-600">
                        {formatDate(client.dischargeDate)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
