import { isFestiveTheme, POS_THEMES, type PosTheme } from '@contracts/pos-theme';

/*
 * Counted per skin: moving between POS screens mounts the next shell before the previous one
 * cleans up, so a plain set/delete would strip the attribute from the screen being shown.
 */
const skinClaims = new Map<string, number>();

export function claimPosSkin(skin: string) {
  const html = document.documentElement;
  skinClaims.set(skin, (skinClaims.get(skin) ?? 0) + 1);
  html.dataset['posSkin'] = skin;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (skinClaims.get(skin) ?? 1) - 1;
    if (left > 0) {
      skinClaims.set(skin, left);
      return;
    }
    skinClaims.delete(skin);
    if (html.dataset['posSkin'] !== skin) return;
    // Another skin may still be claimed (theme switched mid-session): keep that one.
    const other = [...skinClaims.keys()][0];
    if (other) html.dataset['posSkin'] = other;
    else delete html.dataset['posSkin'];
  };
}

const LAST_THEME_KEY = 'pos-last-theme';

/**
 * Remembers the store's festive theme on this device, so the next app start can show a matching
 * splash screen and fetch the festive layer in parallel with the POS itself.
 */
export function rememberPosTheme(theme: PosTheme) {
  try {
    if (isFestiveTheme(theme)) window.localStorage.setItem(LAST_THEME_KEY, theme);
    else window.localStorage.removeItem(LAST_THEME_KEY);
  } catch {
    // Storage unavailable: the splash simply stays neutral.
  }
}

export function rememberedPosTheme(): PosTheme {
  try {
    const theme = window.localStorage.getItem(LAST_THEME_KEY);
    return (POS_THEMES as readonly string[]).includes(theme ?? '')
      ? (theme as PosTheme)
      : 'default';
  } catch {
    return 'default';
  }
}
