import { z } from 'zod';

/**
 * POS themes chosen by the store owner.
 * - `default`: the normal POS look.
 * - `christmas_lite`: string lights + a light snowfall, no characters.
 * - `christmas`: string lights, snowfall, a pine tree and a small Santa on the bottom bar.
 */
export const posThemeSchema = z.enum(['default', 'christmas_lite', 'christmas']);
export type PosTheme = z.infer<typeof posThemeSchema>;

export function isChristmasTheme(theme: PosTheme | null | undefined): boolean {
  return theme === 'christmas' || theme === 'christmas_lite';
}

export function isChristmasSeason(now: number): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  return month === 12 && day <= 25;
}

/** The theme that should actually be shown now, after expiry and the season window. */
export function resolvePosTheme(
  theme: PosTheme | null | undefined,
  expiresAt: number | null | undefined,
  now: number,
): PosTheme {
  if (!theme || !isChristmasTheme(theme)) return 'default';
  return (expiresAt ?? 0) > now && isChristmasSeason(now) ? theme : 'default';
}

/** 00:00 on 26/12 (Vietnam time) of the coming Christmas. */
export function nextChristmasThemeEnd(now: number): number {
  const year = Number(
    new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(now),
  );
  const thisYearEnd = Date.UTC(year, 11, 25, 17);
  return now < thisYearEnd ? thisYearEnd : Date.UTC(year + 1, 11, 25, 17);
}
