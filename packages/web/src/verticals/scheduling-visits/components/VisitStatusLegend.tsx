import React from 'react';
import { Info } from 'lucide-react';
import {
  CALENDAR_STATUS_ORDER,
  CALENDAR_STATUS_STYLES,
} from './calendar/filter-constants.js';

export interface VisitStatusLegendProps {
  compact?: boolean;
  showTitle?: boolean;
}

export const VisitStatusLegend: React.FC<VisitStatusLegendProps> = ({
  compact = false,
  showTitle = true,
}) => {
  const legendItems = CALENDAR_STATUS_ORDER.map((statusId) => {
    const style = CALENDAR_STATUS_STYLES[statusId];
    return {
      color: style.dotColor,
      border: style.legendBorder,
      label: style.label,
      description: style.description,
      opacity: style.legendOpacity,
    };
  });

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-4">
        {legendItems.map((item) => (
          <div key={item.label} className="flex items-center gap-2">
            <div className={`w-4 h-4 rounded ${item.color} ${item.border} ${item.opacity ?? ''}`}></div>
            <span className="text-xs text-gray-600">{item.label}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="bg-white border rounded-lg p-4 shadow-sm">
      {showTitle && (
        <div className="flex items-center gap-2 mb-3">
          <Info className="h-4 w-4 text-gray-500" />
          <h3 className="text-sm font-semibold text-gray-900">Visit Status Legend</h3>
        </div>
      )}
      <div className="space-y-2">
        {legendItems.map((item) => (
          <div key={item.label} className="flex items-start gap-3">
            <div className={`w-5 h-5 rounded mt-0.5 flex-shrink-0 ${item.color} ${item.border} ${item.opacity ?? ''}`}></div>
            <div className="flex-1">
              <div className="text-sm font-medium text-gray-900">{item.label}</div>
              <div className="text-xs text-gray-500">{item.description}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 pt-3 border-t border-gray-200">
        <p className="text-xs text-gray-500">
          Each assigned caregiver is shown in a different color to help distinguish their schedule.
        </p>
      </div>
    </div>
  );
};
