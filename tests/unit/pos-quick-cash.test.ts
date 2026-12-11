import { describe, expect, it } from 'vitest';

import { quickCashAmounts } from '@client/features/pos/quick-cash';

describe('quickCashAmounts', () => {
  it('offers round banknote amounts, including 500k and 1M', () => {
    expect(quickCashAmounts(350_000)).toEqual([350_000, 360_000, 400_000, 500_000, 1_000_000]);
  });

  it('starts with the exact amount and never goes below it', () => {
    const amounts = quickCashAmounts(127_500);
    expect(amounts[0]).toBe(127_500);
    expect(amounts.every((amount) => amount >= 127_500)).toBe(true);
    expect(amounts).toContain(500_000);
  });

  it('returns only the exact amount when it is already a round note', () => {
    expect(quickCashAmounts(1_000_000)).toEqual([1_000_000]);
  });
});
