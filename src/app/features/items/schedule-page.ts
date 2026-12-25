import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { parseAmount } from '../../core/money/amount';
import { AccessNotice } from '../../shared/access-notice';
import { AuctionsApi } from '../auctions/auctions.api';
import { ItemLoadError } from './item-load-error';
import { ItemsApi } from './items.api';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** Puts one approved item up for auction, starting now. */
@Component({
  selector: 'app-schedule-page',
  imports: [AccessNotice, CurrencyPipe, ItemLoadError, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="pt-8">
      <a
        routerLink="/moji-predmeti"
        class="text-slate underline-offset-4 hover:text-ink hover:underline"
        >Nazaj na moje predmete</a
      >
    </p>
    <h1 class="type-wide pt-8 pb-2 text-2xl sm:text-3xl">Nova dražba</h1>

    @if (!auth.maySell()) {
      <app-access-notice refusal="Vaš račun na tej dražbeni hiši ne more prodajati." />
    } @else if (item.error()) {
      <div class="pt-6">
        <app-item-load-error [error]="item.error()" (retry)="item.reload()" />
      </div>
    } @else if (item.hasValue() && !rulesPending()) {
      <p class="pb-8 text-lg text-slate">{{ item.value().title }}</p>
      @if (item.value().status !== 'APPROVED') {
        <p class="max-w-xl text-slate">
          Dražbo lahko razpišete samo za odobren predmet, ki še ni v dražbi.
        </p>
      } @else if (rules()?.schedulingEnabled === false) {
        <p class="max-w-xl text-slate">
          Dražbena hiša trenutno ne sprejema novih dražb. Poskusite pozneje.
        </p>
      } @else {
        <form class="grid max-w-xl gap-6" (submit)="schedule($event, end.value)" novalidate>
          <div>
            <label for="starting-price" class="mb-1 block font-semibold">Izklicna cena (€)</label>
            <input
              id="starting-price"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              class="type-figure h-12 w-44 rounded-lg border border-rule bg-surface px-3 text-xl"
              [value]="startingPrice()"
              (input)="startingPrice.set($any($event.target).value)"
              required
              [attr.aria-invalid]="problem()?.field === 'startingPrice'"
              aria-describedby="schedule-error"
            />
          </div>
          <div>
            <label for="reserve-price" class="mb-1 block font-semibold"
              >Najnižja prodajna cena (€), ni obvezna</label
            >
            <input
              id="reserve-price"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              class="type-figure h-12 w-44 rounded-lg border border-rule bg-surface px-3 text-xl"
              [value]="reservePrice()"
              (input)="reservePrice.set($any($event.target).value)"
              [attr.aria-invalid]="problem()?.field === 'reservePrice'"
              aria-describedby="reserve-help schedule-error"
            />
            <p id="reserve-help" class="mt-1 text-sm text-slate">
              Kupci je ne vidijo, izvedo le, ali je že dosežena. Pod njo predmeta ne prodate.
            </p>
          </div>
          <div>
            <label for="ends-at" class="mb-1 block font-semibold">Konec dražbe</label>
            <input
              #end
              id="ends-at"
              type="datetime-local"
              class="h-12 rounded-lg border border-rule bg-surface px-3"
              [value]="proposedEnd()"
              required
              [attr.aria-invalid]="problem()?.field === 'endsAt'"
              aria-describedby="ends-help schedule-error"
            />
            <p id="ends-help" class="mt-1 text-sm text-slate">
              @if (limits(); as text) {
                Dražba lahko traja {{ text }}.
              }
              Ponudba tik pred koncem dražbo podaljša.
            </p>
          </div>
          <p id="schedule-error" role="alert" class="text-danger empty:hidden">
            {{ problem()?.text }}
          </p>
          <div>
            <button type="submit" class="button button-primary" [disabled]="busy()">
              @if (price(); as value) {
                Začni dražbo pri {{ value | currency: rules()?.currency }}
              } @else {
                Začni dražbo
              }
            </button>
            <p class="mt-2 text-sm text-slate">Dražba se začne takoj in je ni mogoče preklicati.</p>
          </div>
        </form>
      }
    } @else {
      <p class="pt-6 text-slate">Nalagam predmet …</p>
    }
  `,
})
export default class SchedulePage {
  /** Route parameter :id. */
  readonly id = input.required<string>();

  protected readonly auth = inject(Auth);
  private readonly auctions = inject(AuctionsApi);
  private readonly router = inject(Router);
  protected readonly item = inject(ItemsApi).item(
    computed(() => (this.auth.maySell() ? this.id() : undefined)),
  );

  private readonly rulesResource = this.auctions.rules();
  /** Undefined when they could not be read: then auction-service alone decides what is allowed. */
  protected readonly rules = computed(() =>
    this.rulesResource.hasValue() ? this.rulesResource.value() : undefined,
  );
  protected readonly rulesPending = computed(() => !this.rules() && this.rulesResource.isLoading());
  private readonly minDuration = computed(() => toMillis(this.rules()?.minDuration));
  private readonly maxDuration = computed(() => toMillis(this.rules()?.maxDuration));
  protected readonly limits = computed(() => {
    const min = this.minDuration();
    const max = this.maxDuration();
    return min && max ? `od ${describeDuration(min)} do ${describeDuration(max)}` : null;
  });

  protected readonly startingPrice = signal('');
  protected readonly reservePrice = signal('');
  protected readonly price = computed(() => parseAmount(this.startingPrice()));
  /** A week, or as long as the house allows. */
  protected readonly proposedEnd = computed(() =>
    toLocalInput(new Date(Date.now() + Math.min(WEEK_MS, this.maxDuration() ?? WEEK_MS))),
  );
  protected readonly problem = signal<Problem | null>(null);
  protected readonly busy = signal(false);

  protected async schedule(event: Event, end: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    const startingPrice = this.price();
    if (startingPrice === null || startingPrice < 1) {
      this.fail('startingPrice', 'Vnesite izklicno ceno, vsaj 1 €, na primer 1.250.');
      return;
    }
    const reserveText = this.reservePrice().trim();
    const reservePrice = reserveText ? parseAmount(reserveText) : null;
    if (reserveText && reservePrice === null) {
      this.fail(
        'reservePrice',
        'Najnižje prodajne cene ni mogoče prebrati. Vnesite jo kot 1.250 ali 1.250,50.',
      );
      return;
    }
    if (reservePrice !== null && reservePrice < startingPrice) {
      this.fail(
        'reservePrice',
        'Najnižja prodajna cena mora biti vsaj tolikšna kot izklicna, sicer jo pustite prazno.',
      );
      return;
    }
    // Read from the input, not kept in a signal bound to it: while only a part of the date is typed the value is empty,
    // and writing that back would clear the other parts. It has no time zone; Date reads it as the browser's local time, which is what the user means.
    const endsAt = new Date(end);
    const duration = endsAt.getTime() - Date.now();
    if (Number.isNaN(duration)) {
      this.fail('endsAt', 'Vnesite datum in uro konca dražbe.');
      return;
    }
    // The input knows whole minutes only, so "in an hour" is up to a minute less; auction-service allows for that.
    if (
      duration < (this.minDuration() ?? 0) - MINUTE_MS ||
      duration > (this.maxDuration() ?? Infinity)
    ) {
      const limits = this.limits();
      this.fail(
        'endsAt',
        limits
          ? `Dražba lahko traja ${limits}, šteto od zdaj.`
          : 'Konec dražbe mora biti v prihodnosti.',
      );
      return;
    }
    this.busy.set(true);
    this.problem.set(null);
    try {
      const auction = await this.auctions.schedule({
        itemId: this.id(),
        startingPrice,
        reservePrice,
        endsAt: endsAt.toISOString(),
      });
      await this.router.navigate(['/drazbe', auction.id]);
    } catch (error) {
      this.problem.set({ field: null, text: describe(error) });
      // Perhaps the rules have changed since the page was opened.
      this.rulesResource.reload();
    } finally {
      this.busy.set(false);
    }
  }

  private fail(field: Problem['field'], text: string): void {
    this.problem.set({ field, text });
  }
}

interface Problem {
  field: 'startingPrice' | 'reservePrice' | 'endsAt' | null;
  text: string;
}

/** Hours and minutes of an ISO 8601 duration as auction-service writes it: PT336H, PT1H30M. */
function toMillis(duration: string | undefined): number | null {
  const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(duration ?? '');
  return parts ? Number(parts[1] ?? 0) * HOUR_MS + Number(parts[2] ?? 0) * MINUTE_MS : null;
}

/** For "od … do …": "14 dni", "1 ure", "30 minut". */
function describeDuration(millis: number): string {
  if (millis >= 2 * DAY_MS && millis % DAY_MS === 0) {
    return `${millis / DAY_MS} dni`;
  }
  if (millis % HOUR_MS === 0) {
    const hours = millis / HOUR_MS;
    return hours === 1 ? '1 ure' : `${hours} ur`;
  }
  return `${Math.round(millis / MINUTE_MS)} minut`;
}

/** The format of datetime-local: local time to the minute, without a time zone. */
function toLocalInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * MINUTE_MS);
  return local.toISOString().slice(0, 16);
}

function describe(error: unknown): string {
  const response = error instanceof HttpErrorResponse ? error : null;
  switch ((response?.error as { code?: string } | null)?.code) {
    case 'ITEM_ALREADY_IN_AUCTION':
      return 'Ta predmet je že v dražbi.';
    case 'ITEM_NOT_APPROVED':
      return 'Predmet ni odobren ali pa je že prodan.';
    case 'SCHEDULING_DISABLED':
      return 'Dražbena hiša trenutno ne sprejema novih dražb.';
    case 'CATALOG_UNAVAILABLE':
      return 'Predmeta trenutno ni mogoče preveriti. Poskusite znova čez nekaj sekund.';
  }
  switch (response?.status) {
    case 400:
      return 'Podatkov ni mogoče sprejeti. Preverite cene in čas konca.';
    case 401:
      return 'Prijava je potekla. Prijavite se znova.';
    case 403:
      return 'Tega predmeta ne morete dati na dražbo.';
    case 404:
      return 'Tega predmeta ni več.';
    case 429:
      return 'Preveč dražb v kratkem času. Počakajte minuto.';
    default:
      return 'Ne vemo, ali je dražba razpisana. Preverite med dražbami, preden poskusite znova.';
  }
}
