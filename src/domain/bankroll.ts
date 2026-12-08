/** Bankroll is the sum of ledger rows. It is not a stored balance. */
export function bankrollFromLedger(entries: { amount: number }[]): number {
  return entries.reduce((sum, entry) => sum + entry.amount, 0);
}

export function netWorthPts(bankrollPts: number, atRiskPts: number): number {
  return bankrollPts + atRiskPts;
}
