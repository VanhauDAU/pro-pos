import { describe, expect, it } from 'vitest';
import { isChristmasSeason } from '@contracts/pos-theme';

describe('Christmas POS season', () => {
  it('uses Vietnam time at both season boundaries', () => {
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 16, 59))).toBe(false);
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 17))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 16, 59))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 17))).toBe(false);
  });
});
