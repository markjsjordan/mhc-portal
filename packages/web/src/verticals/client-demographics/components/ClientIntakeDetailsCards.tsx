import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import type { Client } from '../types/client';

export interface ClientIntakeDetailsCardsProps {
  client: Client;
}

const MOBILITY_LABELS: Record<string, string> = {
  ambulatory: 'Ambulatory',
  walker: 'Uses Walker',
  wheelchair: 'Wheelchair',
  bedbound: 'Bedbound',
};

const COGNITIVE_LABELS: Record<string, string> = {
  normal: 'Normal',
  mild: 'Mild Impairment',
  moderate: 'Moderate Impairment',
  severe: 'Severe Impairment',
};

export const ClientIntakeDetailsCards: React.FC<ClientIntakeDetailsCardsProps> = ({ client }) => {
  const assessment = client.assessmentData;
  if (!assessment) {
    return null;
  }

  const medicalDiagnoses = assessment.medicalDiagnoses ?? [];
  const conditions = assessment.conditions ?? [];
  const medications = assessment.medications ?? [];
  const hasAnyAssessmentData =
    medicalDiagnoses.length > 0 ||
    conditions.length > 0 ||
    medications.length > 0 ||
    Boolean(assessment.mobility) ||
    Boolean(assessment.cognitive) ||
    Boolean(assessment.dietaryNeeds);

  if (!hasAnyAssessmentData) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-medium">Care Assessment</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {medicalDiagnoses.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-gray-500 mb-2">Medical Diagnoses</h4>
            <ul className="space-y-2">
              {medicalDiagnoses.map((diagnosis, index) => (
                <li
                  key={`${diagnosis.code ?? 'diag'}-${diagnosis.description}-${index}`}
                  className="rounded-md border border-gray-200 bg-gray-50 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {diagnosis.code && (
                      <Badge variant="outline" className="font-mono text-xs">
                        {diagnosis.code}
                      </Badge>
                    )}
                    <span className="text-sm font-medium text-gray-900">
                      {diagnosis.description}
                    </span>
                    {diagnosis.isPrimary && (
                      <Badge variant="secondary">Primary</Badge>
                    )}
                  </div>
                  {diagnosis.notes && (
                    <p className="mt-1 text-xs text-gray-600">{diagnosis.notes}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {conditions.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-gray-500 mb-2">Conditions</h4>
            <div className="flex flex-wrap gap-2">
              {conditions.map((condition) => (
                <Badge key={condition} variant="outline">
                  {condition}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {(assessment.mobility ?? assessment.cognitive) && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {assessment.mobility && (
              <div>
                <dt className="text-sm font-medium text-gray-500">Mobility</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {MOBILITY_LABELS[assessment.mobility] ?? assessment.mobility}
                </dd>
              </div>
            )}
            {assessment.cognitive && (
              <div>
                <dt className="text-sm font-medium text-gray-500">Cognitive Status</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {COGNITIVE_LABELS[assessment.cognitive] ?? assessment.cognitive}
                </dd>
              </div>
            )}
          </dl>
        )}

        {medications.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-gray-500 mb-2">Medications</h4>
            <ul className="space-y-1 text-sm text-gray-900">
              {medications.map((med, index) => (
                <li key={`${med.name}-${index}`}>
                  <span className="font-medium">{med.name}</span>
                  {med.dosage ? ` — ${med.dosage}` : ''}
                  {med.frequency ? ` (${med.frequency})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        {assessment.dietaryNeeds && (
          <div>
            <h4 className="text-sm font-medium text-gray-500 mb-1">Dietary Needs</h4>
            <p className="text-sm text-gray-900">{assessment.dietaryNeeds}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
