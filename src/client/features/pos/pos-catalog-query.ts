import { queryOptions } from '@tanstack/react-query';

import { posThumbnailUrl } from '@contracts/media';
import { apiRequest } from '@client/lib/api';

export interface CatalogVariant {
  id: string;
  name: string;
  salePriceVnd: number | null;
  promptPrice: 0 | 1;
  mediaId?: string | null;
}

export interface CatalogProduct {
  productId: string;
  productName: string;
  productType: 'QUANTITY' | 'WEIGHT';
  avatarType: 'COLOR' | 'IMAGE';
  avatarColor: string | null;
  mediaId: string | null;
  categoryId: string | null;
  categoryName: string | null;
  unitName: string | null;
  isPopular: boolean;
  variants: CatalogVariant[];
}

export const posCatalogQueryOptions = queryOptions({
  queryKey: ['pos-catalog'],
  queryFn: ({ signal }) => apiRequest<CatalogProduct[]>('/api/v1/pos/catalog', { signal }),
  staleTime: 15 * 60_000,
  refetchOnMount: false,
});

export function isPosOrderEditorPath(pathname: string) {
  return /^\/pos\/orders\/[^/]+\/?$/u.test(pathname);
}

export const DESKTOP_PRIORITY_PRODUCT_IMAGES = 8;
export const MOBILE_PRIORITY_PRODUCT_IMAGES = 6;

// Start fetching while the order screen's JS and styles are still loading.
// Keep the normal authenticated HTTP cache and use the same URL as the picker.
export function warmPickerImages(products: CatalogProduct[], search: string, idle = false) {
  const mobile = window.innerWidth <= 900;
  const params = new URLSearchParams(search);
  if (idle) {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (document.hidden || connection?.saveData || connection?.effectiveType?.includes('2g'))
      return;
  }
  if (
    !idle &&
    mobile &&
    params.get('view') !== 'products' &&
    params.get('quick') !== '1' &&
    params.get('quickOrder') !== '1'
  )
    return;
  const limit = mobile ? MOBILE_PRIORITY_PRODUCT_IMAGES : DESKTOP_PRIORITY_PRODUCT_IMAGES;
  for (const product of products.slice(0, limit)) {
    if (product.avatarType !== 'IMAGE' || !product.mediaId) continue;
    const image = new Image();
    image.fetchPriority = idle ? 'low' : 'high';
    image.src = posThumbnailUrl(product.mediaId);
  }
}
