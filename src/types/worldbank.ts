export type IncomeLevelId = 'HIC' | 'UMC' | 'LMC' | 'LIC' | 'INX';

export interface CountryMeta {
  id: string; // ISO3
  iso2: string;
  numId: string | null; // ISO 3166-1 numeric 3-digit string
  name: string;
  region: string;
  regionId: string;
  income: string;
  incomeId: IncomeLevelId | string;
}

export interface YearRecord {
  c: string; // ISO3 country code
  y: number; // year
  net?: number; // IT.NET.USER.ZS (Internet users per 100 people)
  mob?: number; // IT.CEL.SETS.P2 (Mobile cellular per 100 people)
  bb?: number; // IT.NET.BBND.P2 (Fixed broadband per 100 people)
  gdp?: number; // NY.GDP.PCAP.CD (GDP per capita, current US$)
  pop?: number; // SP.POP.TOTL (Population, total)
}

export interface WorldBankDataset {
  meta: {
    source: string;
    indicators: Record<string, string>;
    yearRange: [number, number];
    countryCount: number;
    recordRows: number;
    observationsCount: number;
    fetchedAt: string;
  };
  countries: CountryMeta[];
  records: YearRecord[];
}

export interface EnrichedCountryYear {
  country: CountryMeta;
  year: number;
  net: number | null;
  mob: number | null;
  bb: number | null;
  gdp: number | null;
  pop: number | null;
  internetUsersEst: number | null;
  mobileSubsEst: number | null;
  broadbandSubsEst: number | null;
}

export const REGION_LABELS_UK: Record<string, string> = {
  'East Asia & Pacific': 'Східна Азія та Океанія',
  'Europe & Central Asia': 'Європа та Центральна Азія',
  'Latin America & Caribbean': 'Латинська Америка та Кариби',
  'Middle East & North Africa': 'Близький Схід та Пн. Африка',
  'Middle East, North Africa, Afghanistan & Pakistan': 'Близький Схід, Пн. Африка, Афганістан і Пакистан',
  'North America': 'Північна Америка',
  'South Asia': 'Південна Азія',
  'Sub-Saharan Africa': 'Африка на південь від Сахари',
};

export const INCOME_LABELS_UK: Record<string, string> = {
  HIC: 'Високий дохід (High income)',
  UMC: 'Вище середнього (Upper middle)',
  LMC: 'Нижче середнього (Lower middle)',
  LIC: 'Низький дохід (Low income)',
  INX: 'Не класифіковано',
};

export const INCOME_SHORT_UK: Record<string, string> = {
  HIC: 'Високий дохід',
  UMC: 'Вище середнього',
  LMC: 'Нижче середнього',
  LIC: 'Низький дохід',
  INX: 'Інші',
};

export const INCOME_COLORS: Record<string, string> = {
  HIC: '#0f766e', // deep teal
  UMC: '#2563eb', // cobalt blue
  LMC: '#d97706', // amber
  LIC: '#dc2626', // crimson
  INX: '#64748b', // slate
};

export const REGION_COLORS: Record<string, string> = {
  'Europe & Central Asia': '#2563eb',
  'East Asia & Pacific': '#0d9488',
  'North America': '#4f46e5',
  'Latin America & Caribbean': '#d97706',
  'Middle East, North Africa, Afghanistan & Pakistan': '#db2777',
  'Middle East & North Africa': '#db2777',
  'South Asia': '#ea580c',
  'Sub-Saharan Africa': '#059669',
};

export function translateRegion(region: string): string {
  return REGION_LABELS_UK[region] || region;
}

export function translateIncome(incomeId: string): string {
  return INCOME_LABELS_UK[incomeId] || incomeId;
}
