import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PosStaffContext } from '@contracts/pos';
import { isFestiveTheme, posThemeSkin, resolvePosTheme, type PosTheme } from '@contracts/pos-theme';
import { apiRequest } from '@client/lib/api';
import { claimPosSkin, rememberPosTheme } from './pos-skin';

// Festive decorations, skin stylesheets and tap sound load on demand, off the critical path.
const loadFestiveLayer = () => import('./PosFestiveLayer');
const FestiveLayer = lazy(loadFestiveLayer);
const FestiveTapToggle = lazy(() =>
  loadFestiveLayer().then((module) => ({ default: module.FestiveTapToggle })),
);

export function usePosTheme(context: PosStaffContext | undefined): PosTheme {
  const currentContext =
    useQuery({
      queryKey: ['pos-context'],
      queryFn: () => apiRequest<PosStaffContext>('/api/v1/pos/context'),
      initialData: context,
      refetchInterval: 60_000,
    }).data ?? context;
  const [, setTick] = useState(0);
  const theme = currentContext?.posTheme;
  const expiresAt = currentContext?.posThemeExpiresAt;
  useEffect(() => {
    if (!isFestiveTheme(theme) || !expiresAt) return;
    // Re-check every minute (season start) and exactly at expiry (season end).
    const interval = window.setInterval(() => setTick((tick) => tick + 1), 60_000);
    const remaining = expiresAt - Date.now();
    const timer =
      remaining > 0
        ? window.setTimeout(
            () => setTick((tick) => tick + 1),
            Math.min(remaining + 20, 2_147_483_647),
          )
        : 0;
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [theme, expiresAt]);
  return resolvePosTheme(theme, expiresAt, Date.now());
}

export function posThemeShellClass(theme: PosTheme) {
  return theme === 'default' ? '' : ` staff-pos-shell--festive staff-pos-shell--${theme}`;
}

/**
 * Decorative layer for the POS shell. `ground` puts the pine tree and Santa on top of the
 * bottom navigation bar; pages without that bar (order editor, payment…) get lights and snow only,
 * so nothing sits over their own action buttons.
 */
/** Full festive themes re-skin the whole document (portals included) via <html data-pos-skin>. */
function usePosSkin(theme: PosTheme) {
  const skin = posThemeSkin(theme);
  useEffect(() => (skin ? claimPosSkin(skin) : undefined), [skin]);
}

export function PosThemeOverlay({ theme, ground }: { theme: PosTheme; ground: boolean }) {
  usePosSkin(theme);
  useEffect(() => rememberPosTheme(theme), [theme]);
  if (!isFestiveTheme(theme)) return null;
  return (
    <Suspense fallback={null}>
      <FestiveLayer theme={theme} ground={ground} />
    </Suspense>
  );
}

/** Per-device on/off switch for the festive tap sound. */
export function FestiveMusicToggle({ theme }: { theme: PosTheme }) {
  if (!isFestiveTheme(theme)) return null;
  return (
    <Suspense fallback={null}>
      <FestiveTapToggle />
    </Suspense>
  );
}
