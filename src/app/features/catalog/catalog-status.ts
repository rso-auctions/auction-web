import { CatalogStatus } from './catalog.api';

/** How the catalog names the statuses; the filter and the item page use the same words. */
export const STATUS_LABELS: Record<CatalogStatus, string> = {
  APPROVED: 'Na voljo',
  IN_AUCTION: 'V dražbi',
  SOLD: 'Prodano',
};
