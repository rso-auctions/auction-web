import { httpResource } from '@angular/common/http';
import { Injectable } from '@angular/core';

/** auction-service: GET /auction/api/v1/auctions. */
export type AuctionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'CANCELLED';

export interface AuctionSummary {
  id: string;
  itemId: string;
  title: string;
  status: AuctionStatus;
  /** Highest bid, or the starting price without bids; a JSON number. */
  currentPrice: number;
  /** ISO 4217 code. */
  currency: string;
  /** Planned end (ISO 8601); soft close may extend it. */
  endsAt: string;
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
  /** All auctions of the tenant: active first, then scheduled, ended, cancelled; soonest end first. */
  auctions() {
    return httpResource<AuctionSummary[]>(() => '/auction/api/v1/auctions', { defaultValue: [] });
  }

  categories() {
    return httpResource<Category[]>(() => '/catalog/api/v1/categories', { defaultValue: [] });
  }
}
