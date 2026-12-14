import { queryOptions } from '@tanstack/react-query';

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
