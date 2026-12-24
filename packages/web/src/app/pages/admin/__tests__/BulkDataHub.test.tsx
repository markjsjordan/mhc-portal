import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BulkDataHub } from '../BulkDataHub.js';

describe('BulkDataHub', () => {
  it('should render bulk data hub header and tabs', () => {
    render(
      <MemoryRouter initialEntries={['/admin/data']}>
        <Routes>
          <Route path="/admin/data" element={<BulkDataHub />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Bulk Data Hub & Regulatory Export')).toBeInTheDocument();
    expect(
      screen.getByText('Import agency records from legacy platforms or generate state survey audit packs.')
    ).toBeInTheDocument();
    expect(screen.getByText('Bulk CSV Import Wizard')).toBeInTheDocument();
    expect(screen.getByText('Regulatory Audit Pack Export')).toBeInTheDocument();
  });

  it('renders without 404', () => {
    render(
      <MemoryRouter initialEntries={['/admin/data']}>
        <Routes>
          <Route path="/admin/data" element={<BulkDataHub />} />
          <Route path="*" element={<div>Not Found</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText('Not Found')).not.toBeInTheDocument();
  });

  it('allows Target Entity button text to wrap inside its container without overflow (ADM-03)', () => {
    render(
      <MemoryRouter initialEntries={['/admin/data']}>
        <Routes>
          <Route path="/admin/data" element={<BulkDataHub />} />
        </Routes>
      </MemoryRouter>
    );

    const clientsButton = screen.getByRole('button', { name: /clients/i });
    const caregiversButton = screen.getByRole('button', { name: /caregivers/i });

    for (const button of [clientsButton, caregiversButton]) {
      expect(button.className).toContain('whitespace-normal');
      expect(button.className).toContain('min-w-0');
      expect(button.className).not.toContain('whitespace-nowrap');
    }

    const clientsSubtitle = screen.getByText('Demographics, contacts, addresses');
    const caregiversSubtitle = screen.getByText('Staff records, credentials, roles');

    for (const subtitle of [clientsSubtitle, caregiversSubtitle]) {
      expect(subtitle.className).toContain('whitespace-normal');
      expect(subtitle.className).toContain('break-words');
      expect(subtitle.parentElement?.className).toContain('min-w-0');
    }
  });
});
