/**
 * AI-Powered Caregiver Suggestions Component
 *
 * Shows intelligent caregiver recommendations for a visit using the live
 * POST /api/visits/caregiver-matching endpoint with:
 * - Transparent match score and factor breakdown
 * - Availability status badge and remaining weekly hours
 * - Human-readable strengths and considerations
 * - One-click assignment
 */

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button.js';
import { useApiClient } from '@/core/hooks/index.js';

export interface MatchScoreFactor {
  factor: string;
  score: number;
  weight?: number;
  explanation?: string;
}

export interface CaregiverSuggestion {
  caregiverId: string;
  caregiverName: string;
  overallScore: number;
  confidence?: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';
  availabilityStatus: string;
  isAvailable: boolean;
  currentWeeklyHours?: number;
  maxWeeklyHours?: number;
  availableHoursThisWeek?: number;
  estimatedTravelMinutes?: number;
  matchScores: MatchScoreFactor[];
  strengths: string[];
  considerations: string[];
  conflicts: Array<{
    type: string;
    severity: 'BLOCKING' | 'WARNING';
    description: string;
  }>;
}

interface RawCaregiverMatch {
  caregiverId: string;
  caregiverName: string;
  overallScore?: number;
  score?: number;
  confidence?: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';
  availabilityStatus?: string;
  isAvailable?: boolean;
  currentWeeklyHours?: number;
  maxWeeklyHours?: number;
  availableHoursThisWeek?: number;
  remainingWeeklyHours?: number;
  estimatedTravelMinutes?: number;
  matchScores?: MatchScoreFactor[];
  strengths?: string[];
  reasoning?: string[];
  considerations?: string[];
  conflicts?: Array<{
    type: string;
    severity: 'BLOCKING' | 'WARNING';
    description: string;
  }>;
}

interface CaregiverMatchingApiResponse {
  success?: boolean;
  data?: {
    matchedCaregivers?: RawCaregiverMatch[];
    suggestions?: RawCaregiverMatch[];
  };
  matchedCaregivers?: RawCaregiverMatch[];
  suggestions?: RawCaregiverMatch[];
}

export interface AICaregiverSuggestionsProps {
  visitId: string;
  clientId?: string;
  clientName: string;
  visitDate: string;
  visitTime: string;
  serviceType?: string;
  requiredSkills?: string[];
  onAssign: (caregiverId: string) => void;
  onClose: () => void;
}

function deriveAvailabilityStatus(raw: RawCaregiverMatch): {
  label: string;
  isAvailable: boolean;
} {
  const conflicts = raw.conflicts ?? [];
  const hasBlockingConflict = conflicts.some((c) => c.severity === 'BLOCKING');

  if (raw.availabilityStatus) {
    const normalized = raw.availabilityStatus.trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (normalized === 'AVAILABLE') return { label: 'Available', isAvailable: true };
    if (normalized === 'ON_PTO' || normalized === 'PTO') return { label: 'On PTO', isAvailable: false };
    if (normalized === 'OUTSIDE_AVAILABILITY' || normalized === 'UNAVAILABLE') {
      return { label: 'Outside Availability', isAvailable: false };
    }
    if (normalized === 'OVERTIME_RISK' || normalized === 'OVERTIME') {
      return { label: 'Overtime Risk', isAvailable: true };
    }
    if (normalized === 'VISIT_CONFLICT' || normalized === 'CONFLICT') {
      return { label: 'Visit Conflict', isAvailable: false };
    }
    return { label: raw.availabilityStatus, isAvailable: raw.isAvailable ?? !hasBlockingConflict };
  }

  if (hasBlockingConflict || raw.isAvailable === false) {
    return { label: 'Visit Conflict', isAvailable: false };
  }

  const remaining = raw.availableHoursThisWeek ?? raw.remainingWeeklyHours;
  if (typeof remaining === 'number' && remaining <= 0) {
    return { label: 'Overtime Risk', isAvailable: true };
  }

  return { label: 'Available', isAvailable: true };
}

function normalizeMatch(raw: RawCaregiverMatch): CaregiverSuggestion {
  const { label, isAvailable } = deriveAvailabilityStatus(raw);
  const overallScore = Math.round(raw.overallScore ?? raw.score ?? 0);
  const availableHoursThisWeek = raw.availableHoursThisWeek ?? raw.remainingWeeklyHours;

  return {
    caregiverId: raw.caregiverId,
    caregiverName: raw.caregiverName,
    overallScore,
    confidence: raw.confidence,
    availabilityStatus: label,
    isAvailable,
    currentWeeklyHours: raw.currentWeeklyHours,
    maxWeeklyHours: raw.maxWeeklyHours,
    availableHoursThisWeek,
    estimatedTravelMinutes: raw.estimatedTravelMinutes,
    matchScores: Array.isArray(raw.matchScores) ? raw.matchScores : [],
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths
      : Array.isArray(raw.reasoning)
        ? raw.reasoning
        : [],
    considerations: Array.isArray(raw.considerations) ? raw.considerations : [],
    conflicts: Array.isArray(raw.conflicts) ? raw.conflicts : [],
  };
}

function parsePreferredSchedule(
  visitDate: string,
  visitTime: string
): Array<{ dayOfWeek: number; startTime: string; endTime: string }> | undefined {
  if (!visitDate || !visitTime) return undefined;
  const parsedDate = new Date(`${visitDate}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return undefined;
  const dayOfWeek = parsedDate.getDay();

  const rangeMatch = visitTime.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
  if (rangeMatch && rangeMatch[1] && rangeMatch[2]) {
    return [
      {
        dayOfWeek,
        startTime: rangeMatch[1].padStart(5, '0'),
        endTime: rangeMatch[2].padStart(5, '0'),
      },
    ];
  }

  const singleMatch = visitTime.match(/(\d{1,2}:\d{2})/);
  if (singleMatch && singleMatch[1]) {
    const start = singleMatch[1].padStart(5, '0');
    const [h, m] = start.split(':').map(Number);
    if (h !== undefined && m !== undefined) {
      const endH = (h + 1) % 24;
      const end = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return [{ dayOfWeek, startTime: start, endTime: end }];
    }
  }

  return undefined;
}

function formatFactorLabel(factor: string): string {
  return factor
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function AICaregiverSuggestions({
  visitId,
  clientId,
  clientName,
  visitDate,
  visitTime,
  serviceType,
  requiredSkills = [],
  onAssign,
  onClose,
}: Readonly<AICaregiverSuggestionsProps>) {
  const apiClient = useApiClient();
  const [suggestions, setSuggestions] = useState<CaregiverSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSuggestion, setSelectedSuggestion] = useState<CaregiverSuggestion | null>(null);

  const loadSuggestions = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const preferredSchedule = parsePreferredSchedule(visitDate, visitTime);
      const response = await apiClient.post<CaregiverMatchingApiResponse>(
        '/api/visits/caregiver-matching',
        {
          visitId,
          clientId: clientId || visitId,
          serviceType,
          requiredCertifications: requiredSkills,
          preferredSchedule,
        }
      );

      const rawList =
        response?.data?.matchedCaregivers ??
        response?.data?.suggestions ??
        response?.matchedCaregivers ??
        response?.suggestions ??
        [];

      setSuggestions(rawList.map(normalizeMatch));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load caregiver suggestions');
      setSuggestions([]);
    } finally {
      setLoading(false);
    }
  }, [apiClient, visitId, clientId, serviceType, requiredSkills, visitDate, visitTime]);

  useEffect(() => {
    void loadSuggestions();
  }, [loadSuggestions]);

  function getScoreColor(score: number): string {
    if (score >= 80) return 'text-green-700 bg-green-50 border-green-200';
    if (score >= 60) return 'text-yellow-700 bg-yellow-50 border-yellow-200';
    return 'text-orange-700 bg-orange-50 border-orange-200';
  }

  function getScoreLabel(score: number): string {
    if (score >= 80) return 'Excellent Match';
    if (score >= 60) return 'Good Match';
    return 'Fair Match';
  }

  function getAvailabilityBadgeClass(status: string): string {
    switch (status) {
      case 'Available':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Overtime Risk':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'On PTO':
      case 'Outside Availability':
      case 'Visit Conflict':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Caregiver Suggestions"
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">AI Caregiver Suggestions</h2>
              <p className="text-blue-100 text-sm mt-1">
                For {clientName} • {visitDate} at {visitTime}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="text-white hover:bg-white/20 hover:text-white"
              aria-label="Close"
            >
              ✕
            </Button>
          </div>
          {requiredSkills.length > 0 && (
            <div className="mt-3 flex gap-2 flex-wrap">
              <span className="text-blue-100 text-sm">Required:</span>
              {requiredSkills.map((skill) => (
                <span
                  key={skill}
                  className="bg-blue-500 text-white text-xs px-2 py-1 rounded"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading && (
            <div
              className="flex items-center justify-center py-12"
              data-testid="ai-suggestions-loading"
            >
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
              <span className="ml-4 text-gray-600">Analyzing caregivers...</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="ai-suggestions-error"
              className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-800 flex items-center justify-between gap-4"
            >
              <div>
                <strong>Error:</strong> {error}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void loadSuggestions();
                }}
              >
                Retry
              </Button>
            </div>
          )}

          {!loading && !error && suggestions.length === 0 && (
            <div
              className="text-center py-12 text-gray-500"
              data-testid="ai-suggestions-empty"
            >
              <p className="font-medium text-gray-700">No caregivers available for this time slot</p>
              <p className="text-sm text-gray-500 mt-1">
                Try adjusting the visit time or required certifications.
              </p>
            </div>
          )}

          {!loading && !error && suggestions.length > 0 && (
            <div className="space-y-4">
              {/* Explanation Banner */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <h3 className="font-semibold text-blue-900 mb-2">
                  How AI Suggestions Work
                </h3>
                <p className="text-sm text-blue-700">
                  We analyze continuity of care, geographic proximity, skill matching,
                  patient preferences, and availability to recommend the best caregiver.
                  <strong className="ml-1">You always have the final say!</strong>
                </p>
              </div>

              {/* Suggestions List */}
              {suggestions.map((suggestion, index) => (
                <div
                  key={suggestion.caregiverId}
                  data-testid={`suggestion-card-${suggestion.caregiverId}`}
                  className={`border rounded-lg p-4 transition-all ${
                    selectedSuggestion?.caregiverId === suggestion.caregiverId
                      ? 'ring-2 ring-blue-500 border-blue-500'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => setSelectedSuggestion(suggestion)}
                >
                  {/* Rank Badge */}
                  <div className="flex items-start gap-4">
                    <div className="flex-shrink-0">
                      <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold">
                        #{index + 1}
                      </div>
                    </div>

                    <div className="flex-1">
                      {/* Caregiver Name, Availability Badge, Remaining Hours & Score */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-gray-900">
                            {suggestion.caregiverName}
                          </h3>
                          <span
                            data-testid={`availability-badge-${suggestion.caregiverId}`}
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getAvailabilityBadgeClass(
                              suggestion.availabilityStatus
                            )}`}
                          >
                            {suggestion.availabilityStatus}
                          </span>
                          {typeof suggestion.availableHoursThisWeek === 'number' && (
                            <span
                              data-testid={`remaining-hours-${suggestion.caregiverId}`}
                              className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200"
                            >
                              {suggestion.availableHoursThisWeek}h remaining this week
                              {typeof suggestion.maxWeeklyHours === 'number'
                                ? ` / ${suggestion.maxWeeklyHours}h max`
                                : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            data-testid={`match-score-${suggestion.caregiverId}`}
                            className={`px-3 py-1 rounded-full text-sm font-semibold border ${getScoreColor(
                              suggestion.overallScore
                            )}`}
                          >
                            {getScoreLabel(suggestion.overallScore)} • {suggestion.overallScore}/100
                          </span>
                        </div>
                      </div>

                      {/* Conflicts */}
                      {suggestion.conflicts.length > 0 && (
                        <div className="bg-orange-50 border border-orange-200 rounded px-3 py-2 mb-3">
                          <span className="text-orange-700 font-semibold text-sm">
                            Scheduling conflicts detected
                          </span>
                          {suggestion.conflicts.map((conflict, idx) => (
                            <p key={idx} className="text-sm text-orange-600 mt-1">
                              • {conflict.description}
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Strengths / Reasoning */}
                      {suggestion.strengths.length > 0 && (
                        <div className="mb-3">
                          <h4 className="text-sm font-semibold text-gray-700 mb-1">
                            Why this suggestion:
                          </h4>
                          <ul className="space-y-1">
                            {suggestion.strengths.map((reason, idx) => (
                              <li key={idx} className="text-sm text-gray-600 flex items-start">
                                <span className="mr-2">•</span>
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Considerations */}
                      {suggestion.considerations.length > 0 && (
                        <div className="mb-3">
                          <h4 className="text-sm font-semibold text-amber-800 mb-1">
                            Considerations:
                          </h4>
                          <ul className="space-y-1">
                            {suggestion.considerations.map((note, idx) => (
                              <li key={idx} className="text-sm text-amber-700 flex items-start">
                                <span className="mr-2">•</span>
                                <span>{note}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Score Breakdown */}
                      {suggestion.matchScores.length > 0 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-sm text-blue-600 hover:text-blue-700 font-medium">
                            View Score Breakdown
                          </summary>
                          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 bg-gray-50 rounded p-3">
                            {suggestion.matchScores.map((ms) => (
                              <ScoreBar
                                key={ms.factor}
                                label={formatFactorLabel(ms.factor)}
                                score={Math.round(ms.score)}
                                max={100}
                              />
                            ))}
                          </div>
                        </details>
                      )}

                      {/* Assign Button */}
                      <Button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAssign(suggestion.caregiverId);
                        }}
                        disabled={!suggestion.isAvailable}
                        className="mt-3 w-full"
                      >
                        {suggestion.isAvailable
                          ? 'Assign to Visit'
                          : 'Resolve Conflicts First'}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-200 px-6 py-4 bg-gray-50">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              AI suggestions are recommendations only. You make the final decision.
            </p>
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ScoreBar({
  label,
  score,
  max,
  className = '',
}: Readonly<{
  label: string;
  score: number;
  max: number;
  className?: string;
}>) {
  const percentage = Math.min(100, Math.max(0, (score / max) * 100));
  return (
    <div className={className}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium text-gray-700">{label}</span>
        <span className="text-xs text-gray-500">
          {score}/{max}
        </span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2">
        <div
          className="bg-blue-600 h-2 rounded-full transition-all"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
