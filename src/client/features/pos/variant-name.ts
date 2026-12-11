/**
 * Whether a variant name is worth showing next to the product name. Kept out of
 * StaffPosPortalPage so small modules (the QR order modal) can use it without pulling in the
 * whole order screen.
 */
export function isCustomVariantName(name: string | null | undefined): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase();
  return (
    normalized !== '' &&
    normalized !== 'mặc định' &&
    normalized !== 'giá mặc định' &&
    normalized !== 'default' &&
    normalized !== 'giá thường'
  );
}
