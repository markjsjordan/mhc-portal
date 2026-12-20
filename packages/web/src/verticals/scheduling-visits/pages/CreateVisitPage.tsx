import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.js';
import { VisitForm } from '@/core/components/forms/VisitForm.js';
import { useApiClient } from '@/core/hooks/index.js';
import {
  createVisitApiService,
  isCreatePatternPayload,
  type CreatePatternPayload,
  type CreateVisitPayload,
} from '@/verticals/scheduling-visits/services/visit-api.js';
import type { VisitType } from '@/verticals/scheduling-visits/types/index.js';
import { ClientPreferredScheduleCard } from '@/verticals/client-demographics/components/ClientPreferredScheduleCard.js';

function getSafeReturnTo(raw: string | null, fallback: string): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return fallback;
}

export const CreateVisitPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const apiClient = useApiClient();
  const visitApi = createVisitApiService(apiClient);

  const clientId = searchParams.get('clientId') ?? undefined;
  const caregiverId = searchParams.get('caregiverId') ?? undefined;
  const date = searchParams.get('date') ?? undefined;
  const startTime = searchParams.get('startTime') ?? undefined;
  const endTime = searchParams.get('endTime') ?? undefined;
  const visitType = (searchParams.get('visitType') as VisitType | null) ?? undefined;
  const returnTo = getSafeReturnTo(searchParams.get('returnTo'), '/visits');

  const createVisitMutation = useMutation({
    mutationFn: (data: CreateVisitPayload) => visitApi.createVisit(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['visits'] });
      toast.success('Visit scheduled successfully');
      Promise.resolve(navigate(returnTo)).catch(() => {});
    },
    onError: (error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Failed to create visit';
      toast.error(message);
    },
  });

  const createPatternMutation = useMutation({
    mutationFn: (data: CreatePatternPayload) =>
      visitApi.createPattern({ ...data, horizonDays: 90 }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['patterns'] });
      void queryClient.invalidateQueries({ queryKey: ['visits'] });
      toast.success(
        `Recurring schedule created (${result.generatedVisitsCount} visits generated)`
      );
      if ((result.skippedVisitsCount ?? 0) > 0) {
        toast.warning(
          `${result.skippedVisitsCount} visit(s) skipped due to holidays or conflicts`
        );
      }
      Promise.resolve(navigate(returnTo)).catch(() => {});
    },
    onError: (error: unknown) => {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to create recurring schedule';
      toast.error(message);
    },
  });

  const handleSubmit = async (data: CreateVisitPayload | CreatePatternPayload) => {
    if (isCreatePatternPayload(data)) {
      await createPatternMutation.mutateAsync(data);
    } else {
      await createVisitMutation.mutateAsync(data);
    }
  };

  const isSubmitting = createVisitMutation.isPending || createPatternMutation.isPending;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => { Promise.resolve(navigate(returnTo)).catch(() => {}); }}
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Schedule New Visit</h1>
          <p className="text-sm text-muted-foreground">
            Schedule a single or recurring visit and optionally assign a caregiver and tasks.
          </p>
        </div>
      </div>

      {clientId && (
        <ClientPreferredScheduleCard clientId={clientId} readOnly compact />
      )}

      <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
        <VisitForm
          mode="standard"
          initialClientId={clientId}
          initialCaregiverId={caregiverId}
          initialDate={date}
          initialStartTime={startTime}
          initialEndTime={endTime}
          initialVisitType={visitType}
          onSubmit={handleSubmit}
          onCancel={() => { Promise.resolve(navigate(returnTo)).catch(() => {}); }}
          isSubmitting={isSubmitting}
        />
      </div>
    </div>
  );
};

export default CreateVisitPage;
