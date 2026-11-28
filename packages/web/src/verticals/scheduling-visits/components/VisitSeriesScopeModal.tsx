/**
 * VisitSeriesScopeModal
 *
 * Intercepts Cancel/Delete actions on recurring visits and asks the user
 * whether to act on "Just this visit" or "All future visits in this series".
 *
 * This component is intentionally decoupled from the confirmation dialogs
 * implemented by sibling tickets:
 *   - wdvf3adqmf: Cancel Visit confirmation dialog + useCancelVisit
 *   - wdvf3adqmg: Delete Visit confirmation dialog
 *
 * When those tickets merge, they will consume `onConfirm(updateMode)` to
 * open their own confirmation dialogs (see VisitDetailPage.tsx seam).
 */
import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.js';
import { Button } from '@/components/ui/button.js';
import { Label } from '@/components/ui/label.js';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group.js';
import type { UpdatePatternPayload } from '../services/visit-api.js';

export type VisitSeriesScopeAction = 'cancel' | 'delete';
export type VisitSeriesUpdateMode = UpdatePatternPayload['updateMode']; // 'THIS_VISIT' | 'ALL_FUTURE'

export interface VisitSeriesScopeModalProps {
  isOpen: boolean;
  action: VisitSeriesScopeAction;
  onClose: () => void;
  onConfirm: (updateMode: VisitSeriesUpdateMode) => void;
}

export const VisitSeriesScopeModal: React.FC<VisitSeriesScopeModalProps> = ({
  isOpen,
  action,
  onClose,
  onConfirm,
}) => {
  const [selectedMode, setSelectedMode] = useState<VisitSeriesUpdateMode>('THIS_VISIT');

  // Reset to default whenever the modal opens or the action switches between
  // cancel / delete, so stale 'ALL_FUTURE' selections never carry over.
  useEffect(() => {
    if (isOpen) {
      setSelectedMode('THIS_VISIT');
    }
  }, [isOpen, action]);

  const title =
    action === 'cancel' ? 'Cancel Recurring Visit' : 'Delete Recurring Visit';

  const handleContinue = () => {
    onConfirm(selectedMode);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription data-testid="series-scope-prompt">
            {`This is a recurring visit. Which visits would you like to ${action}?`}
          </DialogDescription>
        </DialogHeader>

        <RadioGroup
          value={selectedMode}
          onValueChange={(v) => setSelectedMode(v as VisitSeriesUpdateMode)}
          className="gap-3 py-2"
        >
          <div className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer min-h-[44px]">
            <RadioGroupItem value="THIS_VISIT" id="scope-this-visit" data-testid="scope-option-this-visit" />
            <Label
              htmlFor="scope-this-visit"
              className="flex-1 cursor-pointer font-normal"
            >
              Just this visit
            </Label>
          </div>

          <div className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer min-h-[44px]">
            <RadioGroupItem value="ALL_FUTURE" id="scope-all-future" data-testid="scope-option-all-future" />
            <Label
              htmlFor="scope-all-future"
              className="flex-1 cursor-pointer font-normal"
            >
              All future visits in this series
            </Label>
          </div>
        </RadioGroup>

        <DialogFooter className="gap-2 sm:gap-0">
          {/* Intentionally labelled "Back" (not "Cancel") to avoid ambiguity
              when this modal asks "Which visits would you like to cancel?" */}
          <Button
            variant="outline"
            type="button"
            onClick={onClose}
            className="min-h-[44px]"
            data-testid="series-scope-back-button"
            aria-label="Go back without selecting a scope"
          >
            Back
          </Button>
          <Button
            type="submit"
            variant={action === 'delete' ? 'destructive' : 'default'}
            onClick={handleContinue}
            className="min-h-[44px]"
            data-testid="series-scope-continue-button"
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
