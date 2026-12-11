import React, { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { Badge } from '@/components/ui/badge.js';
import { isVisitTaskReadOnly, type VisitTaskItem } from './visitTaskHelpers.js';

export type { VisitTaskItem };

export interface VisitTasksFieldProps {
  value: VisitTaskItem[];
  onChange: (tasks: VisitTaskItem[]) => void;
  disabled?: boolean;
  renderHeaderAction?: React.ReactNode;
}

export const VisitTasksField: React.FC<VisitTasksFieldProps> = ({
  value,
  onChange,
  disabled = false,
  renderHeaderAction,
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusIndexRef = useRef<number | null>(null);

  useEffect(() => {
    if (pendingFocusIndexRef.current !== null) {
      const target = inputRefs.current[pendingFocusIndexRef.current];
      if (target) {
        target.focus();
      }
      pendingFocusIndexRef.current = null;
    }
  }, [value.length]);

  const handleAddRow = () => {
    if (disabled) return;
    const nextIndex = value.length;
    pendingFocusIndexRef.current = nextIndex;
    onChange([...value, { name: '' }]);
  };

  const handleTaskNameChange = (index: number, name: string) => {
    const next = value.map((item, idx) => (idx === index ? { ...item, name } : item));
    onChange(next);
  };

  const handleRemoveRow = (index: number) => {
    if (disabled) return;
    const target = value[index];
    if (!target || isVisitTaskReadOnly(target)) return;
    onChange(value.filter((_, idx) => idx !== index));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddRow();
    }
  };

  return (
    <div className="space-y-2" data-testid="visit-tasks-field">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-sm font-medium">
          Visit Tasks <span className="text-xs font-normal text-muted-foreground">(optional)</span>
        </Label>
        {renderHeaderAction ? <div>{renderHeaderAction}</div> : null}
      </div>

      <div className="space-y-2">
        {value.map((task, index) => {
          const readOnly = isVisitTaskReadOnly(task);
          const isFromCarePlan = Boolean(task.carePlanId ?? task.templateId);
          const key = task.id ?? `new-task-${index}`;

          if (readOnly) {
            const statusUpper = (task.status ?? '').toUpperCase();
            return (
              <div
                key={key}
                data-testid={`visit-task-readonly-${index}`}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
              >
                <span className="truncate text-foreground">{task.name}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isFromCarePlan ? (
                    <Badge variant="secondary" className="text-xs">
                      Care Plan
                    </Badge>
                  ) : null}
                  <Badge
                    variant={statusUpper === 'COMPLETED' ? 'default' : 'outline'}
                    className="text-xs"
                  >
                    {statusUpper === 'COMPLETED' ? 'Completed' : 'Skipped'}
                  </Badge>
                </div>
              </div>
            );
          }

          return (
            <div key={key} className="flex items-center gap-2">
              <div className="relative flex-1 flex items-center gap-2">
                <Input
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  value={task.name}
                  onChange={(e) => handleTaskNameChange(index, e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={disabled}
                  placeholder="e.g., Prepare breakfast, assist with shower"
                  aria-label={`Visit task ${index + 1}`}
                  className="flex-1"
                />
                {isFromCarePlan ? (
                  <Badge variant="secondary" className="text-xs shrink-0">
                    Care Plan
                  </Badge>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleRemoveRow(index)}
                disabled={disabled}
                aria-label={`Remove task ${index + 1}`}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span className="sr-only">×</span>
              </Button>
            </div>
          );
        })}
      </div>

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddRow}
          disabled={disabled}
          className="gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          + Add another
        </Button>
      </div>
    </div>
  );
};
