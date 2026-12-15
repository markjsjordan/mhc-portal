/**
 * Duplicate Caregiver Page
 *
 * Dedicated page for cloning a caregiver record with selective field copying.
 * Creates a new caregiver with PENDING_ONBOARDING status by default.
 */
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.js';
import { Card, CardContent } from '@/components/ui/card.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';
import { ErrorMessage, LoadingSpinner } from '@/core/components/index.js';
import { SHOW_CAREGIVER_CREDENTIALS } from '@/core/constants/feature-flags.js';
import { getApiErrorMessage } from '../../../lib/api-error.js';
import { useCaregiver, useCaregiverApi } from '../hooks/index.js';
import type { Caregiver, CaregiverStatus } from '../types/index.js';

interface CopyFieldsOptions {
  skills: boolean;
  certifications: boolean;
  workPreferences: boolean;
  availabilityPattern: boolean;
  employmentHistory: boolean;
  performanceReviews: boolean;
  backgroundCheckResults: boolean;
}

interface StatusOption {
  value: CaregiverStatus;
  label: string;
}

const statusOptions: StatusOption[] = [
  { value: 'PENDING_ONBOARDING', label: 'Pending Onboarding' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'ON_LEAVE', label: 'On Leave' },
];

interface DuplicateCaregiverFormContainerProps {
  caregiver: Caregiver;
}

const DuplicateCaregiverFormContainer: React.FC<DuplicateCaregiverFormContainerProps> = ({
  caregiver,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const caregiverApi = useCaregiverApi();

  const [newEmployeeNumber, setNewEmployeeNumber] = useState('');
  const [newFirstName, setNewFirstName] = useState(caregiver.firstName || '');
  const [newLastName, setNewLastName] = useState(`${caregiver.lastName || ''}-Copy`);
  const [newEmail, setNewEmail] = useState('');
  const [newStatus, setNewStatus] = useState<CaregiverStatus>('PENDING_ONBOARDING');

  const [copyFields, setCopyFields] = useState<CopyFieldsOptions>({
    skills: true,
    certifications: true,
    workPreferences: true,
    availabilityPattern: false,
    employmentHistory: false,
    performanceReviews: false,
    backgroundCheckResults: false,
  });

  const navigateToDetail = (targetId: string) => {
    Promise.resolve(navigate(`/caregivers/${targetId}`)).catch((err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Navigation failed');
    });
  };

  const duplicateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      caregiverApi.duplicateCaregiver(caregiver.id, payload),
    onSuccess: (newCaregiver) => {
      toast.success(
        <div>
          <p>Caregiver duplicated successfully</p>
          <p className="text-xs opacity-75">{newCaregiver.employeeNumber}</p>
        </div>
      );
      void queryClient.invalidateQueries({ queryKey: ['caregivers'] });
      navigateToDetail(newCaregiver.id);
    },
    onError: (error: { response?: { data?: { error?: string; message?: string } } }) => {
      console.error('Failed to duplicate caregiver:', error);
      if (error.response?.data?.error === 'DUPLICATE_EMAIL') {
        toast.error('Email already in use');
      } else {
        toast.error(getApiErrorMessage(error, 'Failed to duplicate caregiver'));
      }
    },
  });

  const handleDuplicate = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!newEmployeeNumber.trim()) {
      toast.error('Employee number is required');
      return;
    }
    if (!newEmail.trim()) {
      toast.error('Email is required');
      return;
    }

    const payload = {
      newEmployeeNumber: newEmployeeNumber.trim(),
      newFirstName: newFirstName.trim(),
      newLastName: newLastName.trim(),
      newEmail: newEmail.trim(),
      newStatus,
      copyFields,
    };

    duplicateMutation.mutate(payload);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="w-full flex items-center">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-[44px] px-3"
          onClick={() => navigateToDetail(caregiver.id)}
          aria-label="Back to caregiver"
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back
        </Button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">Duplicate Caregiver</h1>
        <p className="text-gray-600 mt-1">Create a copy of an existing caregiver record</p>
      </div>

      <Card>
        <CardContent className="p-6">
          <form onSubmit={handleDuplicate} noValidate className="space-y-6">
            {/* Source info */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-sm text-blue-900">
                Creating a copy of:{' '}
                <strong>
                  {caregiver.firstName || ''} {caregiver.lastName || ''}
                </strong>
              </p>
              <p className="text-xs text-blue-700">Original: {caregiver.employeeNumber}</p>
            </div>

            {/* New caregiver fields */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="dup-employee-number">
                  New Employee # <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="dup-employee-number"
                  value={newEmployeeNumber}
                  onChange={(e) => setNewEmployeeNumber(e.target.value)}
                  placeholder="e.g., EMP-2024-999"
                  required
                  disabled={duplicateMutation.isPending}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="dup-first-name">
                    New First Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="dup-first-name"
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    required
                    disabled={duplicateMutation.isPending}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dup-last-name">
                    New Last Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="dup-last-name"
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    required
                    disabled={duplicateMutation.isPending}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dup-email">
                  New Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="dup-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  disabled={duplicateMutation.isPending}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dup-status">New Status</Label>
                <Select
                  value={newStatus}
                  onValueChange={(val) => setNewStatus(val as CaregiverStatus)}
                  disabled={duplicateMutation.isPending}
                >
                  <SelectTrigger id="dup-status">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Field selection */}
            <div className="bg-gray-50 rounded-lg p-4">
              <p className="text-sm font-medium text-gray-900 mb-3">Fields to copy:</p>
              <div className="space-y-2">
                {[
                  { id: 'skills', label: 'Skills & Competencies' },
                  ...(SHOW_CAREGIVER_CREDENTIALS
                    ? [{ id: 'certifications', label: 'Certifications & Credentials' }]
                    : []),
                  { id: 'workPreferences', label: 'Work Preferences' },
                  { id: 'availabilityPattern', label: 'Availability Pattern' },
                  { id: 'employmentHistory', label: 'Employment History' },
                  { id: 'performanceReviews', label: 'Performance Reviews' },
                  { id: 'backgroundCheckResults', label: 'Background Check Results' },
                ].map(({ id, label }) => (
                  <div key={id} className="flex items-center gap-2">
                    <Checkbox
                      id={`copy-field-${id}`}
                      checked={copyFields[id as keyof CopyFieldsOptions]}
                      onCheckedChange={(checked) =>
                        setCopyFields((prev) => ({
                          ...prev,
                          [id]: checked === true,
                        }))
                      }
                      disabled={duplicateMutation.isPending}
                    />
                    <Label
                      htmlFor={`copy-field-${id}`}
                      className="text-sm font-normal text-gray-900 cursor-pointer"
                    >
                      {label}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex justify-end gap-3 pt-4 border-t border-border">
              <Button
                type="button"
                onClick={() => navigateToDetail(caregiver.id)}
                variant="outline"
                disabled={duplicateMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="default" disabled={duplicateMutation.isPending}>
                {duplicateMutation.isPending ? 'Creating...' : 'Create Duplicate'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export const DuplicateCaregiverPage: React.FC = () => {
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

  return <DuplicateCaregiverFormContainer key={caregiver.id} caregiver={caregiver} />;
};
