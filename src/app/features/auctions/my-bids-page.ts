import { CurrencyPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { Clock, formatRemaining } from '../../core/time/clock';
import { AuctionsApi, MyBid } from './auctions.api';

/** How often the page asks again; the price of every auction live, over streams, is for the auction's own page. */
const REFRESH_MS = 15_000;
/** auction-service settles an auction about a second after its end. */
const SETTLED_MS = 2500;

interface BidRow extends MyBid {
  position: string;
  /** Good news (leading, won), worth acting on (outbid), or neither. */
  tone: 'good' | 'act' | 'plain';
  remaining: string | null;
}

@Component({
  selector: 'app-my-bids-page',
  imports: [CurrencyPipe, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="type-wide pt-12 pb-8 text-2xl sm:pt-16 sm:text-3xl">Moje ponudbe</h1>

    <!-- The session can end while the page is open: that says nothing about what the account may do. -->
    @if (auth.status() === 'signed-out') {
      <p class="max-w-xl text-slate">Niste več prijavljeni. Za ogled svojih ponudb se prijavite.</p>
      <button type="button" class="button button-primary mt-6" (click)="auth.signIn()">
        Prijava
      </button>
    } @else if (auth.status() === 'unavailable') {
      <p class="max-w-xl text-slate">
        Prijava trenutno ni mogoča, zato vaših ponudb ne moremo prikazati. Poskusite znova čez
        minuto.
      </p>
    } @else if (auth.status() === 'signed-in' && !auth.mayBid()) {
      <p class="max-w-xl text-slate">
        Vaš račun na tej dražbeni hiši ne more licitirati, zato ponudb tukaj ni.
      </p>
    } @else if (failed() && !bids()) {
      <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Vaših ponudb ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za dražbe se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="reload()">
          Poskusi znova
        </button>
      </div>
    } @else if (!bids()) {
      <p class="py-8 text-slate">Nalagam vaše ponudbe …</p>
    } @else if (bids()?.length === 0) {
      <p class="max-w-xl text-slate">
        Licitirali še niste. Ko boste oddali prvo ponudbo, boste tukaj videli, kje vodite.
      </p>
      <a routerLink="/" class="button button-primary mt-6">Poglej dražbe</a>
    } @else {
      @if (failed()) {
        <p role="status" class="mb-6 text-soon">
          Osveževanje trenutno ne deluje. Podatki so morda zastareli, poskušam znova.
        </p>
      }
      <p class="sr-only" role="status">{{ summary() }}</p>
      @for (group of groups(); track group.heading) {
        <section class="mb-12" [attr.aria-labelledby]="group.id">
          <h2 [id]="group.id" class="type-wide mb-4 text-xl">{{ group.heading }}</h2>
          <ul class="divide-y divide-rule border-y border-rule">
            @for (row of group.rows; track row.auction.id) {
              <li
                class="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-4 lg:grid-cols-[1fr_12rem_8rem_11rem_8rem]"
              >
                <a
                  [routerLink]="['/drazbe', row.auction.id]"
                  class="font-semibold underline-offset-4 hover:underline hover:decoration-accent-ink"
                  >{{ row.auction.title }}</a
                >
                <span
                  class="order-3 lg:order-none"
                  [class.text-accent-ink]="row.tone === 'good'"
                  [class.text-soon]="row.tone === 'act'"
                  [class.text-slate]="row.tone === 'plain'"
                  >{{ row.position }}</span
                >
                <span class="type-figure text-right text-lg">
                  <span class="sr-only">Cena </span
                  >{{ row.auction.currentPrice | currency: row.auction.currency }}
                </span>
                <span class="order-5 col-span-2 text-sm text-slate lg:order-none lg:col-span-1">
                  Vaš najvišji znesek je {{ row.maxAmount | currency: row.auction.currency }}
                </span>
                <span class="order-4 text-right text-slate lg:order-none">
                  @if (row.auction.status !== 'ACTIVE') {
                    <time [attr.datetime]="row.auction.endsAt">{{
                      row.auction.endsAt | date: 'd. M. y'
                    }}</time>
                  } @else if (row.remaining) {
                    <span class="sr-only">Do konca </span>
                    <time class="type-figure" [attr.datetime]="row.auction.endsAt">{{
                      row.remaining
                    }}</time>
                  } @else {
                    Zaključuje se
                  }
                </span>
              </li>
            }
          </ul>
        </section>
      }
    }
  `,
})
export default class MyBidsPage {
  protected readonly auth = inject(Auth);
  private readonly clock = inject(Clock);
  private readonly resource = inject(AuctionsApi).myBids(this.auth.mayBid);

  /** The last good answer: a refresh that is running or has failed must not empty the page. */
  protected readonly bids = linkedSignal<MyBid[] | undefined, MyBid[] | undefined>({
    source: () => (this.resource.hasValue() ? this.resource.value() : undefined),
    computation: (now, previous) => now ?? previous?.value,
  });
  /** Also while the next attempt runs, so the message does not blink. */
  protected readonly failed = linkedSignal<{ error: boolean; loading: boolean }, boolean>({
    source: () => ({
      error: this.resource.error() !== undefined,
      loading: this.resource.isLoading(),
    }),
    computation: (now, previous) => now.error || (now.loading && (previous?.value ?? false)),
  });

  protected readonly groups = computed(() => {
    const now = this.clock.now();
    const rows = (this.bids() ?? []).map((bid) => toRow(bid, now));
    const running = rows
      .filter((row) => row.auction.status === 'ACTIVE')
      .sort((a, b) => Date.parse(a.auction.endsAt) - Date.parse(b.auction.endsAt));
    const over = rows.filter((row) => row.auction.status !== 'ACTIVE');
    return [
      { id: 'v-teku', heading: 'V teku', rows: running },
      { id: 'koncane', heading: 'Končane', rows: over },
    ].filter((group) => group.rows.length > 0);
  });

  /** Read out when it changes: who watches the page by ear must also learn that somebody outbid them. */
  protected readonly summary = computed(() => {
    const running = (this.bids() ?? []).filter((bid) => bid.auction.status === 'ACTIVE');
    const leading = running.filter((bid) => bid.leading).length;
    return running.length === 0
      ? ''
      : `Dražbe v teku, kjer vodite: ${leading}. Kjer vodi nekdo drug: ${running.length - leading}.`;
  });

  /** Running auctions whose end has passed: their result, or a later end after a last bid, is about to be known. */
  private readonly closing = computed(
    () =>
      (this.bids() ?? []).filter(
        ({ auction }) =>
          auction.status === 'ACTIVE' && Date.parse(auction.endsAt) <= this.clock.now(),
      ).length,
  );

  constructor() {
    const timer = setInterval(() => this.refresh(), REFRESH_MS);
    // Asked only while somebody looks, so what is on screen after coming back may be long out of date.
    const onVisible = () => this.refresh();
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });

    effect((onCleanup) => {
      if (this.closing() > 0) {
        const settled = setTimeout(() => this.refresh(), SETTLED_MS);
        onCleanup(() => clearTimeout(settled));
      }
    });
  }

  private refresh(): void {
    // Ended auctions do not change any more.
    const mayChange = this.failed() || this.bids()?.some((bid) => bid.auction.status === 'ACTIVE');
    if (mayChange && !document.hidden && !this.auth.isIdle()) {
      this.reload();
    }
  }

  protected reload(): void {
    this.resource.reload();
  }
}

function toRow(bid: MyBid, now: number): BidRow {
  const { status, outcome, reserve, endsAt } = bid.auction;
  const row = (position: string, tone: BidRow['tone'], remaining: string | null = null) => ({
    ...bid,
    position,
    tone,
    remaining,
  });
  if (status === 'ACTIVE') {
    const remaining = formatRemaining(Date.parse(endsAt) - now);
    if (!bid.leading) {
      // Once the time is up, there is nothing left to do about it.
      return row('Vodi nekdo drug', remaining ? 'act' : 'plain', remaining);
    }
    return reserve === 'NOT_MET'
      ? row('Vodite, a najnižja cena prodajalca še ni dosežena', 'act', remaining)
      : row('Vodite', 'good', remaining);
  }
  if (status === 'CANCELLED') {
    return row('Preklicana', 'plain');
  }
  if (outcome === 'SOLD') {
    return bid.leading ? row('Dobili ste', 'good') : row('Dobil je nekdo drug', 'plain');
  }
  return row('Neprodano', 'plain');
}
