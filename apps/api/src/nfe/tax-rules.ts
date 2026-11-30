const BRAN_NCM = '23024000';

export type TaxRule = { cfop: string; cst: string; icmsRate: number };

// EXAMPLE rates for a portfolio project, not tax advice
export function taxRule(ncm: string, fromState: string, toState: string): TaxRule {
  const sameState = fromState === toState;
  const cfop = sameState ? '5101' : '6101'; // BR-16: 5xxx inside the state, 6xxx between states

  if (ncm === BRAN_NCM) return { cfop, cst: '40', icmsRate: 0 }; // BR-17: bran is exempt
  return { cfop, cst: '00', icmsRate: sameState ? 7 : 12 }; // BR-17: rice is taxed
}