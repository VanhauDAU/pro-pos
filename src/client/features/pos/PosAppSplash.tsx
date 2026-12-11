import { posThemeSkin } from '@contracts/pos-theme';
import { rememberedPosTheme } from './pos-skin';

const GREETING = {
  christmas: 'Giáng sinh an lành',
  tet: 'Chúc mừng năm mới',
} as const;

function PosIcon() {
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="20" height="14" rx="3" className="pos-app-splash__screen" />
      <path d="M7 8H17M7 11H13" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <path d="M6 17L4 21H20L18 17H6Z" className="pos-app-splash__stand" />
      <circle cx="12" cy="19" r="1" fill="#ffffff" />
    </svg>
  );
}

/** Noel: a pine tree with a gold star and a few baubles (the baubles twinkle). */
function ChristmasTreeIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="21" y="38" width="6" height="6" rx="1.5" fill="#8a5a3b" />
      <path d="M24 9 37 24h-6l8 9H9l8-9h-6z" fill="#1f7a4d" />
      <path d="M24 9 37 24h-6l8 9H24z" fill="#17643e" />
      <path d="M15 28.5c5 2.2 12 2.4 19-1" stroke="#f3d27a" strokeWidth="1.4" fill="none" />
      <g className="pos-app-splash__baubles">
        <circle cx="19" cy="22" r="1.9" fill="#c62f37" />
        <circle cx="28.5" cy="19.5" r="1.7" fill="#f3d27a" />
        <circle cx="30" cy="31" r="2" fill="#c62f37" />
        <circle cx="18" cy="32.5" r="1.8" fill="#f3d27a" />
      </g>
      <path
        d="m24 3 1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z"
        fill="#e8b23a"
      />
    </svg>
  );
}

/** Tết: a red lantern with gold caps and a tassel (it sways gently). */
function LanternIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <g className="pos-app-splash__lantern">
        <path d="M24 2v5" stroke="#b8860b" strokeWidth="1.6" />
        <rect x="17" y="7" width="14" height="4" rx="1.5" fill="#e3ac2f" />
        <ellipse cx="24" cy="23" rx="13" ry="12.5" fill="#cf2e25" />
        <path
          d="M24 10.5c-4.5 3.5-4.5 21.5 0 25M24 10.5c4.5 3.5 4.5 21.5 0 25M13.2 17h21.6M13.2 29h21.6"
          stroke="#94170f"
          strokeWidth="1.1"
          fill="none"
          opacity="0.55"
        />
        <ellipse cx="19" cy="18" rx="3" ry="4.5" fill="#fff" opacity="0.16" />
        <rect x="17" y="35" width="14" height="4" rx="1.5" fill="#e3ac2f" />
        <path d="M24 39v3" stroke="#b8860b" strokeWidth="1.6" />
        <path d="M21.5 42h5l-1 4h-3z" fill="#e3ac2f" />
      </g>
    </svg>
  );
}

export function PosAppSplash({ message = 'Đang khởi động Pro POS...' }: { message?: string }) {
  // The store's festive skin from the last visit; only POS routes ever set it.
  const skin = window.location.pathname.startsWith('/pos')
    ? posThemeSkin(rememberedPosTheme())
    : null;
  return (
    <div
      className={`pos-app-splash${skin ? ` pos-app-splash--${skin}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="pos-app-splash__content">
        <div className="pos-app-splash__logo-wrap">
          <div className="pos-app-splash__pulse-ring" />
          <div className="pos-app-splash__pulse-ring pos-app-splash__pulse-ring--outer" />
          <div className="pos-app-splash__icon">
            {skin === 'christmas' ? (
              <ChristmasTreeIcon />
            ) : skin === 'tet' ? (
              <LanternIcon />
            ) : (
              <PosIcon />
            )}
          </div>
        </div>
        <div className="pos-app-splash__brand">PRO POS</div>
        <div className="pos-app-splash__progress">
          <div className="pos-app-splash__progress-bar" />
        </div>
        <div className="pos-app-splash__message">{message}</div>
        {skin ? <div className="pos-app-splash__greeting">{GREETING[skin]}</div> : null}
      </div>
    </div>
  );
}
