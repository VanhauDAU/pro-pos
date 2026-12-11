import { describe, expect, it } from 'vitest';
import {
  isChristmasSeason,
  isThemeSeason,
  nextPosThemeEnd,
  resolvePosTheme,
} from '@contracts/pos-theme';
import { posThemeSchema } from '@contracts/store';

// Vietnam midnight of a calendar date, as a UTC timestamp.
const vn = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day) - 7 * 3_600_000;

describe('POS theme seasons', () => {
  it('uses Vietnam time at both Christmas boundaries', () => {
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 16, 59))).toBe(false);
    expect(isChristmasSeason(Date.UTC(2026, 10, 30, 17))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 16, 59))).toBe(true);
    expect(isChristmasSeason(Date.UTC(2026, 11, 25, 17))).toBe(false);
  });

  it('accepts every theme the owner can pick', () => {
    expect(posThemeSchema.options).toEqual([
      'default',
      'christmas_lite',
      'christmas',
      'tet_lite',
      'tet',
    ]);
  });

  it('shows a Christmas theme until it expires', () => {
    const inSeason = Date.UTC(2026, 11, 11, 5);
    const end = nextPosThemeEnd('christmas', inSeason)!;
    expect(end).toBe(vn(2026, 12, 26));
    expect(resolvePosTheme('christmas', end, inSeason)).toBe('christmas');
    expect(resolvePosTheme('christmas_lite', end, inSeason)).toBe('christmas_lite');
    expect(resolvePosTheme('christmas', inSeason - 1, inSeason)).toBe('default');
    expect(resolvePosTheme('christmas', null, inSeason)).toBe('default');
    expect(resolvePosTheme('default', end, inSeason)).toBe('default');
    const july = Date.UTC(2027, 6, 1);
    expect(nextPosThemeEnd('christmas', july)).toBe(vn(2027, 12, 26));
    // Picked out of season: shows right away until the end of the coming season.
    expect(resolvePosTheme('christmas', nextPosThemeEnd('christmas', july), july)).toBe(
      'christmas',
    );
    expect(nextPosThemeEnd('christmas', vn(2026, 12, 26))).toBe(vn(2027, 12, 26));
    expect(nextPosThemeEnd('default', july)).toBeNull();
  });

  it('runs Tết from 15 days before mùng 1 to the end of mùng 10 (Vietnam time)', () => {
    // Tết Đinh Mùi: mùng 1 = 06/02/2027.
    expect(isThemeSeason('tet', vn(2027, 1, 22) - 1)).toBe(false);
    expect(isThemeSeason('tet', vn(2027, 1, 22))).toBe(true);
    expect(isThemeSeason('tet', vn(2027, 2, 16) - 1)).toBe(true);
    expect(isThemeSeason('tet', vn(2027, 2, 16))).toBe(false);
    // Tết Mậu Thân: mùng 1 = 26/01/2028.
    expect(isThemeSeason('tet', vn(2028, 1, 26))).toBe(true);
  });

  it('shows a Tết theme picked in December right away, until the end of the coming Tết', () => {
    const december = vn(2026, 12, 11);
    const end = nextPosThemeEnd('tet', december)!;
    expect(end).toBe(vn(2027, 2, 16));
    expect(resolvePosTheme('tet', end, december)).toBe('tet');
    expect(resolvePosTheme('tet_lite', end, december)).toBe('tet_lite');
    expect(resolvePosTheme('tet', end, vn(2027, 2, 6))).toBe('tet');
    expect(resolvePosTheme('tet_lite', end, vn(2027, 2, 6))).toBe('tet_lite');
    expect(resolvePosTheme('tet', end, end)).toBe('default');
    expect(nextPosThemeEnd('tet', vn(2027, 3, 1))).toBe(vn(2028, 2, 5));
  });
});
