import React from 'react';
import { ShieldAlert, HeartPulse } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import type { Client, CodeStatus } from '../types/client';

export const CODE_STATUS_LABELS: Record<CodeStatus, string> = {
  full_code: 'Full Code',
  dnr: 'DNR (Do Not Resuscitate)',
  dni: 'DNI (Do Not Intubate)',
  dnr_dni: 'DNR/DNI',
  comfort_care: 'Comfort Care',
  unknown: 'Unknown',
};

const CRITICAL_CODE_STATUSES = new Set<CodeStatus>(['dnr', 'dni', 'dnr_dni', 'comfort_care']);

export function isCriticalCodeStatus(status?: CodeStatus): boolean {
  return status !== undefined && CRITICAL_CODE_STATUSES.has(status);
}

interface ClientIntakeDetailsCardsProps {
  client: Client;
}

export const ClientIntakeDetailsCards: React.FC<ClientIntakeDetailsCardsProps> = ({ client }) => {
  const assessment = client.assessmentData;
  const codeStatus = assessment?.codeStatus;
  const codeStatusNotes = assessment?.codeStatusNotes?.trim();

  if (!codeStatus && !codeStatusNotes) {
    return null;
  }

  const isCritical = isCriticalCodeStatus(codeStatus);

  const badgeClassName = isCritical
    ? 'bg-red-100 text-red-900 border-red-300 font-semibold'
    : codeStatus === 'full_code'
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300 font-semibold'
      : 'bg-gray-100 text-gray-800 border-gray-300 font-medium';

  return (
    <Card data-testid="care-assessment-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-medium flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-gray-500" aria-hidden="true" />
          Care Assessment
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={
            isCritical
              ? 'rounded-lg border border-red-200 bg-red-50 p-3.5'
              : 'rounded-lg border border-gray-200 bg-gray-50 p-3.5'
          }
          data-testid="code-status-banner"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isCritical && (
                <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
              )}
              <span className="text-sm font-medium text-gray-700">Code Status</span>
            </div>
            {codeStatus && (
              <Badge
                variant="outline"
                className={badgeClassName}
                data-testid="code-status-badge"
              >
                {CODE_STATUS_LABELS[codeStatus]}
              </Badge>
            )}
          </div>
          {codeStatusNotes && (
            <p className="mt-2 text-sm text-gray-700 whitespace-pre-wrap" data-testid="code-status-notes">
              {codeStatusNotes}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
