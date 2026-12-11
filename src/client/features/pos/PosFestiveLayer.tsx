import type { PosTheme } from '@contracts/pos-theme';
import { FestiveScene } from './PosFestive';
import {
  festiveTapSound,
  useFestiveTapSound,
  useFestiveTapSoundEnabled,
} from './festive-tap-sound';
import './pos-theme-skin.generated.css';
import './pos-theme-skins.css';

/*
 * Everything a festive theme adds to the POS, in one lazily loaded chunk: decorations, the full
 * skin stylesheets, the tap sound and its header switch. Stores on the default theme never
 * download it, and festive ones get it right after the POS is already on screen.
 */

export default function FestiveLayer({ theme, ground }: { theme: PosTheme; ground: boolean }) {
  useFestiveTapSound(theme);
  return <FestiveScene theme={theme} ground={ground} />;
}

const SoundOnIcon = (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" />
    <path
      d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const SoundOffIcon = (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" />
    <path d="m16 9.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** Per-device on/off switch for the festive tap sound. */
export function FestiveTapToggle() {
  const enabled = useFestiveTapSoundEnabled();
  const label = enabled ? 'Tắt âm thanh khi bấm' : 'Bật âm thanh khi bấm';
  return (
    <button
      type="button"
      className={`staff-pos-music-btn${enabled ? ' is-on' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={enabled}
      onClick={() => festiveTapSound.setEnabled(!enabled)}
    >
      {enabled ? SoundOnIcon : SoundOffIcon}
    </button>
  );
}
