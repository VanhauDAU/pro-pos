import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PosStaffContext } from '@contracts/pos';
import { isChristmasSeason } from '@contracts/pos-theme';
import { apiRequest } from '@client/lib/api';
import './pos-theme.css';

export function usePosTheme(context: PosStaffContext | undefined) {
  const currentContext =
    useQuery({
      queryKey: ['pos-context'],
      queryFn: () => apiRequest<PosStaffContext>('/api/v1/pos/context'),
      initialData: context,
      refetchInterval: 60_000,
    }).data ?? context;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (currentContext?.posTheme !== 'christmas' || !currentContext.posThemeExpiresAt) return;
    const remaining = currentContext.posThemeExpiresAt - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(remaining + 20, 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [currentContext?.posTheme, currentContext?.posThemeExpiresAt, now]);
  return currentContext?.posTheme === 'christmas' &&
    (currentContext.posThemeExpiresAt ?? 0) > now &&
    isChristmasSeason(now)
    ? 'christmas'
    : 'default';
}

const flakes = Array.from({ length: 28 }, (_, index) => index);

export function PosThemeOverlay({ theme }: { theme: 'default' | 'christmas' }) {
  if (theme !== 'christmas') return null;
  return (
    <div className="pos-christmas-snow" aria-hidden="true">
      {flakes.map((index) => (
        <span
          key={index}
          style={{
            left: `${(index * 37.7) % 100}%`,
            animationDelay: `${-((index * 1.37) % 17)}s`,
            animationDuration: `${10 + (index % 6) * 2}s`,
            fontSize: `${8 + (index % 4) * 3}px`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}
