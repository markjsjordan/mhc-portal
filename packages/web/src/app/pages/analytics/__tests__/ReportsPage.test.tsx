import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReportsPage } from '../ReportsPage';

const mockRefetch = vi.fn();
const mockUseReports = vi.fn();
const mockUseGenerateReport = vi.fn();
const mockUseExportReport = vi.fn();

vi.mock('@/verticals/analytics-reporting/hooks/useAnalytics', () => ({
  useReports: () => mockUseReports(),
  useGenerateReport: () => mockUseGenerateReport(),
  useExportReport: () => mockUseExportReport(),
}));

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseGenerateReport.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mockUseExportReport.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  });

  it('renders reports list when query succeeds', () => {
    mockUseReports.mockReturnValue({
      data: [
        {
          id: 'rpt-1',
          title: 'Monthly EVV Compliance',
          description: 'EVV metrics summary',
          reportType: 'EVV_COMPLIANCE',
          period: {
            startDate: new Date('2026-01-01'),
            endDate: new Date('2026-01-31'),
          },
          generatedAt: new Date('2026-02-01'),
          exportFormats: ['PDF', 'CSV'],
        },
      ],
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: mockRefetch,
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText('Monthly EVV Compliance')).toBeInTheDocument();
    expect(screen.getByText('EVV metrics summary')).toBeInTheDocument();
  });

  it('renders empty state when no reports exist', () => {
    mockUseReports.mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: mockRefetch,
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText('No reports generated yet')).toBeInTheDocument();
  });

  it('preserves header and renders Retry button and Back link on error', () => {
    mockUseReports.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: new Error('Request failed with status 404'),
      refetch: mockRefetch,
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    );

    // Page header must be preserved
    expect(screen.getByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText('Generate and export analytics reports')).toBeInTheDocument();

    // Error message is displayed
    expect(
      screen.getByText('Failed to load reports. Please try again later.')
    ).toBeInTheDocument();

    // Retry button triggers refetch
    const retryButton = screen.getByRole('button', { name: /retry/i });
    expect(retryButton).toBeInTheDocument();
    fireEvent.click(retryButton);
    expect(mockRefetch).toHaveBeenCalledTimes(1);

    // Back navigation link is present
    const backLink = screen.getByRole('link', { name: /back to analytics/i });
    expect(backLink).toHaveAttribute('href', '/analytics/admin');
  });
});
