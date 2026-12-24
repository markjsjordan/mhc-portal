import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NurseDashboard, type NurseDashboardProps } from '../NurseDashboard.js';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: {
      id: 'nurse-1',
      name: 'Taylor RN',
      role: 'nurse',
      organizationId: 'org-1',
    },
  }),
}));

function renderNurseDashboard(props: NurseDashboardProps = {}) {
  return render(
    <MemoryRouter>
      <NurseDashboard {...props} />
    </MemoryRouter>,
  );
}

describe('NurseDashboard [RNDASH-00]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders header, clinical subtitle, and New Assessment primary CTA [RNDASH-06]', () => {
    renderNurseDashboard();

    expect(screen.getByRole('heading', { name: /Nurse Dashboard/i })).toBeInTheDocument();
    expect(screen.getByText(/Clinical priorities, alerts & sign-offs/i)).toBeInTheDocument();

    const cta = screen.getByRole('button', { name: /New Assessment/i });
    expect(cta).toBeInTheDocument();
    fireEvent.click(cta);
    expect(mockNavigate).toHaveBeenCalledWith('/care-plans/new');
  });

  it('renders the 5-card Clinical Priorities triage row [RNDASH-02]', () => {
    renderNurseDashboard();

    const triageSection = screen.getByRole('region', { name: /Clinical Priorities/i });
    expect(triageSection).toBeInTheDocument();
    expect(screen.getByText('Overdue Supervisions')).toBeInTheDocument();
    expect(screen.getByText('Care Plans Due')).toBeInTheDocument();
    expect(screen.getByText('Med Approvals')).toBeInTheDocument();
    expect(screen.getByText('Pending Sign-Offs')).toBeInTheDocument();
    expect(screen.getByText('Visits Today')).toBeInTheDocument();
  });

  it('renders prioritized Clinical Alerts and Sign-Offs feed with severity pills and filtering [RNDASH-03]', () => {
    renderNurseDashboard();

    expect(screen.getByText('Clinical Alerts and Sign-Offs')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getAllByText('Warning').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Sign-off')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Critical \(1\)/i }));
    expect(screen.getByText(/60-day supervision visit overdue/i)).toBeInTheDocument();
    expect(screen.queryByText(/Medication change awaiting RN sign-off/i)).not.toBeInTheDocument();
  });

  it('renders calm empty state when there are no clinical alerts [RNDASH-03]', () => {
    renderNurseDashboard({ alerts: [] });

    expect(screen.getByText('All caught up')).toBeInTheDocument();
    expect(
      screen.getByText(/no open clinical alerts or pending sign-offs/i),
    ).toBeInTheDocument();
  });

  it("renders Today's RN Schedule panel with visits and safe empty state [RNDASH-04]", () => {
    const { unmount } = renderNurseDashboard();

    expect(screen.getByText("Today's RN Schedule")).toBeInTheDocument();
    expect(screen.getByText('60-day RN Supervision Visit')).toBeInTheDocument();
    expect(screen.getByText('Medication Reconciliation')).toBeInTheDocument();
    expect(screen.getByText('Initial Nursing Assessment')).toBeInTheDocument();

    unmount();

    renderNurseDashboard({ todayVisits: [] });
    expect(screen.getByText('No RN visits scheduled today')).toBeInTheDocument();
  });

  it('renders 2x2 Clinical Quick Actions grid and navigates on click [RNDASH-06]', () => {
    renderNurseDashboard();

    expect(screen.getByText('Clinical Quick Actions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Schedule Supervision Visit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Care Plan/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clinical Assessments/i })).toBeInTheDocument();

    const reportsButton = screen.getByRole('button', { name: /Clinical Reports/i });
    fireEvent.click(reportsButton);
    expect(mockNavigate).toHaveBeenCalledWith('/analytics/reports');
  });

  it('renders a teal Nurse role badge in the header [RNDASH-01]', () => {
    renderNurseDashboard();

    const badge = screen.getByTestId('nurse-role-badge');
    expect(badge).toHaveTextContent('Nurse');
    expect(badge.className).toContain('bg-teal-100');
    expect(badge.className).toContain('text-teal-700');
  });

  it('renders Safety and Medication Watchlist card with risk/med badges and calm empty state [RNDASH-05]', () => {
    const { unmount } = renderNurseDashboard();

    expect(screen.getByText('Safety and Medication Watchlist')).toBeInTheDocument();
    expect(screen.getByText('Fall Risk')).toBeInTheDocument();
    expect(screen.getByText('High-Alert Med')).toBeInTheDocument();
    expect(screen.getByText('Allergy Flag')).toBeInTheDocument();

    unmount();

    renderNurseDashboard({ watchlist: [] });
    expect(screen.getByText('No active safety or medication flags')).toBeInTheDocument();
  });
});
