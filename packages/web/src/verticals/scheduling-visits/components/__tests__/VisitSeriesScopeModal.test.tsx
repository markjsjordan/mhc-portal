import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VisitSeriesScopeModal } from '../VisitSeriesScopeModal.js';

// Minimal Dialog mock — real Radix Dialog requires a DOM portal; stub it out.
vi.mock('@/components/ui/dialog.js', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({
    children,
    'data-testid': testId,
  }: {
    children: React.ReactNode;
    'data-testid'?: string;
  }) => <p data-testid={testId}>{children}</p>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/button.js', () => ({
  Button: ({
    children,
    onClick,
    'data-testid': testId,
    type,
    ...rest
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { 'data-testid'?: string }) => (
    <button onClick={onClick} data-testid={testId} type={type} {...rest}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/label.js', () => ({
  Label: ({
    children,
    htmlFor,
    className,
  }: {
    children: React.ReactNode;
    htmlFor?: string;
    className?: string;
  }) => (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  ),
}));

vi.mock('@/components/ui/radio-group.js', () => ({
  RadioGroup: ({
    children,
    value,
    onValueChange,
  }: {
    children: React.ReactNode;
    value: string;
    onValueChange: (v: string) => void;
  }) => <div role="radiogroup" data-value={value} onChange={(e) => {
    const target = e.target as HTMLInputElement;
    if (target.type === 'radio') onValueChange(target.value);
  }}>{children}</div>,
  RadioGroupItem: ({
    value,
    id,
    'data-testid': testId,
  }: {
    value: string;
    id?: string;
    'data-testid'?: string;
  }) => <input type="radio" value={value} id={id} data-testid={testId} />,
}));

describe('VisitSeriesScopeModal', () => {
  const defaultProps = {
    isOpen: true,
    action: 'cancel' as const,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders cancel prompt text when action is cancel', () => {
    render(<VisitSeriesScopeModal {...defaultProps} action="cancel" />);
    expect(screen.getByTestId('series-scope-prompt')).toHaveTextContent(
      'This is a recurring visit. Which visits would you like to cancel?'
    );
  });

  it('renders delete prompt text when action is delete', () => {
    render(<VisitSeriesScopeModal {...defaultProps} action="delete" />);
    expect(screen.getByTestId('series-scope-prompt')).toHaveTextContent(
      'This is a recurring visit. Which visits would you like to delete?'
    );
  });

  it('renders both radio options', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    expect(screen.getByText('Just this visit')).toBeInTheDocument();
    expect(screen.getByText('All future visits in this series')).toBeInTheDocument();
  });

  it('defaults to THIS_VISIT selection', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    const thisVisitRadio = screen.getByTestId('scope-option-this-visit') as HTMLInputElement;
    // Default value is THIS_VISIT (RadioGroup's data-value)
    const group = thisVisitRadio.closest('[role="radiogroup"]');
    expect(group).toHaveAttribute('data-value', 'THIS_VISIT');
  });

  it('calls onConfirm with THIS_VISIT when confirmed with default selection', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    fireEvent.click(screen.getByTestId('series-scope-continue-button'));
    expect(defaultProps.onConfirm).toHaveBeenCalledWith('THIS_VISIT');
  });

  it('calls onConfirm with ALL_FUTURE after selecting all future option', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    // Radix radios select on click; a synthetic change event is ignored.
    fireEvent.click(screen.getByTestId('scope-option-all-future'));
    fireEvent.click(screen.getByTestId('series-scope-continue-button'));
    expect(defaultProps.onConfirm).toHaveBeenCalledWith('ALL_FUTURE');
  });

  it('calls onClose without calling onConfirm when Back is clicked', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    fireEvent.click(screen.getByTestId('series-scope-back-button'));
    expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  it('does not render when isOpen is false', () => {
    render(<VisitSeriesScopeModal {...defaultProps} isOpen={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows cancel-flavored title for action=cancel', () => {
    render(<VisitSeriesScopeModal {...defaultProps} action="cancel" />);
    expect(screen.getByRole('heading')).toHaveTextContent('Cancel Recurring Visit');
  });

  it('shows delete-flavored title for action=delete', () => {
    render(<VisitSeriesScopeModal {...defaultProps} action="delete" />);
    expect(screen.getByRole('heading')).toHaveTextContent('Delete Recurring Visit');
  });

  it('Back button does not use the word Cancel to avoid label collision', () => {
    render(<VisitSeriesScopeModal {...defaultProps} action="cancel" />);
    const backBtn = screen.getByTestId('series-scope-back-button');
    expect(backBtn.textContent?.toLowerCase()).not.toBe('cancel');
  });

  it('min-h-[44px] tap target class is applied to footer buttons', () => {
    render(<VisitSeriesScopeModal {...defaultProps} />);
    expect(screen.getByTestId('series-scope-back-button')).toHaveClass('min-h-[44px]');
    expect(screen.getByTestId('series-scope-continue-button')).toHaveClass('min-h-[44px]');
  });
});
