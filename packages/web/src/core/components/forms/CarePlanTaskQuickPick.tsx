import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, ChevronDown } from 'lucide-react';
import { useApiClient } from '@/core/hooks/index.js';
import { extractList } from '@/core/utils/list-response.js';
import { Button } from '@/components/ui/button.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import type { VisitTaskItem } from './visitTaskHelpers.js';

interface CarePlanTaskTemplateLike {
  id: string;
  name: string;
  category?: string;
  instructions?: string;
  status?: string;
}

interface CarePlanLike {
  id: string;
  name?: string;
  clientId?: string;
  client_id?: string;
  status?: string;
  taskTemplates?: CarePlanTaskTemplateLike[];
  task_templates?: CarePlanTaskTemplateLike[];
}

interface FlattenedTemplate {
  carePlanId: string;
  carePlanName?: string;
  template: CarePlanTaskTemplateLike;
}

export interface CarePlanTaskQuickPickProps {
  clientId?: string;
  existingTasks: VisitTaskItem[];
  onAddTasks: (tasks: VisitTaskItem[]) => void;
  disabled?: boolean;
}

export const CarePlanTaskQuickPick: React.FC<CarePlanTaskQuickPickProps> = ({
  clientId,
  existingTasks,
  onAddTasks,
  disabled = false,
}) => {
  const apiClient = useApiClient();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { data: plans = [] } = useQuery<CarePlanLike[]>({
    queryKey: ['care-plans', 'active', clientId],
    queryFn: async () => {
      if (!clientId) return [];
      try {
        const response = await apiClient.get<unknown>(
          `/api/care-plans?clientId=${encodeURIComponent(clientId)}&status=ACTIVE`
        );
        return extractList<CarePlanLike>(response);
      } catch {
        return [];
      }
    },
    enabled: Boolean(clientId),
  });

  const templates = useMemo<FlattenedTemplate[]>(() => {
    if (!clientId) return [];
    const result: FlattenedTemplate[] = [];
    for (const plan of plans) {
      if (!plan.id) continue;
      const planClientId = plan.clientId ?? plan.client_id;
      if (planClientId && planClientId !== clientId) continue;
      if (plan.status && plan.status.toUpperCase() !== 'ACTIVE') continue;

      const rawTemplates = plan.taskTemplates ?? plan.task_templates ?? [];
      if (!Array.isArray(rawTemplates)) continue;

      for (const template of rawTemplates) {
        if (!template.id || !template.name) continue;
        if (template.status && template.status.toUpperCase() !== 'ACTIVE') continue;
        result.push({
          carePlanId: plan.id,
          carePlanName: plan.name,
          template,
        });
      }
    }
    return result;
  }, [clientId, plans]);

  const existingTemplateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const task of existingTasks) {
      if (task.templateId) {
        ids.add(task.templateId);
      }
    }
    return ids;
  }, [existingTasks]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!clientId || templates.length === 0) {
    return null;
  }

  const handleSelectTemplate = (entry: FlattenedTemplate) => {
    if (disabled || existingTemplateIds.has(entry.template.id)) {
      return;
    }

    const newTask: VisitTaskItem = {
      name: entry.template.name,
      carePlanId: entry.carePlanId,
      templateId: entry.template.id,
      ...(entry.template.category ? { category: entry.template.category } : {}),
      ...(entry.template.instructions ? { instructions: entry.template.instructions } : {}),
    };

    onAddTasks([newTask]);
  };

  return (
    <div ref={containerRef} className="relative inline-block" data-testid="care-plan-task-quick-pick">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={() => setIsOpen((prev) => !prev)}
        className="gap-1.5"
      >
        <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
        Add from Care Plan
        <ChevronDown className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
      </Button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Add tasks from Care Plan"
          className="absolute right-0 z-50 mt-1.5 w-72 rounded-md border border-border bg-popover text-popover-foreground shadow-md p-2"
        >
          <div className="px-2 py-1 text-xs font-medium text-muted-foreground border-b border-border mb-1">
            Active Care Plan Tasks
          </div>
          <ul className="max-h-60 overflow-y-auto space-y-1">
            {templates.map((entry) => {
              const isAdded = existingTemplateIds.has(entry.template.id);
              const checkboxId = `cp-template-${entry.template.id}`;
              return (
                <li key={`${entry.carePlanId}-${entry.template.id}`}>
                  <label
                    htmlFor={checkboxId}
                    className={`flex items-start gap-2 rounded px-2 py-1.5 text-sm ${
                      isAdded
                        ? 'opacity-60 cursor-not-allowed'
                        : 'cursor-pointer hover:bg-accent hover:text-accent-foreground'
                    }`}
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={isAdded}
                      disabled={disabled || isAdded}
                      onCheckedChange={() => handleSelectTemplate(entry)}
                      className="mt-0.5"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium truncate">{entry.template.name}</span>
                      {entry.template.instructions ? (
                        <span className="block text-xs text-muted-foreground truncate">
                          {entry.template.instructions}
                        </span>
                      ) : null}
                    </span>
                    {isAdded ? (
                      <span className="text-xs text-muted-foreground shrink-0">Added</span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
