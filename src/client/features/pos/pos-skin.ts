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
