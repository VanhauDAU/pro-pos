import type { PosTheme } from '@contracts/pos-theme';
import { FestiveScene } from './PosFestive';
import { useFestiveTapSound } from './festive-tap-sound';
import './pos-theme-skin.generated.css';
import './pos-theme-skins.css';

/*
 * Everything a festive theme adds to the POS, in one lazily loaded chunk: decorations, the full
 * skin stylesheets, and the tap sound. Stores on the default theme never
 * download it, and festive ones get it right after the POS is already on screen.
 */

export default function FestiveLayer({ theme, ground }: { theme: PosTheme; ground: boolean }) {
  useFestiveTapSound(theme);
  return <FestiveScene theme={theme} ground={ground} />;
}
