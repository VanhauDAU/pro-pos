/**
 * POS themes chosen by the store owner.
 * - `default`: the normal POS look.
 * - `christmas_lite`: string lights + a light snowfall, no characters.
 * - `christmas`: lights, snowfall, pine tree, Santa and a reindeer sleigh on the bottom bar.
 * - `tet_lite`: hanging red lanterns + falling apricot / peach blossoms.
 * - `tet`: lanterns, blossoms, an apricot pot, bánh chưng & lì xì, and small fireworks.
 * A festive theme shows as soon as the owner saves it and switches itself off when its
 * (current or coming) season ends.
 */
/*
 * Plain constants on purpose: this module ships on the POS critical path, and importing zod
 * here pulls the whole library into the first load. The zod schema lives in ./store.
 */
export const POS_THEMES = ['default', 'christmas_lite', 'christmas', 'tet_lite', 'tet'] as const;
export type PosTheme = (typeof POS_THEMES)[number];
export type PosThemeOccasion = 'christmas' | 'tet';

const DAY_MS = 86_400_000;
/** Vietnam is UTC+7 all year: local midnight is 17:00 UTC of the previous day. */
const VN_OFFSET_MS = 7 * 3_600_000;

export function posThemeOccasion(theme: PosTheme | null | undefined): PosThemeOccasion | null {
  if (theme === 'christmas' || theme === 'christmas_lite') return 'christmas';
  if (theme === 'tet' || theme === 'tet_lite') return 'tet';
  return null;
}

export function isChristmasTheme(theme: PosTheme | null | undefined): boolean {
  return posThemeOccasion(theme) === 'christmas';
}

export function isTetTheme(theme: PosTheme | null | undefined): boolean {
  return posThemeOccasion(theme) === 'tet';
}

/** Full festive themes also re-skin the POS (primary colour, buttons, cards). */
export function posThemeSkin(theme: PosTheme | null | undefined): PosThemeOccasion | null {
  if (theme === 'christmas') return 'christmas';
  if (theme === 'tet') return 'tet';
  return null;
}

const SKIN_PRIMARY: Record<PosThemeOccasion, string> = {
  christmas: '#c62f37',
  tet: '#cf2e25',
};

export function posThemePrimaryColor(theme: PosTheme | null | undefined, fallback: string): string {
  const skin = posThemeSkin(theme);
  return skin ? SKIN_PRIMARY[skin] : fallback;
}

export function isFestiveTheme(theme: PosTheme | null | undefined): boolean {
  return posThemeOccasion(theme) !== null;
}

function vnMidnight(year: number, monthIndex: number, day: number) {
  return Date.UTC(year, monthIndex, day) - VN_OFFSET_MS;
}

function vnYear(now: number) {
  return new Date(now + VN_OFFSET_MS).getUTCFullYear();
}

/** Mùng 1 Tết (Gregorian, Vietnam time) for upcoming lunar years. */
const TET_NEW_YEAR_DAYS: Array<[number, number, number]> = [
  [2026, 1, 17],
  [2027, 1, 6],
  [2028, 0, 26],
  [2029, 1, 13],
  [2030, 1, 3],
  [2031, 0, 23],
  [2032, 1, 11],
  [2033, 0, 31],
  [2034, 1, 19],
  [2035, 1, 8],
];
/** Tết decorations run from 15 days before mùng 1 until the end of mùng 10. */
const TET_DAYS_BEFORE = 15;
const TET_DAYS_AFTER = 10;

type SeasonWindow = { start: number; end: number };

function christmasWindow(year: number): SeasonWindow {
  return { start: vnMidnight(year, 11, 1), end: vnMidnight(year, 11, 26) };
}

function tetWindows(): SeasonWindow[] {
  return TET_NEW_YEAR_DAYS.map(([year, month, day]) => {
    const newYear = vnMidnight(year, month, day);
    return { start: newYear - TET_DAYS_BEFORE * DAY_MS, end: newYear + TET_DAYS_AFTER * DAY_MS };
  });
}

function seasonWindows(occasion: PosThemeOccasion, now: number): SeasonWindow[] {
  if (occasion === 'tet') return tetWindows();
  const year = vnYear(now);
  return [christmasWindow(year), christmasWindow(year + 1)];
}

/** The current season window, or the next one if the season has not started yet. */
export function currentOrNextSeason(occasion: PosThemeOccasion, now: number): SeasonWindow | null {
  return seasonWindows(occasion, now).find((window) => now < window.end) ?? null;
}

export function isThemeSeason(occasion: PosThemeOccasion, now: number): boolean {
  const window = currentOrNextSeason(occasion, now);
  return window !== null && now >= window.start;
}

export function isChristmasSeason(now: number): boolean {
  return isThemeSeason('christmas', now);
}

/** When a festive theme picked now should switch itself off (end of its current/next season). */
export function nextPosThemeEnd(theme: PosTheme, now: number): number | null {
  const occasion = posThemeOccasion(theme);
  if (!occasion) return null;
  return currentOrNextSeason(occasion, now)?.end ?? null;
}

/**
 * The theme that should actually be shown now. A festive theme applies right after it is saved,
 * even before its season starts, until it expires at the end of that season.
 */
export function resolvePosTheme(
  theme: PosTheme | null | undefined,
  expiresAt: number | null | undefined,
  now: number,
): PosTheme {
  if (!theme || !isFestiveTheme(theme)) return 'default';
  return (expiresAt ?? 0) > now ? theme : 'default';
}
