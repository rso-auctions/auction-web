import { CurrencyPipe, DatePipe, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TENANT } from '../../core/tenant/tenant';
import { RouterLink } from '@angular/router';
import { Clock, formatRemainingInDays } from '../../core/time/clock';
import { AuctionsApi } from '../auctions/auctions.api';
import { Photo } from '../../shared/photo';
import { CatalogApi } from './catalog.api';
import { STATUS_LABELS } from './catalog-status';

/** One public item; while it is in an auction, also the auction's current price and time left. */
@Component({
  selector: 'app-item-page',
  imports: [CurrencyPipe, DatePipe, Photo, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="pt-8">
      <a
        routerLink="/katalog"
        (click)="back($event)"
        class="text-slate underline-offset-4 hover:text-ink hover:underline"
        >Nazaj na katalog</a
      >
    </p>

    @if (item.hasValue()) {
      @if (item.value(); as lot) {
        <article aria-labelledby="item-heading" class="pt-10 sm:pt-16">
          <p class="mb-4 text-slate">{{ lot.category.name }}</p>
          <h1 id="item-heading" class="type-wide max-w-3xl text-2xl sm:text-3xl">
            {{ lot.title }}
          </h1>

          @if (lot.photoUrl) {
            <app-photo [src]="lot.photoUrl" [alt]="lot.title" class="mt-8 h-72 sm:h-112" />
          }

          @if (auction(); as running) {
            <dl class="mt-8 flex flex-wrap gap-x-14 gap-y-6">
              <div>
                <dt class="mb-1 text-slate">Trenutna cena</dt>
                <dd class="type-figure text-2xl sm:text-3xl">
                  {{ running.currentPrice | currency: running.currency }}
                </dd>
              </div>
              <div>
                <dt class="mb-1 text-slate">Do konca dražbe</dt>
                <dd class="type-figure text-2xl sm:text-3xl">
                  <time [attr.datetime]="running.endsAt">{{
                    running.remaining ?? 'Zaključuje se'
                  }}</time>
                </dd>
                <dd class="mt-2 text-slate">
                  Konec
                  <time [attr.datetime]="running.endsAt">{{
                    running.endsAt | date: "EEEE, d. M. y 'ob' H.mm"
                  }}</time>
                </dd>
                @if (running.status === 'SCHEDULED') {
                  <dd class="text-slate">Dražba se še ni začela.</dd>
                }
              </div>
            </dl>
            <a [routerLink]="['/drazbe', running.id]" class="button button-primary mt-8">
              {{ running.status === 'ACTIVE' ? 'Licitiraj' : 'Odpri dražbo' }}
            </a>
          }

          <div
            class="mt-12 grid gap-x-16 gap-y-10 border-t border-rule pt-8 md:grid-cols-[1fr_16rem]"
          >
            <div class="max-w-prose text-lg">
              @if (lot.description) {
                <p class="whitespace-pre-line">{{ lot.description }}</p>
              } @else {
                <p class="text-slate">Prodajalec predmeta ni opisal.</p>
              }
            </div>
            <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 self-start">
              <dt class="text-slate">Stanje</dt>
              <dd
                [class.text-accent-ink]="lot.status === 'IN_AUCTION'"
                [class.font-semibold]="lot.status === 'IN_AUCTION'"
              >
                {{ labels[lot.status] }}
              </dd>
              <dt class="text-slate">Kategorija</dt>
              <dd>{{ lot.category.name }}</dd>
              @if (lot.approvedAt) {
                <dt class="text-slate">V katalogu od</dt>
                <dd>
                  <time [attr.datetime]="lot.approvedAt">{{
                    lot.approvedAt | date: 'd. M. y'
                  }}</time>
                </dd>
              }
            </dl>
          </div>
        </article>
      } @else {
        <section class="pt-16">
          <h1 class="type-wide text-2xl sm:text-3xl">Predmeta ni v katalogu</h1>
          <p class="mt-4 max-w-prose text-lg text-slate">
            Morda ga je prodajalec umaknil ali pa ga moderator še ni odobril.
          </p>
          <a routerLink="/katalog" class="button button-primary mt-8">Odpri katalog</a>
        </section>
      }
    } @else if (item.error()) {
      <div role="alert" class="mt-16 rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Predmeta ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za katalog se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="item.reload()">
          Poskusi znova
        </button>
      </div>
    } @else {
      <p class="py-16 text-slate">Nalagam predmet …</p>
    }
  `,
})
export default class ItemPage {
  /** Route parameter :id. */
  readonly id = input.required<string>();

  private readonly clock = inject(Clock);
  private readonly location = inject(Location);
  protected readonly labels = STATUS_LABELS;
  protected readonly item = inject(CatalogApi).item(this.id);
  /** Asked only for an item in an auction. */
  private readonly auctions = inject(AuctionsApi).auctionOfItem(
    computed(() => {
      const lot = this.item.hasValue() ? this.item.value() : null;
      return lot?.status === 'IN_AUCTION' ? lot.id : undefined;
    }),
  );

  constructor() {
    // The route's title is a generic "Predmet"; once the item is known, the tab shows its title.
    const title = inject(Title);
    const tenant = inject(TENANT);
    effect(() => {
      const lot = this.item.hasValue() ? this.item.value() : null;
      if (lot) {
        title.setTitle(`${lot.title} – ${tenant.name}`);
      }
    });
  }

  /** Coming from the catalog list, back returns to the same search and page; otherwise the link opens the catalog. */
  protected back(event: MouseEvent): void {
    if (
      (history.state as { fromCatalog?: boolean } | null)?.fromCatalog &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      this.location.back();
    }
  }

  /** The item's scheduled or running auction, if auction-service knows one; nothing if it is down. */
  protected readonly auction = computed(() => {
    const auction = this.auctions.hasValue() ? this.auctions.value().items[0] : undefined;
    if (auction?.status !== 'ACTIVE' && auction?.status !== 'SCHEDULED') {
      return null;
    }
    return {
      ...auction,
      remaining: formatRemainingInDays(Date.parse(auction.endsAt) - this.clock.now()),
    };
  });
}
