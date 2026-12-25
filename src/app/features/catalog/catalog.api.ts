import { httpResource } from '@angular/common/http';
import { Injectable, Signal } from '@angular/core';

/** catalog-service GraphQL: statuses of the public catalog. */
export type CatalogStatus = 'APPROVED' | 'IN_AUCTION' | 'SOLD';

export interface CatalogCategory {
  id: string;
  code: string;
  name: string;
}

export interface CatalogItem {
  id: string;
  title: string;
  description: string | null;
  category: Pick<CatalogCategory, 'code' | 'name'>;
  status: CatalogStatus;
  /** 400 and 1600 pixels; null without a photo. */
  thumbnailUrl: string | null;
  photoUrl: string | null;
  /** ISO 8601. */
  approvedAt: string | null;
}

export interface CatalogPage {
  items: CatalogItem[];
  page: number;
  size: number;
  totalCount: number;
  totalPages: number;
  hasNext: boolean;
}

export interface CatalogFilter {
  categoryCode: string | null;
  search: string | null;
  /** Empty: the catalog's default (approved and in auction). */
  statuses: CatalogStatus[];
  page: number;
}

export const PAGE_SIZE = 20;

const ITEM_FIELDS =
  'id title description category { code name } status thumbnailUrl photoUrl approvedAt';

const ITEMS_QUERY = `query Items($categoryCode: String, $search: String, $statuses: [PublicItemStatus!], $page: Int, $size: Int) {
  items(categoryCode: $categoryCode, search: $search, statuses: $statuses, page: $page, size: $size) {
    items { ${ITEM_FIELDS} } page size totalCount totalPages hasNext
  }
}`;

const ITEM_QUERY = `query Item($id: ID!) { item(id: $id) { ${ITEM_FIELDS} } }`;

const CATEGORIES_QUERY = '{ categories { id code name } }';

interface GraphQlResponse<T> {
  data?: T | null;
  errors?: { message: string; extensions?: { code?: string } }[];
}

/** GraphQL answers errors with status 200; this turns them into a failed resource. */
export class GraphQlError extends Error {
  constructor(
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

function dataOf<T>(raw: unknown): T {
  const response = raw as GraphQlResponse<T>;
  const error = response.errors?.[0];
  if (error || !response.data) {
    throw new GraphQlError(error?.extensions?.code, error?.message ?? 'Empty GraphQL response');
  }
  return response.data;
}

/**
 * The public catalog of the tenant, over catalog-service's GraphQL endpoint (browsing only; writing is REST). The
 * path is relative: the gateway sets the tenant from the host, ng serve through proxy.conf.json.
 */
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private static readonly URL = '/catalog/graphql';

  items(filter: Signal<CatalogFilter>) {
    return httpResource(
      () => {
        const { categoryCode, search, statuses, page } = filter();
        return {
          url: CatalogApi.URL,
          method: 'POST',
          body: {
            query: ITEMS_QUERY,
            variables: {
              categoryCode,
              search,
              statuses: statuses.length > 0 ? statuses : null,
              page,
              size: PAGE_SIZE,
            },
          },
        };
      },
      { parse: (raw) => dataOf<{ items: CatalogPage }>(raw).items },
    );
  }

  /** The item, or null if it is not public (or does not exist); no request while the id is unknown. */
  item(id: Signal<string | undefined>) {
    return httpResource(
      () =>
        id()
          ? {
              url: CatalogApi.URL,
              method: 'POST',
              body: { query: ITEM_QUERY, variables: { id: id() } },
            }
          : undefined,
      { parse: (raw) => dataOf<{ item: CatalogItem | null }>(raw).item },
    );
  }

  categories() {
    return httpResource(
      () => ({ url: CatalogApi.URL, method: 'POST', body: { query: CATEGORIES_QUERY } }),
      {
        parse: (raw) => dataOf<{ categories: CatalogCategory[] }>(raw).categories,
        defaultValue: [],
      },
    );
  }
}
