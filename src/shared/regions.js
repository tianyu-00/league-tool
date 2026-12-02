/**
 * League regions as the client names them (`/riotclient/region-locale` -> `region`).
 * Only `EUW` has been confirmed against a live client; check the others (and the region -> SGP
 * host map) in M3.
 */
export const REGIONS = Object.freeze([
  { code: 'BR', name: 'Brazil' },
  { code: 'EUNE', name: 'Europe Nordic & East' },
  { code: 'EUW', name: 'Europe West' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'Korea' },
  { code: 'LAN', name: 'Latin America North' },
  { code: 'LAS', name: 'Latin America South' },
  { code: 'ME', name: 'Middle East' },
  { code: 'NA', name: 'North America' },
  { code: 'OCE', name: 'Oceania' },
  { code: 'RU', name: 'Russia' },
  { code: 'SG', name: 'Southeast Asia' },
  { code: 'TR', name: 'Türkiye' },
  { code: 'TW', name: 'Taiwan' },
  { code: 'VN', name: 'Vietnam' },
])

export const REGION_CODES = Object.freeze(REGIONS.map((r) => r.code))
