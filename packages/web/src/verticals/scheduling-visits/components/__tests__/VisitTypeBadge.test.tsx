import { describe, test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VisitTypeBadge } from '../VisitTypeBadge';
import type { VisitType } from '../../types';

describe('VisitTypeBadge', () => {
  test('renders with correct label', () => {
    render(<VisitTypeBadge type="MED_CHECK" />);
    expect(screen.getByText('Med Check')).toBeInTheDocument();
  });

  test('displays all 5 visit types correctly', () => {
    const visitTypes: VisitType[] = [
      'HOME_CARE',
      'MED_CHECK',
      'NURSING',
      'CARE_MANAGEMENT',
      'CONCIERGE',
    ];

    visitTypes.forEach(type => {
      const { unmount } = render(<VisitTypeBadge type={type} />);
      const badge = screen.getByTestId('visit-type-badge');
      expect(badge).toBeInTheDocument();
      unmount();
    });
  });

  test('hides label when showLabel false', () => {
    render(<VisitTypeBadge type="MED_CHECK" showLabel={false} />);
    expect(screen.queryByText('Med Check')).not.toBeInTheDocument();
  });

  test('shows label when showLabel true', () => {
    render(<VisitTypeBadge type="MED_CHECK" showLabel={true} />);
    expect(screen.getByText('Med Check')).toBeInTheDocument();
  });

  test('applies correct size classes', () => {
    const { container: smContainer } = render(<VisitTypeBadge type="MED_CHECK" size="sm" />);
    expect(smContainer.firstChild).toHaveClass('text-xs');

    const { container: mdContainer } = render(<VisitTypeBadge type="MED_CHECK" size="md" />);
    expect(mdContainer.firstChild).toHaveClass('text-sm');

    const { container: lgContainer } = render(<VisitTypeBadge type="MED_CHECK" size="lg" />);
    expect(lgContainer.firstChild).toHaveClass('text-base');
  });

  test('hides icon when showIcon false', () => {
    const { container } = render(<VisitTypeBadge type="MED_CHECK" showIcon={false} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(0);
  });

  test('shows icon when showIcon true', () => {
    const { container } = render(<VisitTypeBadge type="MED_CHECK" showIcon={true} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  test('applies correct color classes', () => {
    const { container: homeCareContainer } = render(<VisitTypeBadge type="HOME_CARE" />);
    expect(homeCareContainer.firstChild).toHaveClass('bg-green-100', 'text-green-800');

    const { container: medCheckContainer } = render(<VisitTypeBadge type="MED_CHECK" />);
    expect(medCheckContainer.firstChild).toHaveClass('bg-emerald-100', 'text-emerald-800');

    const { container: conciergeContainer } = render(<VisitTypeBadge type="CONCIERGE" />);
    expect(conciergeContainer.firstChild).toHaveClass('bg-pink-100', 'text-pink-800');
  });

  test('accepts custom className', () => {
    const { container } = render(
      <VisitTypeBadge type="MED_CHECK" className="custom-class" />
    );
    expect(container.firstChild).toHaveClass('custom-class');
  });

  test('has description in title attribute', () => {
    const { container } = render(<VisitTypeBadge type="MED_CHECK" />);
    const badge = container.firstChild as HTMLElement;
    expect(badge.getAttribute('title')).toContain('Medical check & comprehensive assessment');
  });

  test('renders as inline-flex', () => {
    const { container } = render(<VisitTypeBadge type="MED_CHECK" />);
    expect(container.firstChild).toHaveClass('inline-flex');
  });

  test('has proper accessibility with data-testid', () => {
    render(<VisitTypeBadge type="MED_CHECK" />);
    expect(screen.getByTestId('visit-type-badge')).toBeInTheDocument();
  });

  test('default shows both icon and label', () => {
    const { container } = render(<VisitTypeBadge type="MED_CHECK" />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
    expect(screen.getByText('Med Check')).toBeInTheDocument();
  });

  test('md size is default', () => {
    const { container: defaultContainer } = render(<VisitTypeBadge type="MED_CHECK" />);
    const { container: mdContainer } = render(
      <VisitTypeBadge type="MED_CHECK" size="md" />
    );
    expect(defaultContainer.firstChild).toHaveClass('text-sm');
    expect(mdContainer.firstChild).toHaveClass('text-sm');
  });

  test('supports all 5 visit types with correct styling', () => {
    const typeColorMap: Record<VisitType, { bgClass: string; textClass: string }> = {
      HOME_CARE: { bgClass: 'bg-green-100', textClass: 'text-green-800' },
      MED_CHECK: { bgClass: 'bg-emerald-100', textClass: 'text-emerald-800' },
      NURSING: { bgClass: 'bg-indigo-100', textClass: 'text-indigo-800' },
      CARE_MANAGEMENT: { bgClass: 'bg-teal-100', textClass: 'text-teal-800' },
      CONCIERGE: { bgClass: 'bg-pink-100', textClass: 'text-pink-800' },
    };

    Object.entries(typeColorMap).forEach(([type, classes]) => {
      const { container, unmount } = render(<VisitTypeBadge type={type as VisitType} />);
      expect(container.firstChild).toHaveClass(classes.bgClass, classes.textClass);
      unmount();
    });
  });
});
