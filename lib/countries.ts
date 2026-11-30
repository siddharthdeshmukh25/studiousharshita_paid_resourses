/**
 * ISO 3166-1 alpha-2 code → country name, for admin displays.
 * Geo APIs store bare codes ("IN"); the UI shows full names ("India").
 * Unknown codes fall back to the raw value so nothing ever renders blank.
 */
const COUNTRY_NAMES: Record<string, string> = {
  AE: 'United Arab Emirates', AF: 'Afghanistan', AL: 'Albania', AM: 'Armenia', AR: 'Argentina',
  AT: 'Austria', AU: 'Australia', AZ: 'Azerbaijan', BA: 'Bosnia & Herzegovina', BD: 'Bangladesh',
  BE: 'Belgium', BG: 'Bulgaria', BH: 'Bahrain', BN: 'Brunei', BO: 'Bolivia', BR: 'Brazil',
  BY: 'Belarus', CA: 'Canada', CH: 'Switzerland', CL: 'Chile', CN: 'China', CO: 'Colombia',
  CR: 'Costa Rica', CY: 'Cyprus', CZ: 'Czechia', DE: 'Germany', DK: 'Denmark', DO: 'Dominican Republic',
  DZ: 'Algeria', EC: 'Ecuador', EE: 'Estonia', EG: 'Egypt', ES: 'Spain', ET: 'Ethiopia',
  FI: 'Finland', FR: 'France', GB: 'United Kingdom', GE: 'Georgia', GH: 'Ghana', GR: 'Greece',
  HK: 'Hong Kong', HR: 'Croatia', HU: 'Hungary', ID: 'Indonesia', IE: 'Ireland', IL: 'Israel',
  IN: 'India', IQ: 'Iraq', IR: 'Iran', IS: 'Iceland', IT: 'Italy', JM: 'Jamaica', JO: 'Jordan',
  JP: 'Japan', KE: 'Kenya', KH: 'Cambodia', KR: 'South Korea', KW: 'Kuwait', KZ: 'Kazakhstan',
  LB: 'Lebanon', LK: 'Sri Lanka', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', LY: 'Libya',
  MA: 'Morocco', MD: 'Moldova', ME: 'Montenegro', MK: 'North Macedonia', MM: 'Myanmar', MN: 'Mongolia',
  MT: 'Malta', MV: 'Maldives', MX: 'Mexico', MY: 'Malaysia', NG: 'Nigeria', NL: 'Netherlands',
  NO: 'Norway', NP: 'Nepal', NZ: 'New Zealand', OM: 'Oman', PE: 'Peru', PH: 'Philippines',
  PK: 'Pakistan', PL: 'Poland', PT: 'Portugal', QA: 'Qatar', RO: 'Romania', RS: 'Serbia',
  RU: 'Russia', SA: 'Saudi Arabia', SD: 'Sudan', SE: 'Sweden', SG: 'Singapore', SI: 'Slovenia',
  SK: 'Slovakia', SN: 'Senegal', TH: 'Thailand', TN: 'Tunisia', TR: 'Turkey', TW: 'Taiwan',
  UA: 'Ukraine', UK: 'United Kingdom', US: 'United States', UY: 'Uruguay', UZ: 'Uzbekistan',
  VE: 'Venezuela', VN: 'Vietnam', YE: 'Yemen', ZA: 'South Africa', ZW: 'Zimbabwe',
};

export function countryName(code?: string | null): string {
  if (!code) return '';
  return COUNTRY_NAMES[code.trim().toUpperCase()] ?? code;
}

/**
 * Tracking used to store the geolocation provider's display name ("India"),
 * while the admin map keys countries by ISO alpha-2 code ("IN"). These aliases
 * bridge the old rows plus the longer spellings providers like to return.
 */
const NAME_ALIASES: Record<string, string> = {
  'united states of america': 'US',
  'usa': 'US',
  'us': 'US',
  'uk': 'GB',
  'great britain': 'GB',
  'england': 'GB',
  'uae': 'AE',
  'russian federation': 'RU',
  'viet nam': 'VN',
  'vietnam': 'VN',
  'republic of korea': 'KR',
  'korea': 'KR',
  'south korea': 'KR',
  'north korea': 'KP',
  'türkiye': 'TR',
  'turkiye': 'TR',
  'czech republic': 'CZ',
  'ivory coast': 'CI',
  "cote d'ivoire": 'CI',
  'côte d’ivoire': 'CI',
  'hong kong sar china': 'HK',
  'macao sar china': 'MO',
  'taiwan': 'TW',
  'taiwan, province of china': 'TW',
  'iran, islamic republic of': 'IR',
  'syrian arab republic': 'SY',
  'lao people\u2019s democratic republic': 'LA',
  'laos': 'LA',
  'brunei darussalam': 'BN',
  'moldova, republic of': 'MD',
  'bolivia, plurinational state of': 'BO',
  'venezuela, bolivarian republic of': 'VE',
  'tanzania, united republic of': 'TZ',
  'congo, democratic republic of the': 'CD',
  'congo, the democratic republic of the': 'CD',
  'republic of the congo': 'CG',
  'czechia': 'CZ',
  'macedonia': 'MK',
  'burma': 'MM',
  'swaziland': 'SZ',
  'cape verde': 'CV',
  'east timor': 'TL',
  'united states minor outlying islands': 'UM',
};

const normalizeName = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const NAME_TO_CODE = new Map<string, string>();
for (const [code, name] of Object.entries(COUNTRY_NAMES)) {
  const key = normalizeName(name);
  if (!NAME_TO_CODE.has(key)) NAME_TO_CODE.set(key, code);
}
for (const [name, code] of Object.entries(NAME_ALIASES)) {
  NAME_TO_CODE.set(normalizeName(name), code);
}

/**
 * Normalises whatever the tracker stored (a code, a full name or a provider
 * spelling) into an ISO 3166-1 alpha-2 code. Returns '' when nothing matches.
 */
export function countryCode(value?: string | null): string {
  if (!value) return '';
  const raw = value.trim();
  if (!raw) return '';
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  return NAME_TO_CODE.get(normalizeName(raw)) ?? '';
}

/** Country flag emoji for a code, e.g. 'IN' -> 🇮🇳 (empty string when unknown). */
export function countryFlag(code?: string | null): string {
  const value = (code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) return '';
  return String.fromCodePoint(...[...value].map((letter) => 127397 + letter.charCodeAt(0)));
}
