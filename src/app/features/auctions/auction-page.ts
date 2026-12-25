import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnDestroy,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { TENANT } from '../../core/tenant/tenant';
import { Clock, formatRemainingInDays } from '../../core/time/clock';
import { CatalogApi } from '../catalog/catalog.api';
import { AuctionsApi, AuctionStatus, AuctionSummary } from './auctions.api';
import { BidPanel, Position } from './bid-panel';
import { watchAuction } from './live-auction';
import { Photo } from '../../shared/photo';

const ENDING_SOON_MS = 60 * 60_000;
/** Before asking again for the user's own bids after a failure. */
const RETRY_MS = 5000;

/** One auction, live: price and time left, bidding, the history of bids and the item's description. */
@Component({
  selector: 'app-auction-page',
  imports: [BidPanel, CurrencyPipe, DatePipe, Photo, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="pt-8">
      <a routerLink="/" class="text-slate underline-offset-4 hover:text-ink hover:underline"
        >Vse dražbe</a
      >
    </p>

    @if (auction(); as lot) {
      <article aria-labelledby="auction-heading" class="pt-8 sm:pt-12">
        <h1 id="auction-heading" class="type-wide max-w-3xl text-2xl sm:text-3xl">
          {{ lot.title }}
        </h1>

        <!-- With a photo, it stands beside the price and the bidding, so that both are seen at once. -->
        <div class="mt-8 grid items-start gap-8" [class.md:grid-cols-2]="photoUrl()">
          @if (photoUrl()) {
            <app-photo [src]="photoUrl()" [alt]="lot.title" class="h-72 md:h-112" />
          }
          <div class="rounded-2xl border border-rule bg-surface p-6 sm:p-10">
            @if (phase() !== 'over' && live.connection() === 'lost') {
              <p role="status" class="mb-6 text-soon">
                Povezava v živo je prekinjena. Cena je morda zastarela, povezujem se znova.
              </p>
            }
            <div class="grid gap-x-16 gap-y-10" [class.md:grid-cols-2]="!photoUrl()">
              <dl class="flex flex-col gap-y-6">
                <div>
                  <dt class="mb-1 text-slate">{{ priceLabel() }}</dt>
                  <dd class="type-figure text-3xl sm:text-4xl" aria-live="polite">
                    <!-- A new element for every price, so the highlight plays when it changes. -->
                    @for (price of [lot.currentPrice]; track price) {
                      <span class="price">{{ price | currency: lot.currency }}</span>
                    }
                  </dd>
                  <dd class="mt-2 text-slate">
                    {{ bidCountText(lot.bidCount) }}
                    @if (lot.reserve === 'NOT_MET') {
                      <span class="block">Najnižja cena prodajalca še ni dosežena.</span>
                    } @else if (lot.reserve === 'MET') {
                      <span class="block">Najnižja cena prodajalca je dosežena.</span>
                    }
                  </dd>
                </div>
                <div>
                  @switch (phase()) {
                    @case ('scheduled') {
                      <dt class="mb-1 text-slate">Do začetka dražbe</dt>
                      <dd class="type-figure text-2xl">
                        <time [attr.datetime]="lot.startsAt">{{ untilStart() }}</time>
                      </dd>
                      <dd class="mt-2 text-slate">
                        Začetek {{ lot.startsAt | date: "EEEE, d. M. y 'ob' H.mm" }}
                      </dd>
                    }
                    @case ('running') {
                      <dt class="mb-1 text-slate">Do konca dražbe</dt>
                      <dd class="type-figure text-2xl" [class.text-soon]="endingSoon()">
                        <time [attr.datetime]="lot.endsAt">{{ untilEnd() }}</time>
                      </dd>
                      <dd class="mt-2 text-slate">
                        Konec {{ lot.endsAt | date: "EEEE, d. M. y 'ob' H.mm" }}
                        @if (endingSoon()) {
                          <span class="block">Ponudba tik pred koncem dražbo podaljša.</span>
                        }
                      </dd>
                    }
                    @case ('closing') {
                      <dt class="mb-1 text-slate">Do konca dražbe</dt>
                      <dd class="type-figure text-2xl">Zaključuje se</dd>
                    }
                    @default {
                      <dt class="mb-1 text-slate">Končano</dt>
                      <dd>{{ lot.endsAt | date: "EEEE, d. M. y 'ob' H.mm" }}</dd>
                    }
                  }
                </div>
              </dl>

              <div>
                @if (phase() === 'scheduled') {
                  <p class="text-slate">Licitirate lahko, ko se dražba začne.</p>
                } @else if (phase() !== 'over') {
                  <!-- Also while closing: the answer to a last-second bid must still be seen. -->
                  <app-bid-panel
                    [auction]="lot"
                    [open]="phase() === 'running'"
                    [mine]="mine()"
                    [position]="position()"
                    (placed)="refresh()"
                  />
                } @else {
                  <div role="status">
                    <p class="text-xl font-semibold">{{ outcomeText() }}</p>
                    @if (position() === 'checking') {
                      <p class="mt-2 text-slate">Preverjam, kako ste se odrezali …</p>
                    } @else if (position() === 'unknown') {
                      <p class="mt-2 text-slate">
                        Vaših ponudb trenutno ni mogoče prebrati. Poskušam znova.
                      </p>
                    } @else if (mine(); as my) {
                      <p class="mt-2 text-slate">
                        @if (lot.outcome === 'SOLD' && my.leading) {
                          Dražbo ste dobili. Predmet je vaš za
                          {{ lot.currentPrice | currency: lot.currency }}.
                        } @else if (lot.outcome === 'SOLD') {
                          Dobil jo je nekdo drug. Vaš najvišji znesek je bil
                          {{ my.maxAmount | currency: lot.currency }}.
                        } @else {
                          Vaš najvišji znesek je bil {{ my.maxAmount | currency: lot.currency }}.
                        }
                      </p>
                    }
                  </div>
                }
              </div>
            </div>
          </div>
        </div>

        <div class="mt-12 grid gap-x-16 gap-y-12 md:grid-cols-2">
          <section aria-labelledby="bids-heading">
            <h2 id="bids-heading" class="type-wide mb-4 text-xl">Ponudbe</h2>
            @if (bids.error()) {
              <p class="text-slate">Zgodovine ponudb trenutno ni mogoče naložiti.</p>
            } @else if (bids.hasValue()) {
              @if (bids.value().length === 0) {
                <p class="text-slate">Ponudb še ni.</p>
              } @else {
                <ol class="divide-y divide-rule border-y border-rule">
                  @for (bid of bids.value(); track bid.placedAt + bid.bidder) {
                    <li class="grid grid-cols-[1fr_auto] items-baseline gap-x-6 py-3">
                      <span>
                        @if (bid.bidder === mine()?.bidder) {
                          <span class="font-semibold">Vi</span>
                        } @else {
                          Licitator {{ bid.bidder }}
                        }
                      </span>
                      <span class="type-figure text-right text-lg">{{
                        bid.amount | currency: lot.currency
                      }}</span>
                      <time class="text-sm text-slate" [attr.datetime]="bid.placedAt">{{
                        bid.placedAt | date: "d. M. 'ob' H.mm.ss"
                      }}</time>
                      <span class="text-right text-sm text-slate">{{
                        bid.leading ? 'prevzame vodstvo' : 'premalo za vodstvo'
                      }}</span>
                    </li>
                  }
                </ol>
              }
            } @else {
              <p class="text-slate">Nalagam ponudbe …</p>
            }
          </section>

          @if (item.hasValue() && item.value(); as described) {
            <section aria-labelledby="item-heading">
              <h2 id="item-heading" class="type-wide mb-4 text-xl">O predmetu</h2>
              <p class="mb-3 text-slate">{{ described.category.name }}</p>
              <p class="max-w-prose whitespace-pre-line text-lg">
                {{ described.description || 'Prodajalec predmeta ni opisal.' }}
              </p>
            </section>
          }
        </div>
      </article>
    } @else if (notFound()) {
      <section class="pt-16">
        <h1 class="type-wide text-2xl sm:text-3xl">Te dražbe ni</h1>
        <p class="mt-4 max-w-prose text-lg text-slate">Povezava je morda nepopolna.</p>
        <a routerLink="/" class="button button-primary mt-8">Vse dražbe</a>
      </section>
    } @else if (loaded.error()) {
      <div role="alert" class="mt-16 rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Dražbe ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za dražbe se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="loaded.reload()">
          Poskusi znova
        </button>
      </div>
    } @else {
      <p class="py-16 text-slate">Nalagam dražbo …</p>
    }
  `,
  styles: `
    .price {
      animation: price-changed 1.6s ease-out;
    }
    @keyframes price-changed {
      from {
        color: var(--accent-ink);
      }
    }
  `,
})
export default class AuctionPage implements OnDestroy {
  /** Route parameter :id. */
  readonly id = input.required<string>();

  private readonly clock = inject(Clock);
  private readonly auth = inject(Auth);
  private readonly api = inject(AuctionsApi);

  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly loaded = this.api.auction(this.id);
  protected readonly notFound = computed(
    () => (this.loaded.error() as HttpErrorResponse | undefined)?.status === 404,
  );
  protected readonly live = watchAuction(this.id, this.notFound);
  protected readonly bids = this.api.bids(this.id);
  private readonly myBids = this.api.myBid(this.id, this.auth.mayBid);

  protected readonly mine = computed(() =>
    this.myBids.hasValue() ? (this.myBids.value()[0] ?? null) : null,
  );

  /** From whichever source is ahead: the live stream, the first load, or the answer after the user's own bid. */
  protected readonly auction = computed(() =>
    newest([
      this.live.auction(),
      this.loaded.hasValue() ? this.loaded.value() : undefined,
      this.mine()?.auction,
    ]),
  );

  /**
   * Where the user stands. A bid of someone else reaches the page before the answer about the user's own position, so
   * until that answer is as new as the auction on screen, the page must not claim that they lead or have won.
   */
  protected readonly position = computed<Position>(() => {
    if (this.myBids.error()) {
      return 'unknown';
    }
    const mine = this.mine();
    if (!mine) {
      return 'none';
    }
    if (mine.auction.bidCount !== this.auction()?.bidCount) {
      return 'checking';
    }
    return mine.leading ? 'leading' : 'behind';
  });

  protected readonly item = inject(CatalogApi).item(computed(() => this.auction()?.itemId));
  protected readonly photoUrl = computed(() =>
    this.item.hasValue() ? (this.item.value()?.photoUrl ?? null) : null,
  );

  private readonly msToEnd = computed(
    () => Date.parse(this.auction()?.endsAt ?? '') - this.clock.now(),
  );
  private readonly msToStart = computed(
    () => Date.parse(this.auction()?.startsAt ?? '') - this.clock.now(),
  );

  /** By the clock, as the service judges bids; the status in the data follows a second later. */
  protected readonly phase = computed<'scheduled' | 'running' | 'closing' | 'over'>(() => {
    const status = this.auction()?.status;
    if (status === 'ENDED' || status === 'CANCELLED') {
      return 'over';
    }
    if (this.msToStart() > 0) {
      return 'scheduled';
    }
    return this.msToEnd() > 0 ? 'running' : 'closing';
  });
  protected readonly untilStart = computed(() => formatRemainingInDays(this.msToStart()));
  protected readonly untilEnd = computed(() => formatRemainingInDays(this.msToEnd()));
  protected readonly endingSoon = computed(() => this.msToEnd() < ENDING_SOON_MS);

  protected readonly priceLabel = computed(() => {
    const auction = this.auction();
    if (auction?.bidCount === 0) {
      return 'Izklicna cena';
    }
    return auction?.outcome === 'SOLD' ? 'Prodano za' : 'Trenutna cena';
  });

  protected readonly outcomeText = computed(() => {
    const auction = this.auction();
    switch (auction?.outcome) {
      case 'SOLD':
        return 'Predmet je prodan.';
      case 'RESERVE_NOT_MET':
        return 'Predmet ni prodan, ker ponudbe niso dosegle najnižje cene prodajalca.';
      case 'NO_BIDS':
        return 'Predmet ni prodan, ker ni bilo ponudb.';
      default:
        return auction?.status === 'CANCELLED' ? 'Dražba je preklicana.' : 'Dražba je končana.';
    }
  });

  constructor() {
    // The position matters too much to stay unknown until the next bid.
    effect(() => {
      if (this.myBids.error()) {
        clearTimeout(this.refreshTimer);
        this.refreshTimer = setTimeout(() => this.refresh(), RETRY_MS);
      }
    });

    const title = inject(Title);
    const tenant = inject(TENANT);
    effect(() => {
      const auction = this.auction();
      if (auction) {
        title.setTitle(`${auction.title} – ${tenant.name}`);
      }
    });

    // A visible bid changes the history, and may have taken the lead from the user.
    let seen: string | undefined;
    effect(() => {
      const auction = this.auction();
      if (!auction) {
        return;
      }
      const state = `${auction.id} ${auction.bidCount} ${auction.status}`;
      if (seen !== undefined && seen !== state) {
        untracked(() => this.refresh());
      }
      seen = state;
    });
  }

  /** Asks for the history and the user's position again; after a request that is under way, not instead of it. */
  protected refresh(): void {
    clearTimeout(this.refreshTimer);
    if (this.bids.isLoading() || this.myBids.isLoading()) {
      this.refreshTimer = setTimeout(() => this.refresh(), 300);
      return;
    }
    this.bids.reload();
    this.myBids.reload();
  }

  ngOnDestroy(): void {
    clearTimeout(this.refreshTimer);
  }

  /** "1 ponudba", "2 ponudbi", "3 ponudbe", "5 ponudb". */
  protected bidCountText(count: number): string {
    if (count === 0) {
      return 'Brez ponudb';
    }
    const lastTwo = count % 100;
    const noun =
      lastTwo === 1
        ? 'ponudba'
        : lastTwo === 2
          ? 'ponudbi'
          : lastTwo === 3 || lastTwo === 4
            ? 'ponudbe'
            : 'ponudb';
    return `${count} ${noun}`;
  }
}

const STATUS_ORDER: Record<AuctionStatus, number> = {
  SCHEDULED: 0,
  ACTIVE: 1,
  ENDED: 2,
  CANCELLED: 2,
};

/** The most recent of several states of one auction: status and number of visible bids only ever go up. */
export function newest(states: (AuctionSummary | undefined)[]): AuctionSummary | undefined {
  return states.reduce((best, state) => {
    if (!state || !best) {
      return best ?? state;
    }
    const byStatus = STATUS_ORDER[state.status] - STATUS_ORDER[best.status];
    return byStatus > 0 || (byStatus === 0 && state.bidCount > best.bidCount) ? state : best;
  }, undefined);
}
