import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AICaregiverSuggestions } from '../AICaregiverSuggestions';

const mockPost = vi.fn();
const mockApiClient = {
  post: mockPost,
};

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: () => mockApiClient,
}));

describe('AICaregiverSuggestions', () => {
  const defaultProps = {
    visitId: 'visit-101',
    clientId: 'client-202',
    clientName: 'Margaret Thompson',
    visitDate: '2026-10-25',
    visitTime: '09:00 - 11:00',
    serviceType: 'PERSONAL_CARE',
    requiredSkills: ['CPR', 'CNA'],
    onAssign: vi.fn(),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls POST /api/visits/caregiver-matching and displays availability badge, remaining weekly hours, and match score', async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        matchedCaregivers: [
          {
            caregiverId: 'cg-1',
            caregiverName: 'Elena Vance',
            overallScore: 91,
            confidence: 'EXCELLENT',
            availabilityStatus: 'AVAILABLE',
            currentWeeklyHours: 24,
            maxWeeklyHours: 40,
            availableHoursThisWeek: 16,
            matchScores: [
              { factor: 'SKILLS_MATCH', score: 95, weight: 0.3, explanation: 'All certifications active' },
              { factor: 'SCHEDULE_COMPATIBILITY', score: 90, weight: 0.25, explanation: 'Open morning slot' },
            ],
            strengths: ['Active CNA & CPR certifications', '12 prior visits with this client'],
            considerations: [],
          },
          {
            caregiverId: 'cg-2',
            caregiverName: 'Marcus Bell',
            overallScore: 74,
            confidence: 'GOOD',
            currentWeeklyHours: 40,
            maxWeeklyHours: 40,
            availableHoursThisWeek: 0,
            matchScores: [],
            strengths: ['Lives 4 miles from client'],
            considerations: ['At 40h weekly cap'],
          },
        ],
      },
    });

    render(<AICaregiverSuggestions {...defaultProps} />);

    // Loading state initially
    expect(screen.getByTestId('ai-suggestions-loading')).toBeInTheDocument();

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/api/visits/caregiver-matching',
        expect.objectContaining({
          visitId: 'visit-101',
          clientId: 'client-202',
          serviceType: 'PERSONAL_CARE',
          requiredCertifications: ['CPR', 'CNA'],
        })
      );
    });

    // First caregiver: Available, 16h remaining, 91/100
    expect(await screen.findByText('Elena Vance')).toBeInTheDocument();
    expect(screen.getByTestId('availability-badge-cg-1')).toHaveTextContent('Available');
    expect(screen.getByTestId('remaining-hours-cg-1')).toHaveTextContent('16h remaining this week / 40h max');
    expect(screen.getByTestId('match-score-cg-1')).toHaveTextContent('Excellent Match • 91/100');

    // Second caregiver: Overtime Risk (0h remaining), 74/100
    expect(screen.getByText('Marcus Bell')).toBeInTheDocument();
    expect(screen.getByTestId('availability-badge-cg-2')).toHaveTextContent('Overtime Risk');
    expect(screen.getByTestId('remaining-hours-cg-2')).toHaveTextContent('0h remaining this week / 40h max');
    expect(screen.getByTestId('match-score-cg-2')).toHaveTextContent('Good Match • 74/100');

    // Assign button invokes onAssign
    const assignButtons = screen.getAllByRole('button', { name: /Assign to Visit/i });
    fireEvent.click(assignButtons[0]!);
    expect(defaultProps.onAssign).toHaveBeenCalledWith('cg-1');
  });

  it('renders clean empty state when API returns no matched caregivers', async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        matchedCaregivers: [],
      },
    });

    render(<AICaregiverSuggestions {...defaultProps} />);

    expect(await screen.findByTestId('ai-suggestions-empty')).toBeInTheDocument();
    expect(screen.getByText(/No caregivers available for this time slot/i)).toBeInTheDocument();
  });

  it('renders error state with Retry button when API call fails', async () => {
    mockPost.mockRejectedValueOnce(new Error('Matching service timed out'));

    render(<AICaregiverSuggestions {...defaultProps} />);

    expect(await screen.findByTestId('ai-suggestions-error')).toBeInTheDocument();
    expect(screen.getByText(/Matching service timed out/i)).toBeInTheDocument();

    // Retry succeeds
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        matchedCaregivers: [
          {
            caregiverId: 'cg-3',
            caregiverName: 'Priya Patel',
            overallScore: 88,
            availableHoursThisWeek: 20,
            maxWeeklyHours: 40,
            strengths: ['Strong continuity'],
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByText('Priya Patel')).toBeInTheDocument();
  });
});
