/**
 * Pure helpers for realistic Marquette County, MI synthetic seed data.
 *
 * Uses only synthetic street numbers, fictional/555 phone numbers, and
 * deterministic uniqueness for phone numbers and dates of birth.
 */

export interface SeedLocation {
  readonly city: 'Marquette' | 'Negaunee' | 'Ishpeming';
  readonly state: 'MI';
  readonly neighborhoods: readonly string[];
  readonly streets: readonly string[];
  readonly zipCodes: readonly string[];
  readonly areaCode: '906';
  readonly coordinates: { readonly lat: number; readonly lng: number };
}

export const MICHIGAN_LOCATIONS: readonly SeedLocation[] = [
  {
    city: 'Marquette',
    state: 'MI',
    neighborhoods: ['Downtown Marquette', 'North Marquette', 'South Marquette', 'Shiras Hills', 'Trowbridge Park'],
    streets: [
      'W Washington St',
      'N Third St',
      'W Ridge St',
      'E Hewitt Ave',
      'S Front St',
      'W Magnetic St',
      'Presque Isle Ave',
    ],
    zipCodes: ['49855'],
    areaCode: '906',
    coordinates: { lat: 46.5436, lng: -87.3954 },
  },
  {
    city: 'Negaunee',
    state: 'MI',
    neighborhoods: ['Downtown Negaunee', 'Iron Street District', 'Teal Lake', 'South Negaunee'],
    streets: [
      'Iron St',
      'Rail St',
      'Jackson St',
      'Case St',
      'Cherry St',
      'Ann St',
      'Peck St',
    ],
    zipCodes: ['49866'],
    areaCode: '906',
    coordinates: { lat: 46.4994, lng: -87.6115 },
  },
  {
    city: 'Ishpeming',
    state: 'MI',
    neighborhoods: ['Downtown Ishpeming', 'North Lake', 'West Ishpeming', 'Hematite Heights'],
    streets: [
      'Main St',
      'Cleveland Ave',
      'Division St',
      'Pearl St',
      'W Euclid St',
      'N First St',
      'High St',
    ],
    zipCodes: ['49849'],
    areaCode: '906',
    coordinates: { lat: 46.4888, lng: -87.6676 },
  },
] as const;

/**
 * Formats a unique synthetic Upper Peninsula Michigan phone number: `(906) 555-xxxx`.
 * Uses `index` modulo 10000 with an offset so generated client numbers start at 0101+.
 */
export function formatSyntheticMiPhone(index: number): string {
  const lineNumber = ((index + 100) % 9000) + 1000;
  return `(906) 555-${String(lineNumber).padStart(4, '0')}`;
}

/**
 * Generates a unique, deterministic age-appropriate date of birth (roughly 65-95 years old)
 * keyed by `index`, guaranteeing no duplicate DOBs across thousands of seeded clients.
 */
export function generateUniqueClientDob(index: number, referenceYear = new Date().getFullYear()): Date {
  // Spread across a 30-year window (ages 65..94) using a coprime day stride
  const totalDays = 30 * 365;
  const dayOffset = (index * 197 + 13) % totalDays;
  const baseDate = new Date(Date.UTC(referenceYear - 95, 0, 1));
  baseDate.setUTCDate(baseDate.getUTCDate() + dayOffset);
  return baseDate;
}

export interface GeneratedClientAddress {
  street: string;
  city: SeedLocation['city'];
  state: 'MI';
  zipCode: string;
  coordinates: { lat: number; lng: number };
}

/**
 * Generates a deterministic synthetic Marquette County, MI address for the given index.
 */
export function generateSyntheticMiAddress(index: number): GeneratedClientAddress {
  const location = MICHIGAN_LOCATIONS[index % MICHIGAN_LOCATIONS.length];
  if (location === undefined) {
    throw new Error('MICHIGAN_LOCATIONS must not be empty');
  }
  const streetNumber = 100 + ((index * 37) % 1800);
  const streetName = location.streets[index % location.streets.length] ?? 'Main St';
  const zipCode = location.zipCodes[index % location.zipCodes.length] ?? '49855';

  // Small deterministic coordinate jitter within ~2 miles
  const latOffset = (((index * 17) % 21) - 10) * 0.002;
  const lngOffset = (((index * 29) % 21) - 10) * 0.002;

  return {
    street: `${streetNumber} ${streetName}`,
    city: location.city,
    state: location.state,
    zipCode,
    coordinates: {
      lat: Number((location.coordinates.lat + latOffset).toFixed(6)),
      lng: Number((location.coordinates.lng + lngOffset).toFixed(6)),
    },
  };
}
