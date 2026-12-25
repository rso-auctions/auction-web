import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable, Signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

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
  /** The price now, or the starting price without bids; a JSON number. */
  currentPrice: number;
  /** The lowest maximum the next bidder may name; null once the auction is over. */
  minimumNextBid: number | null;
  bidCount: number;
  /** Whether the price has reached the seller's hidden minimum; NONE: there is none. */
  reserve: 'NONE' | 'NOT_MET' | 'MET';
  /** ISO 4217 code. */
  currency: string;
  /** ISO 8601. */
  startsAt: string;
  /** Planned end (ISO 8601); soft close may extend it. */
  endsAt: string;
}

/** A bid in the public history: GET /auction/api/v1/auctions/{id}/bids, newest first. */
export interface BidView {
  /** The bidder's number in this auction; who it is stays hidden. */
  bidder: number;
  amount: number;
  /** The auction's price after this bid. */
  price: number;
  /** Whether the bid took (or kept) the lead. */
  leading: boolean;
  placedAt: string;
}

/** The signed-in user's bidding in one auction: GET /auction/api/v1/my-bids. */
export interface MyBid {
  auction: AuctionSummary;
  bidder: number;
  /** Hidden maximum, shown to nobody else. */
  maxAmount: number;
  leading: boolean;
  lastBidAt: string;
}

/** The house's rules a form needs before sending: GET /auction/api/v1/rules. They can change while the app is open. */
export interface AuctionRules {
  currency: string;
  /** ISO 8601 durations, for example PT1H. */
  minDuration: string;
  maxDuration: string;
  /** Whether the house accepts new auctions now. */
  schedulingEnabled: boolean;
}

/** auction-service: POST /auction/api/v1/auctions. */
export interface NewAuction {
  itemId: string;
  startingPrice: number;
  /** Hidden minimum for a sale; null: the highest bid always wins. */
  reservePrice: number | null;
  /** ISO 8601; how far from now is in the house's rules. */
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
  private readonly http = inject(HttpClient);

  /** One page: active auctions first, then scheduled (soonest end first), then ended (latest end first). */
  auctions(page: Signal<number>) {
    return httpResource<AuctionPage>(() => ({
      url: '/auction/api/v1/auctions',
      params: { page: page(), size: PAGE_SIZE },
    }));
  }

  auction(id: Signal<string>) {
    return httpResource<AuctionSummary>(
      () => `/auction/api/v1/auctions/${encodeURIComponent(id())}`,
    );
  }

  bids(id: Signal<string>) {
    return httpResource<BidView[]>(
      () => `/auction/api/v1/auctions/${encodeURIComponent(id())}/bids`,
    );
  }

  /** The user's bidding in one auction, as a list of one or none; no request while `enabled` is false. */
  myBid(auctionId: Signal<string>, enabled: Signal<boolean>) {
    return httpResource<MyBid[]>(() =>
      enabled()
        ? { url: '/auction/api/v1/my-bids', params: { auctionId: auctionId() } }
        : undefined,
    );
  }

  /** Every auction the user has bid on (at most 100), latest bid first; no request while `enabled` is false. */
  myBids(enabled: Signal<boolean>) {
    return httpResource<MyBid[]>(() => (enabled() ? '/auction/api/v1/my-bids' : undefined));
  }

  /** Bids up to `maxAmount`; the price rises only as far as needed. */
  bid(auctionId: string, maxAmount: number): Promise<unknown> {
    return firstValueFrom(
      this.http.post(`/auction/api/v1/auctions/${encodeURIComponent(auctionId)}/bids`, {
        maxAmount,
      }),
    );
  }

  rules() {
    return httpResource<AuctionRules>(() => '/auction/api/v1/rules');
  }

  /** Puts an approved item of the signed-in seller up for auction, starting now. */
  schedule(auction: NewAuction): Promise<AuctionSummary> {
    return firstValueFrom(this.http.post<AuctionSummary>('/auction/api/v1/auctions', auction));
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
