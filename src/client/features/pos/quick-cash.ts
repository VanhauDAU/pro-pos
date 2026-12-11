/** Vietnamese banknotes a cashier actually receives. */
const QUICK_CASH_DENOMINATIONS = [10_000, 20_000, 50_000, 100_000, 200_000, 500_000] as const;

/**
 * Exact amount, then the smallest amounts a customer can hand over in round notes: the total
 * rounded up to each banknote, plus 1 000 000 for large bills. 350k → 350k, 360k, 400k, 500k, 1M.
 */
export function quickCashAmounts(totalVnd: number) {
  const amounts = new Set<number>([totalVnd]);
  for (const denomination of [...QUICK_CASH_DENOMINATIONS, 1_000_000]) {
    amounts.add(Math.ceil(totalVnd / denomination) * denomination);
  }
  return [...amounts]
    .filter((amount) => amount >= totalVnd)
    .toSorted((a, b) => a - b)
    .slice(0, 6);
}
