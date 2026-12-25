import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Auth } from '../../core/auth/auth';
import { parseAmount } from '../../core/money/amount';
import { AuctionsApi, AuctionSummary, MyBid } from './auctions.api';

/**
 * Where the user stands in the auction. 'none': has not bid; 'checking': a newer bid arrived and the answer about the
 * user is on its way; 'unknown': that answer failed.
 */
export type Position = 'none' | 'leading' | 'behind' | 'checking' | 'unknown';

/** Bidding on a running auction: how the user stands, and the form for a (higher) maximum. */
@Component({
  selector: 'app-bid-panel',
  imports: [CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="status">
      @switch (position()) {
        @case ('leading') {
          <p class="mb-1 font-semibold text-accent-ink">Vodite</p>
          <p class="mb-5 text-slate">
            Vaš najvišji znesek je {{ mine()?.maxAmount | currency: auction().currency }}. Drugi ga
            ne vidijo.
          </p>
        }
        @case ('behind') {
          <p class="mb-1 font-semibold text-soon">Vodi nekdo drug</p>
          <p class="mb-5 text-slate">
            Vaš najvišji znesek je bil {{ mine()?.maxAmount | currency: auction().currency }}.
          </p>
        }
        @case ('checking') {
          <p class="mb-5 text-slate">Preverjam, ali še vodite …</p>
        }
        @case ('unknown') {
          <p class="mb-5 text-soon">Vašega položaja trenutno ni mogoče prebrati. Poskušam znova.</p>
        }
      }
    </div>

    @switch (auth.status()) {
      @case ('signed-in') {
        @if (canBid()) {
          <form (submit)="submit($event)" novalidate>
            <label for="max-amount" class="mb-1 block font-semibold">
              {{
                position() === 'leading'
                  ? 'Zvišajte svoj najvišji znesek'
                  : 'Največ, kar ste pripravljeni plačati'
              }}
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <input
                id="max-amount"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                class="type-figure h-12 w-44 rounded-lg border border-rule bg-paper px-3 text-xl"
                [value]="text()"
                (input)="edit($any($event.target).value)"
                [attr.aria-invalid]="error() !== null"
                aria-describedby="bid-help bid-error"
              />
              <button
                type="submit"
                class="button button-primary h-12"
                [disabled]="sending() || !open()"
              >
                @if (!open()) {
                  Dražba se zaključuje
                } @else if (amount(); as value) {
                  Ponudi do {{ value | currency: auction().currency }}
                } @else {
                  Ponudi
                }
              </button>
            </div>
            <p id="bid-error" role="alert" class="mt-2 text-danger">{{ error() }}</p>
            <p id="bid-help" class="mt-2 max-w-prose text-sm text-slate">
              Vnesite {{ position() === 'leading' ? 'več kot' : 'vsaj' }}
              {{ lowest() | currency: auction().currency }}. Cena zraste samo toliko, kolikor je
              treba, da vodite. Ponudba je zavezujoča.
            </p>
          </form>
        } @else if (!auth.wrongTenant()) {
          <p class="text-slate">Vaš račun nima pravice licitiranja. Dodeli jo skrbnik hiše.</p>
        }
      }
      @case ('signed-out') {
        <p class="mb-3 text-slate">Za licitiranje se prijavite.</p>
        <button type="button" class="button button-primary" (click)="auth.signIn()">
          Prijava in licitiranje
        </button>
      }
      @case ('unavailable') {
        <p class="text-slate">Prijava trenutno ni mogoča, zato tudi licitiranje ne.</p>
      }
    }
  `,
})
export class BidPanel {
  readonly auction = input.required<AuctionSummary>();
  /** The user's bidding so far; null without any. */
  readonly mine = input<MyBid | null>(null);
  readonly position = input<Position>('none');
  /** Whether bids are accepted now; false in the moment between the end and its result. */
  readonly open = input(true);
  /** A bid was answered, accepted or not: the auction and the user's position may have changed. */
  readonly placed = output<void>();

  protected readonly auth = inject(Auth);
  private readonly api = inject(AuctionsApi);

  protected readonly text = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly sending = signal(false);

  protected readonly amount = computed(() => parseAmount(this.text()));
  protected readonly canBid = computed(
    () => this.auth.hasRole('bidder') && !this.auth.wrongTenant(),
  );
  /** Leaders must go above their own maximum, everyone else at least to the next step. */
  protected readonly lowest = computed(() => {
    const mine = this.mine();
    return mine && this.position() === 'leading'
      ? mine.maxAmount
      : (this.auction().minimumNextBid ?? 0);
  });

  protected edit(text: string): void {
    this.text.set(text);
    this.error.set(null);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.sending() || !this.open()) {
      return;
    }
    const amount = this.amount();
    if (amount === null) {
      this.error.set('Vnesite znesek, na primer 1.250 ali 1.250,50.');
      return;
    }
    if (this.position() === 'leading' ? amount <= this.lowest() : amount < this.lowest()) {
      this.error.set('Znesek je prenizek.');
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.api.bid(this.auction().id, amount);
      this.text.set('');
      this.placed.emit();
    } catch (error) {
      this.error.set(describe(error));
      // The usual reason is that the auction has moved on; show where it is now.
      this.placed.emit();
    } finally {
      this.sending.set(false);
    }
  }
}

function describe(error: unknown): string {
  const response = error instanceof HttpErrorResponse ? error : null;
  switch ((response?.error as { code?: string } | null)?.code) {
    case 'BID_TOO_LOW':
      return 'Znesek je prenizek. Preverite trenutno ceno in svoj najvišji znesek.';
    case 'AUCTION_NOT_ACTIVE':
      return 'Dražba trenutno ne sprejema ponudb.';
    case 'OWN_AUCTION':
      return 'Na svoji dražbi ne morete licitirati.';
    case 'BID_CONFLICT':
      return 'Ponudb je bilo preveč naenkrat, zato vaša ni sprejeta. Poskusite znova.';
  }
  switch (response?.status) {
    case 400:
      return 'Tega zneska ni mogoče sprejeti. Preverite, ali je pravilen.';
    case 403:
      return 'Vaš račun na tej dražbi ne more licitirati.';
    case 404:
      return 'Te dražbe ni več.';
    case 401:
      return 'Prijava je potekla. Prijavite se znova in ponovite ponudbo.';
    case 429:
      return 'Preveč ponudb v kratkem času. Počakajte minuto.';
    default:
      return 'Ne vemo, ali je ponudba prispela. Preverite svoj položaj zgoraj, nato poskusite znova.';
  }
}
