/**
 * The EGX names this engine may use. The symbols are members of the EGX 30
 * index. The sector labels are our own grouping, not an EGX classification.
 * The list is fixed and small on purpose: the engine allocates across names it
 * knows, and it does not call a live feed.
 */
export const UNIVERSE_VERSION = 'egx-universe/1';

export type UniverseEntry = {
  symbol: string;
  name: string;
  sector: string;
  assetClass: 'equity';
};

export const EGX_UNIVERSE: readonly UniverseEntry[] = [
  { symbol: 'COMI', name: 'Commercial International Bank', sector: 'banks', assetClass: 'equity' },
  { symbol: 'ADIB', name: 'Abu Dhabi Islamic Bank Egypt', sector: 'banks', assetClass: 'equity' },
  { symbol: 'ETEL', name: 'Telecom Egypt', sector: 'telecom', assetClass: 'equity' },
  { symbol: 'HRHO', name: 'EFG Holding', sector: 'financial services', assetClass: 'equity' },
  { symbol: 'TMGH', name: 'Talaat Moustafa Group', sector: 'real estate', assetClass: 'equity' },
  { symbol: 'SWDY', name: 'Elsewedy Electric', sector: 'industrials', assetClass: 'equity' },
  { symbol: 'ABUK', name: 'Abou Kir Fertilizers', sector: 'chemicals', assetClass: 'equity' },
  { symbol: 'SKPC', name: 'Sidi Kerir Petrochemicals', sector: 'chemicals', assetClass: 'equity' },
  { symbol: 'EFIH', name: 'e-finance', sector: 'technology', assetClass: 'equity' },
  { symbol: 'ORAS', name: 'Orascom Construction', sector: 'construction', assetClass: 'equity' },
] as const;
