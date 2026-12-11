import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PosStaffContext } from '@contracts/pos';
import { isChristmasTheme, resolvePosTheme, type PosTheme } from '@contracts/pos-theme';
import { apiRequest } from '@client/lib/api';
import { FestiveScene } from './PosFestive';

export function usePosTheme(context: PosStaffContext | undefined): PosTheme {
  const currentContext =
    useQuery({
      queryKey: ['pos-context'],
      queryFn: () => apiRequest<PosStaffContext>('/api/v1/pos/context'),
      initialData: context,
      refetchInterval: 60_000,
    }).data ?? context;
  const [now, setNow] = useState(Date.now);
  const theme = currentContext?.posTheme;
  const expiresAt = currentContext?.posThemeExpiresAt;
  useEffect(() => {
    if (!isChristmasTheme(theme) || !expiresAt) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(remaining + 20, 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [theme, expiresAt, now]);
  return resolvePosTheme(theme, expiresAt, now);
}

export function posThemeShellClass(theme: PosTheme) {
  return theme === 'default' ? '' : ` staff-pos-shell--festive staff-pos-shell--${theme}`;
}

/**
 * Decorative layer for the POS shell. `ground` puts the pine tree and Santa on top of the
 * bottom navigation bar; pages without that bar (order editor, payment…) get lights and snow only,
 * so nothing sits over their own action buttons.
 */
export function PosThemeOverlay({ theme, ground }: { theme: PosTheme; ground: boolean }) {
  return <FestiveScene theme={theme} ground={ground} />;
}
