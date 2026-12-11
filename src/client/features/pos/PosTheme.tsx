import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PosStaffContext } from '@contracts/pos';
import { isChristmasTheme, resolvePosTheme, type PosTheme } from '@contracts/pos-theme';
import { apiRequest } from '@client/lib/api';
import { MutedOutlined, SoundOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { FestiveScene } from './PosFestive';
import {
  festiveMusic,
  festiveTrackFor,
  useFestiveMusic,
  useFestiveMusicEnabled,
} from './festive-music';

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
  useFestiveMusic(theme);
  return <FestiveScene theme={theme} ground={ground} />;
}

/** Per-device on/off switch for the theme's soft background music. */
export function FestiveMusicToggle({ theme }: { theme: PosTheme }) {
  const enabled = useFestiveMusicEnabled();
  if (!festiveTrackFor(theme)) return null;
  const label = enabled ? 'Tắt nhạc nền' : 'Bật nhạc nền';
  return (
    <Tooltip title={label}>
      <button
        type="button"
        className={`staff-pos-music-btn${enabled ? ' is-on' : ''}`}
        aria-label={label}
        aria-pressed={enabled}
        onClick={() => festiveMusic.setEnabled(!enabled)}
      >
        {enabled ? <SoundOutlined /> : <MutedOutlined />}
        {enabled ? (
          <span className="staff-pos-music-btn__eq" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}
