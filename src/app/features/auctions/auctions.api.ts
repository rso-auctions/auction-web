import { httpResource } from '@angular/common/http';
import { Injectable, Signal } from '@angular/core';

export const PAGE_SIZE = 20;

export type AuctionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'CANCELLED';

/** How an ended auction turned out. */
export type AuctionOutcome = 'SOLD' | 'RESERVE_NOT_MET' | 'NO_BIDS';

/** auction-service: GET /auction/api/v1/auctions/{id}. */
export interface AuctionSummary {
  id: string;
  itemId: string;
  title: string;
  status: AuctionStatus;
  outcome: AuctionOutcome | null;
  /** Highest bid, or the starting price without bids; a JSON number. */
  currentPrice: number;
  /** ISO 4217 code. */
  currency: string;
  /** Planned end (ISO 8601); soft close may extend it. */
  endsAt: string;
}

/** auction-service: GET /auction/api/v1/auctions. */
export interface AuctionPage {
  items: AuctionSummary[];
  /** Zero-based. */
  page: number;
  size: number;
  totalCount: number;
  totalPages: number;
  hasNext: boolean;
}

/** catalog-service: GET /catalog/api/v1/categories. */
export interface Category {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

/**
 * Reads of the browsing pages. The paths are relative: the gateway routes them on the tenant's host and sets
 * X-Tenant-Id; ng serve does the same through proxy.conf.json.
 */
@Injectable({ providedIn: 'root' })
export class AuctionsApi {
  /** One page: active auctions first, then scheduled (soonest end first), then ended (latest end first). */
  auctions(page: Signal<number>) {
    return httpResource<AuctionPage>(() => ({
      url: '/auction/api/v1/auctions',
      params: { page: page(), size: PAGE_SIZE },
    }));
  }

  /** The latest auction of an item, a running or scheduled one before ended ones; no request without an item. */
  auctionOfItem(itemId: Signal<string | undefined>) {
    return httpResource<AuctionPage>(() => {
      const id = itemId();
      return id ? { url: '/auction/api/v1/auctions', params: { itemId: id, size: 1 } } : undefined;
    });
  }

  categories() {
    return httpResource<Category[]>(() => '/catalog/api/v1/categories', { defaultValue: [] });
  }
}
