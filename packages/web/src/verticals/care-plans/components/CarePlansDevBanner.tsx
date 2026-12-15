import React from 'react';
import { Construction } from 'lucide-react';

export const CarePlansDevBanner: React.FC = () => (
  <div
    role="status"
    className="mb-4 flex items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
  >
    <Construction className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
    <span>
      <strong className="font-semibold">In Development — Not Live:</strong> Care Plans is still
      being worked on and is only visible to Super Admin.
    </span>
  </div>
);
