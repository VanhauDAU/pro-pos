import { describe, expect, it } from 'vitest';
import {
  isChristmasSeason,
  nextChristmasThemeEnd,
  posThemeSchema,
  resolvePosTheme,
} from '@contracts/pos-theme';

describe('Christmas POS season', () => {
  it('uses Vietnam time at both season boundaries', () => {
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 16, 59))).toBe(false);
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 17))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 16, 59))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 17))).toBe(false);
  });

  it('accepts every theme the owner can pick', () => {
    expect(posThemeSchema.options).toEqual(['default', 'christmas_lite', 'christmas']);
  });

  it('shows a Christmas theme only while unexpired and in season', () => {
    const inSeason = Date.UTC(2026, 11, 11, 5);
    const end = nextChristmasThemeEnd(inSeason);
    expect(end).toBe(Date.UTC(2026, 11, 25, 17));
    expect(resolvePosTheme('christmas', end, inSeason)).toBe('christmas');
    expect(resolvePosTheme('christmas_lite', end, inSeason)).toBe('christmas_lite');
    expect(resolvePosTheme('christmas', inSeason - 1, inSeason)).toBe('default');
    expect(resolvePosTheme('christmas', null, inSeason)).toBe('default');
    expect(resolvePosTheme('default', end, inSeason)).toBe('default');
    const july = Date.UTC(2027, 6, 1);
    expect(nextChristmasThemeEnd(july)).toBe(Date.UTC(2027, 11, 25, 17));
    expect(resolvePosTheme('christmas', nextChristmasThemeEnd(july), july)).toBe('default');
  });

  it('rolls over to next year after the season ends', () => {
    expect(nextChristmasThemeEnd(Date.UTC(2026, 11, 25, 17))).toBe(Date.UTC(2027, 11, 25, 17));
  });
});
