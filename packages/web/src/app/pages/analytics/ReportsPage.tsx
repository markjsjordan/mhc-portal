/**
 * Reports Page
 * Generate and export various analytics reports
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Download,
  Calendar,
  Filter,
  PlusCircle,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import { LoadingSpinner, ErrorMessage } from '@/core/components';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card.js';
import { Button, buttonVariants } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { Label } from '@/components/ui/label.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select.js';
import { AnalyticsFilters, type FilterValues } from './components/AnalyticsFilters.js';
import {
  useReports,
  useGenerateReport,
  useExportReport,
} from '@/verticals/analytics-reporting/hooks/useAnalytics';
import type { ReportType, ExportFormat } from '@/types/analytics-types';

const REPORT_TYPES: { value: ReportType; label: string; description: string }[] = [
  {
    value: 'EVV_COMPLIANCE',
    label: 'EVV Compliance Report',
    description: 'Electronic Visit Verification compliance metrics',
  },
  {
    value: 'PRODUCTIVITY',
    label: 'Productivity Report',
    description: 'Caregiver performance and productivity analysis',
  },
  {
    value: 'REVENUE_CYCLE',
    label: 'Revenue Cycle Report',
    description: 'Financial metrics, billing, and collections',
  },
  {
    value: 'CAREGIVER_PERFORMANCE',
    label: 'Caregiver Performance Report',
    description: 'Individual caregiver metrics and KPIs',
  },
  {
    value: 'CLIENT_SUMMARY',
    label: 'Client Summary Report',
    description: 'Client demographics and service utilization',
  },
  {
    value: 'AUTHORIZATION_STATUS',
    label: 'Authorization Status Report',
    description: 'Authorization expiration and compliance',
  },
  {
    value: 'CREDENTIAL_COMPLIANCE',
    label: 'Credential Compliance Report',
    description: 'Caregiver credentials and certifications',
  },
];

const getDefaultFilters = (): FilterValues => ({
  dateRange: {
    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    endDate: new Date(),
  },
});

export function ReportsPage() {
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [selectedReportType, setSelectedReportType] = useState<ReportType>('EVV_COMPLIANCE');
  const [filters, setFilters] = useState<FilterValues>(getDefaultFilters);

  const { data: reports, isLoading, isFetching, error, refetch } = useReports();
  const generateReport = useGenerateReport();
  const exportReport = useExportReport();

  const handleGenerateReport = async () => {
    try {
      await generateReport.mutateAsync({
        reportType: selectedReportType,
        filters,
      });
      setShowGenerateModal(false);
    } catch (error) {
      console.error('Failed to generate report:', error);
    }
  };

  const handleExportReport = async (reportId: string, format: ExportFormat) => {
    try {
      await exportReport.mutateAsync({ reportId, format });
    } catch (error) {
      console.error('Failed to export report:', error);
    }
  };

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
            <p className="mt-1 text-sm text-gray-600">
              Generate and export analytics reports
            </p>
          </div>
          <Button
            onClick={() => setShowGenerateModal(true)}
          >
            <PlusCircle className="h-5 w-5 mr-2" />
            Generate Report
          </Button>
        </div>
      </div>

      {/* Generate Report Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <Card className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
              <div>
                <CardTitle>Generate Report</CardTitle>
                <CardDescription>Select report type and configure parameters</CardDescription>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowGenerateModal(false)}
                className="text-muted-foreground text-2xl"
              >
                ×
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Report Type Selection */}
                <div>
                  <Label htmlFor="report-type" className="block text-sm font-medium mb-2">
                    Report Type
                  </Label>
                  <Select
                    value={selectedReportType}
                    onValueChange={(val) => setSelectedReportType(val as ReportType)}
                  >
                    <SelectTrigger id="report-type" className="w-full">
                      <SelectValue placeholder="Select report type" />
                    </SelectTrigger>
                    <SelectContent>
                      {REPORT_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {REPORT_TYPES.find((t) => t.value === selectedReportType)?.description}
                  </p>
                </div>

                {/* Filters */}
                <div>
                  <Label className="block text-sm font-medium mb-2">
                    <Filter className="inline h-4 w-4 mr-1" />
                    Filters
                  </Label>
                  <AnalyticsFilters
                    onFiltersChange={setFilters}
                    showClientFilter
                    showCaregiverFilter
                    showServiceTypeFilter
                    showBranchFilter
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex justify-end gap-3 pt-4">
              <Button
                variant="secondary"
                onClick={() => setShowGenerateModal(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={() => { void handleGenerateReport(); }}
                disabled={generateReport.isPending}
              >
                {generateReport.isPending ? 'Generating...' : 'Generate Report'}
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}

      {/* Reports List */}
      {(() => {
        if (isLoading) {
          return (
            <div className="flex items-center justify-center h-64">
              <LoadingSpinner size="lg" />
            </div>
          );
        }
        if (error) {
          return (
        <Card>
          <CardContent className="p-6">
            <ErrorMessage message="Failed to load reports. Please try again later." />
            <div className="mt-4 flex items-center gap-3">
              <Button
                variant="default"
                onClick={() => { void refetch(); }}
                disabled={isFetching}
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
                {isFetching ? 'Retrying...' : 'Retry'}
              </Button>
              <Link
                to="/analytics/admin"
                className={buttonVariants({ variant: 'outline' })}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Analytics
              </Link>
            </div>
          </CardContent>
        </Card>
          );
        }
        return (
        <div className="space-y-4">
          {reports && reports.length > 0 ? (
            reports.map((report) => (
              <Card key={report.id}>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-4 flex-1">
                      <FileText className="h-6 w-6 text-primary mt-1" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="text-lg font-semibold text-foreground">
                            {report.title}
                          </h3>
                          <Badge variant="default">
                            {REPORT_TYPES.find((t) => t.value === report.reportType)?.label}
                          </Badge>
                        </div>
                        {report.description && (
                          <p className="text-sm text-muted-foreground mb-2">
                            {report.description}
                          </p>
                        )}
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            {formatDate(report.period.startDate)} -{' '}
                            {formatDate(report.period.endDate)}
                          </span>
                          <span>
                            Generated: {formatDate(report.generatedAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 ml-4">
                      {report.exportFormats.includes('PDF') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => { void handleExportReport(report.id, 'PDF'); }}
                          disabled={exportReport.isPending}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          PDF
                        </Button>
                      )}
                      {report.exportFormats.includes('EXCEL') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => { void handleExportReport(report.id, 'EXCEL'); }}
                          disabled={exportReport.isPending}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Excel
                        </Button>
                      )}
                      {report.exportFormats.includes('CSV') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => { void handleExportReport(report.id, 'CSV'); }}
                          disabled={exportReport.isPending}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          CSV
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <Card>
              <CardContent className="p-6">
                <div className="text-center py-12">
                  <FileText className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium text-foreground mb-2">
                    No reports generated yet
                  </h3>
                  <p className="text-muted-foreground mb-4">
                    Click "Generate Report" to create your first report
                  </p>
                  <Button
                    onClick={() => setShowGenerateModal(true)}
                  >
                    <PlusCircle className="h-5 w-5 mr-2" />
                    Generate Report
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
        );
      })()}
    </div>
  );
}
