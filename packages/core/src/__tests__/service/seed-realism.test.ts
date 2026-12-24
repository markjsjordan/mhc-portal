import { describe, it, expect } from 'vitest';
import {
  formatSyntheticMiPhone,
  generateUniqueClientDob,
  generateSyntheticMiAddress,
  MICHIGAN_LOCATIONS,
} from '../../service/seed-realism.js';

describe('seed-realism (CORE-03)', () => {
  const SAMPLE_COUNT = 60;
  const ALLOWED_CITIES = new Set(MICHIGAN_LOCATIONS.map((loc) => loc.city));

  it('generates unique (906) 555-xxxx phone numbers for every seeded client', () => {
    const phones = Array.from({ length: SAMPLE_COUNT }, (_, i) => formatSyntheticMiPhone(i));
    const uniquePhones = new Set(phones);

    expect(uniquePhones.size).toBe(SAMPLE_COUNT);
    for (const phone of phones) {
      expect(phone).toMatch(/^\(906\) 555-\d{4}$/);
    }
  });

  it('generates unique dates of birth for every seeded client', () => {
    const dobs = Array.from({ length: SAMPLE_COUNT }, (_, i) =>
      generateUniqueClientDob(i, 2026).toISOString().slice(0, 10)
    );
    const uniqueDobs = new Set(dobs);

    expect(uniqueDobs.size).toBe(SAMPLE_COUNT);
  });

  it('uses Marquette/Negaunee/Ishpeming, MI addresses with no Austin, TX values', () => {
    const addresses = Array.from({ length: SAMPLE_COUNT }, (_, i) => generateSyntheticMiAddress(i));

    for (const addr of addresses) {
      expect(addr.state).toBe('MI');
      expect(ALLOWED_CITIES.has(addr.city)).toBe(true);
      expect(addr.city).not.toBe('Austin');
      expect(addr.zipCode).toMatch(/^498(49|55|66)$/);
    }
  });
});
