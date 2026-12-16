import { CurrencyPipe, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Clock, formatRemaining, formatRemainingInDays } from '../../core/time/clock';
import { TENANT } from '../../core/tenant/tenant';
import { AuctionStatus, AuctionsApi, AuctionSummary } from './auctions.api';

/** Below this, a running auction is "ending soon" and its countdown turns amber. */
const ENDING_SOON_MS = 60 * 60_000;

const STATUS_LABELS: Record<AuctionStatus, string> = {
  ACTIVE: 'V teku',
  SCHEDULED: 'Načrtovana',
  ENDED: 'Končana',
  CANCELLED: 'Preklicana',
};

interface AuctionRow extends AuctionSummary {
  statusLabel: string;
  remaining: string | null;
  /** The same in days ("3 dni 4 h"), for the featured auction. */
  remainingInDays: string | null;
  endingSoon: boolean;
}

@Component({
  selector: 'app-auctions-page',
  imports: [CurrencyPipe, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="lot-heading" class="pt-12 pb-14 sm:pt-20 sm:pb-20">
      @if (featured(); as lot) {
        <div class="rounded-2xl border border-rule bg-surface p-6 sm:p-10">
          <p class="mb-3 text-slate">Se konča najprej</p>
          <h1 id="lot-heading" class="type-wide max-w-3xl text-3xl sm:text-4xl">
            <a
              [routerLink]="['/katalog', lot.itemId]"
              class="hover:underline hover:decoration-accent-ink"
              >{{ lot.title }}</a
            >
          </h1>
          <dl class="mt-8 flex flex-wrap gap-x-14 gap-y-6">
            <div>
              <dt class="mb-1 text-slate">Trenutna cena</dt>
              <dd class="type-figure text-3xl sm:text-4xl">
                {{ lot.currentPrice | currency: lot.currency }}
              </dd>
            </div>
            <div>
              <dt class="mb-1 text-slate">Do konca dražbe</dt>
              <dd class="type-figure text-3xl sm:text-4xl" [class.text-soon]="lot.endingSoon">
                <time [attr.datetime]="lot.endsAt">{{ lot.remainingInDays }}</time>
              </dd>
              <dd class="mt-2 text-slate">
                Konec
                <time [attr.datetime]="lot.endsAt">{{
                  lot.endsAt | date: "EEEE, d. M. y 'ob' H.mm"
                }}</time>
              </dd>
            </div>
          </dl>
          <a [routerLink]="['/katalog', lot.itemId]" class="button button-primary mt-8">Odpri dražbo</a>
        </div>
      } @else {
        <h1 id="lot-heading" class="type-wide text-5xl sm:text-7xl">{{ tenant.name }}</h1>
        @if (rows().length > 0) {
          <p class="mt-6 max-w-xl text-lg text-slate">
            Trenutno ni nobene dražbe v teku. Ko se katera začne, jo boste videli tukaj.
          </p>
        }
      }
    </section>

    @if (categoryNames(); as names) {
      <p class="mb-12 max-w-2xl text-lg">
        <span class="text-slate">{{ names.lead }}</span> {{ names.list }}.
      </p>
    }

    <section aria-labelledby="all-heading">
      <h2 id="all-heading" class="type-wide mb-4 text-2xl">Vse dražbe</h2>

      @if (auctions.isLoading()) {
        <p class="py-8 text-slate">Nalagam dražbe …</p>
      } @else if (auctions.error()) {
        <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
          <p class="font-semibold text-danger">Dražb ni bilo mogoče naložiti.</p>
          <p class="mt-1 text-slate">
            Storitev za dražbe se ne odziva. Poskusite znova čez minuto.
          </p>
          <button type="button" class="button button-quiet mt-4" (click)="auctions.reload()">
            Poskusi znova
          </button>
        </div>
      } @else if (rows().length === 0) {
        <p class="py-8 text-slate">
          Ta dražbena hiša še nima nobene dražbe. Prodajalci jih bodo dodali, ko bodo njihovi oglasi
          odobreni.
        </p>
      } @else {
        <ol class="divide-y divide-rule border-y border-rule">
          @for (row of rows(); track row.id) {
            <li
              class="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_8rem_10rem_8rem]"
            >
              <a
                [routerLink]="['/katalog', row.itemId]"
                class="font-semibold underline-offset-4 hover:underline hover:decoration-accent-ink"
                >{{ row.title }}</a
              >
              <span
                class="order-3 text-sm sm:order-none"
                [class.text-accent-ink]="row.status === 'ACTIVE'"
                [class.text-slate]="row.status !== 'ACTIVE'"
              >
                {{ row.statusLabel }}
              </span>
              <span class="type-figure text-right text-xl">
                {{ row.currentPrice | currency: row.currency }}
              </span>
              <span
                class="order-4 text-right text-sm sm:order-none sm:text-base"
                [class.text-soon]="row.endingSoon"
                [class.text-slate]="!row.endingSoon"
              >
                @if (row.status === 'ACTIVE' && row.remaining) {
                  <span class="sr-only">Do konca </span>
                  <time class="type-figure" [attr.datetime]="row.endsAt">{{ row.remaining }}</time>
                } @else if (row.status === 'ACTIVE') {
                  <!-- The end has passed; the auction closes once auction-service settles it. -->
                  <time [attr.datetime]="row.endsAt">Zaključuje se</time>
                } @else {
                  <time [attr.datetime]="row.endsAt">{{ row.endsAt | date: 'd. M. y' }}</time>
                }
              </span>
            </li>
          }
        </ol>
      }
    </section>
  `,
})
export default class AuctionsPage {
  protected readonly tenant = inject(TENANT);
  private readonly clock = inject(Clock);
  private readonly api = inject(AuctionsApi);

  protected readonly auctions = this.api.auctions();
  private readonly categories = this.api.categories();

  protected readonly rows = computed<AuctionRow[]>(() => {
    const now = this.clock.now();
    // value() throws while the resource is in an error state.
    const auctions = this.auctions.hasValue() ? this.auctions.value() : [];
    return auctions.map((auction) => {
      const left = Date.parse(auction.endsAt) - now;
      return {
        ...auction,
        statusLabel: STATUS_LABELS[auction.status] ?? auction.status,
        remaining: auction.status === 'ACTIVE' ? formatRemaining(left) : null,
        remainingInDays: auction.status === 'ACTIVE' ? formatRemainingInDays(left) : null,
        endingSoon: auction.status === 'ACTIVE' && left > 0 && left < ENDING_SOON_MS,
      };
    });
  });

  /**
   * The running auction that ends first (the list comes sorted with running auctions first, soonest end first). One
   * whose end has passed is left out: it is closing, not ending soon.
   */
  protected readonly featured = computed(
    () => this.rows().find((row) => row.status === 'ACTIVE' && row.remaining !== null) ?? null,
  );

  /** "Dražimo v kategorijah Vozila, Elektronika in Umetnine"; nothing if catalog-service has none or is down. */
  protected readonly categoryNames = computed(() => {
    const names = this.categories.hasValue() ? this.categories.value().map((c) => c.name) : [];
    if (names.length === 0) {
      return null;
    }
    if (names.length === 1) {
      return { lead: 'Dražimo v kategoriji', list: names[0] };
    }
    return {
      lead: 'Dražimo v kategorijah',
      list: `${names.slice(0, -1).join(', ')} in ${names.at(-1)}`,
    };
  });
}
