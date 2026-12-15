/**
 * Edit Caregiver Page
 *
 * Dedicated page for editing caregiver fields with optimistic locking support.
 * Pre-populates with existing caregiver data and handles PATCH requests.
 */
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.js';
import { Card, CardContent } from '@/components/ui/card.js';
import { ErrorMessage, LoadingSpinner } from '@/core/components/index.js';
import { getApiErrorMessage } from '../../../lib/api-error.js';
import { CaregiverForm } from '../components/CaregiverForm.js';
import type { CaregiverFormValues } from '../components/CaregiverForm.js';
import { useCaregiver, useCaregiverApi } from '../hooks/index.js';
import type { Caregiver } from '../types/index.js';

function extractEmergencyPhone(caregiver: Caregiver): string {
  const rawPhone = caregiver.emergencyContacts?.[0]?.phone as
    | string
    | { number?: string }
    | undefined;
  if (typeof rawPhone === 'string') return rawPhone;
  return rawPhone?.number ?? '';
}

function caregiverToFormValues(caregiver: Caregiver): CaregiverFormValues {
  return {
    firstName: caregiver.firstName || '',
    lastName: caregiver.lastName || '',
    middleName: caregiver.middleName ?? '',
    preferredName: caregiver.preferredName ?? '',
    email: caregiver.email || '',
    phoneNumber: caregiver.primaryPhone.number,
    phoneType: caregiver.primaryPhone.type,
    dateOfBirth: caregiver.dateOfBirth ? (String(caregiver.dateOfBirth).split('T')[0] ?? '') : '',
    employmentType: caregiver.employmentType,
    hireDate: caregiver.hireDate ? (String(caregiver.hireDate).split('T')[0] ?? '') : '',
    role: caregiver.role,
    status: caregiver.status,
    branchIdsRaw: caregiver.branchIds.join(', '),
    primaryBranchId: caregiver.primaryBranchId || '',
    payRateAmount: caregiver.payRate?.amount != null ? caregiver.payRate.amount.toString() : '',
    payRateUnit: caregiver.payRate?.unit ?? 'HOURLY',
    payRateEffectiveDate: caregiver.payRate?.effectiveDate
      ? (String(caregiver.payRate.effectiveDate).split('T')[0] ?? '')
      : '',
    addressLine1: caregiver.primaryAddress?.line1 ?? '',
    addressLine2: caregiver.primaryAddress?.line2 ?? '',
    addressCity: caregiver.primaryAddress?.city ?? '',
    addressState: caregiver.primaryAddress?.state ?? '',
    addressPostalCode: caregiver.primaryAddress?.postalCode ?? '',
    emergencyContactName: caregiver.emergencyContacts?.[0]?.name ?? '',
    emergencyContactRelationship: caregiver.emergencyContacts?.[0]?.relationship ?? '',
    emergencyContactPhone: extractEmergencyPhone(caregiver),
  };
}

function formValuesToPayload(values: CaregiverFormValues, originalVersion: number): Record<string, unknown> {
  const parsedBranchIds = values.branchIdsRaw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  const primaryBranchId = values.primaryBranchId.trim();
  const branchIds =
    primaryBranchId && !parsedBranchIds.includes(primaryBranchId)
      ? [...parsedBranchIds, primaryBranchId]
      : parsedBranchIds;

  return {
    firstName: values.firstName,
    lastName: values.lastName,
    middleName: values.middleName,
    preferredName: values.preferredName,
    email: values.email,
    primaryPhone: {
      number: values.phoneNumber,
      type: values.phoneType,
    },
    ...(values.dateOfBirth ? { dateOfBirth: new Date(values.dateOfBirth).toISOString() } : {}),
    employmentType: values.employmentType,
    ...(values.hireDate ? { hireDate: new Date(values.hireDate).toISOString() } : {}),
    role: values.role,
    status: values.status,
    branchIds,
    primaryBranchId,
    payRate: {
      amount: parseFloat(values.payRateAmount),
      unit: values.payRateUnit,
      ...(values.payRateEffectiveDate
        ? { effectiveDate: new Date(values.payRateEffectiveDate).toISOString() }
        : {}),
    },
    primaryAddress: {
      line1: values.addressLine1,
      line2: values.addressLine2,
      city: values.addressCity,
      state: values.addressState,
      postalCode: values.addressPostalCode,
    },
    emergencyContacts: [
      {
        name: values.emergencyContactName,
        relationship: values.emergencyContactRelationship,
        phone: values.emergencyContactPhone,
      },
    ],
    version: originalVersion,
  };
}

interface EditCaregiverFormContainerProps {
  caregiver: Caregiver;
}

const EditCaregiverFormContainer: React.FC<EditCaregiverFormContainerProps> = ({ caregiver }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const caregiverApi = useCaregiverApi();
  const [formValues, setFormValues] = useState<CaregiverFormValues>(() =>
    caregiverToFormValues(caregiver)
  );
  const [hasChanges, setHasChanges] = useState(false);

  const navigateBackToDetail = () => {
    Promise.resolve(navigate(`/caregivers/${caregiver.id}`)).catch((err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Navigation failed');
    });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      caregiverApi.updateCaregiver(caregiver.id, payload as unknown as Partial<Caregiver>),
    onSuccess: () => {
      toast.success('Caregiver updated successfully');
      setHasChanges(false);
      void queryClient.invalidateQueries({ queryKey: ['caregiver', caregiver.id] });
      void queryClient.invalidateQueries({ queryKey: ['caregivers'] });
      navigateBackToDetail();
    },
    onError: (error: { response?: { data?: { error?: string; message?: string } } }) => {
      console.error('Failed to update caregiver:', error);
      if (error.response?.data?.error === 'OPTIMISTIC_LOCK_FAILURE') {
        toast.error('Record was modified by another user. Please refresh and try again.');
      } else {
        toast.error(getApiErrorMessage(error, 'Failed to update caregiver'));
      }
    },
  });

  const handleSave = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const payload = formValuesToPayload(formValues, caregiver.version ?? 0);
    updateMutation.mutate(payload);
  };

  const handleCancel = () => {
    if (hasChanges) {
      if (window.confirm('Discard unsaved changes?')) {
        navigateBackToDetail();
      }
    } else {
      navigateBackToDetail();
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="w-full flex items-center">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-[44px] px-3"
          onClick={handleCancel}
          aria-label="Back to caregiver"
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back
        </Button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          Edit Caregiver: {caregiver.firstName || 'Unknown'}
        </h1>
        <p className="text-gray-600 mt-1">
          {caregiver.employeeNumber} &middot; {caregiver.role}
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <form onSubmit={handleSave} noValidate className="space-y-6">
            <CaregiverForm
              values={formValues}
              onChange={(values) => {
                setFormValues(values);
                setHasChanges(true);
              }}
              disabled={updateMutation.isPending}
            />

            <div className="flex justify-end gap-3 pt-4 border-t border-border">
              <Button
                type="button"
                onClick={handleCancel}
                variant="outline"
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="default"
                disabled={!hasChanges || updateMutation.isPending}
              >
                {updateMutation.isPending && <LoadingSpinner size="sm" />}
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export const EditCaregiverPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { data: caregiver, isLoading, error, refetch } = useCaregiver(id);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !caregiver) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <ErrorMessage
          message={(error as Error | null)?.message ?? 'Failed to load caregiver'}
          retry={() => {
            refetch().catch((err: unknown) => {
              toast.error(err instanceof Error ? err.message : 'Failed to reload caregiver');
            });
          }}
        />
      </div>
    );
  }

  return (
    <EditCaregiverFormContainer
      key={`${caregiver.id}:${caregiver.version ?? 0}`}
      caregiver={caregiver}
    />
  );
};
