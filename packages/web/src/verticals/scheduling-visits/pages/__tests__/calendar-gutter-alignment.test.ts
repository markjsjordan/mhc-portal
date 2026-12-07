import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const globalsCssPath = resolve(__dirname, '../../../../styles/globals.css');

describe('Calendar time gutter & header gutter alignment (wdvf3ae5zf)', () => {
  it('locks .rbc-time-gutter and .rbc-time-header-gutter to the same explicit fixed width', () => {
    const css = readFileSync(globalsCssPath, 'utf8');

    // Both selectors must be styled together with synchronized width rules so
    // day-of-week header columns stay aligned with body day columns even if
    // react-big-calendar measureGutter() misses or drifts.
    expect(css).toMatch(/\.rbc-time-gutter,\s*\.rbc-time-header-gutter\s*\{[^}]*width:\s*76px\s*!important;/s);
    expect(css).toMatch(/\.rbc-time-gutter,\s*\.rbc-time-header-gutter\s*\{[^}]*min-width:\s*76px\s*!important;/s);
    expect(css).toMatch(/\.rbc-time-gutter,\s*\.rbc-time-header-gutter\s*\{[^}]*max-width:\s*76px\s*!important;/s);
    expect(css).toMatch(/\.rbc-time-gutter,\s*\.rbc-time-header-gutter\s*\{[^}]*box-sizing:\s*border-box;/s);
    expect(css).toMatch(/\.rbc-time-gutter,\s*\.rbc-time-header-gutter\s*\{[^}]*flex:\s*none;/s);
  });
});
