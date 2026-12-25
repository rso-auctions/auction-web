import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { AccessNotice } from '../../shared/access-notice';
import { describeItemError, Item, ItemsApi, ItemStatus } from './items.api';
import { Photo } from '../../shared/photo';

/** In the order in which they need the seller: first what waits for them, last what is over. */
const GROUPS: { status: ItemStatus; heading: string; hint?: string }[] = [
  { status: 'REJECTED', heading: 'Zavrnjeni', hint: 'Popravite jih in znova pošljite v pregled.' },
  { status: 'APPROVED', heading: 'Odobreni', hint: 'Zanje lahko razpišete dražbo.' },
  { status: 'DRAFT', heading: 'Osnutki', hint: 'Kupci jih ne vidijo.' },
  { status: 'PENDING_REVIEW', heading: 'V pregledu', hint: 'Čakajo na moderatorja.' },
  { status: 'IN_AUCTION', heading: 'V dražbi' },
  { status: 'SOLD', heading: 'Prodani' },
];

/** The seller's items and what can be done with each. */
@Component({
  selector: 'app-my-items-page',
  imports: [AccessNotice, DatePipe, Photo, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-4 pt-12 pb-8 sm:pt-16">
      <h1 class="type-wide text-2xl sm:text-3xl">Moji predmeti</h1>
      @if (auth.maySell()) {
        <a routerLink="/moji-predmeti/nov" class="button button-primary">Dodaj predmet</a>
      }
    </div>

    @if (!auth.maySell()) {
      <app-access-notice refusal="Vaš račun na tej dražbeni hiši ne more prodajati." />
    } @else if (items(); as all) {
      <!-- Focus comes here after a change: the row with the button that was clicked has moved or is gone. -->
      <div #outcome tabindex="-1" class="outline-none">
        <p role="status" class="mb-6 text-accent-ink empty:mb-0">{{ done() }}</p>
        <p role="alert" class="mb-6 text-danger empty:mb-0">{{ error() }}</p>
      </div>
      @if (resource.error()) {
        <p class="mb-6 text-soon">
          Seznama ni bilo mogoče osvežiti, zato je morda zastarel.
          <button type="button" class="underline" (click)="resource.reload()">Poskusi znova</button>
        </p>
      }
      @if (all.length === 0) {
        <p class="max-w-xl text-slate">
          Predmetov še nimate. Dodajte prvega, moderator ga pregleda, nato lahko zanj razpišete
          dražbo.
        </p>
      }
      @for (group of groups(); track group.status) {
        <section class="mb-12" [attr.aria-labelledby]="group.status">
          <h2 [id]="group.status" class="type-wide text-xl">{{ group.heading }}</h2>
          @if (group.hint) {
            <p class="mt-1 text-slate">{{ group.hint }}</p>
          }
          <ul class="mt-4 divide-y divide-rule border-y border-rule">
            @for (item of group.items; track item.id) {
              <li class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
                @if (item.thumbnailUrl) {
                  <app-photo [src]="item.thumbnailUrl" small class="size-16 shrink-0" />
                }
                <div class="min-w-0 grow basis-60">
                  <p class="font-semibold">{{ item.title }}</p>
                  @if (item.rejectionReason) {
                    <p class="mt-1 max-w-prose text-soon">Moderator: {{ item.rejectionReason }}</p>
                  }
                  <p class="mt-1 text-sm text-slate">
                    Spremenjeno
                    <time [attr.datetime]="item.updatedAt">{{
                      item.updatedAt | date: 'd. M. y'
                    }}</time>
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  @switch (item.status) {
                    @case ('DRAFT') {
                      <button
                        type="button"
                        class="button button-primary"
                        [disabled]="busy() || resource.isLoading()"
                        [attr.aria-label]="'Pošlji v pregled: ' + item.title"
                        (click)="submit(item)"
                      >
                        Pošlji v pregled
                      </button>
                      <a
                        [routerLink]="['/moji-predmeti', item.id]"
                        class="button button-quiet"
                        [attr.aria-label]="'Uredi: ' + item.title"
                        >Uredi</a
                      >
                    }
                    @case ('REJECTED') {
                      <a
                        [routerLink]="['/moji-predmeti', item.id]"
                        class="button button-primary"
                        [attr.aria-label]="'Popravi: ' + item.title"
                        >Popravi</a
                      >
                    }
                    @case ('PENDING_REVIEW') {
                      <button
                        type="button"
                        class="button button-quiet"
                        [disabled]="busy() || resource.isLoading()"
                        [attr.aria-label]="'Umakni iz pregleda: ' + item.title"
                        (click)="withdraw(item)"
                      >
                        Umakni iz pregleda
                      </button>
                    }
                    @case ('APPROVED') {
                      <a
                        [routerLink]="['/moji-predmeti', item.id, 'drazba']"
                        class="button button-primary"
                        [attr.aria-label]="'Razpiši dražbo: ' + item.title"
                        >Razpiši dražbo</a
                      >
                    }
                    @default {
                      <a
                        [routerLink]="['/katalog', item.id]"
                        class="button button-quiet"
                        [attr.aria-label]="'Odpri: ' + item.title"
                        >Odpri</a
                      >
                    }
                  }
                  @if (deletable(item)) {
                    <button
                      type="button"
                      class="button button-quiet"
                      [disabled]="busy() || resource.isLoading()"
                      [attr.aria-label]="'Izbriši: ' + item.title"
                      (click)="remove(item)"
                    >
                      Izbriši
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
        </section>
      }
    } @else if (resource.error()) {
      <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Vaših predmetov ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za katalog se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="resource.reload()">
          Poskusi znova
        </button>
      </div>
    } @else {
      <p class="py-8 text-slate">Nalagam vaše predmete …</p>
    }
  `,
})
export default class MyItemsPage {
  protected readonly auth = inject(Auth);
  private readonly api = inject(ItemsApi);
  protected readonly resource = this.api.mine(this.auth.maySell);

  /** The last good answer, so the list does not vanish while it is read again. */
  protected readonly items = linkedSignal<Item[] | undefined, Item[] | undefined>({
    source: () => (this.resource.hasValue() ? this.resource.value() : undefined),
    computation: (now, previous) => now ?? previous?.value,
  });
  protected readonly groups = computed(() =>
    GROUPS.map((group) => ({
      ...group,
      items: (this.items() ?? []).filter((item) => item.status === group.status),
    })).filter((group) => group.items.length > 0),
  );

  protected readonly done = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly outcome = viewChild<ElementRef<HTMLElement>>('outcome');

  protected deletable(item: Item): boolean {
    return ['DRAFT', 'REJECTED', 'APPROVED'].includes(item.status);
  }

  protected submit(item: Item): Promise<void> {
    return this.change(item, 'je poslan v pregled', () => this.api.submit(item));
  }

  protected withdraw(item: Item): Promise<void> {
    return this.change(item, 'je umaknjen iz pregleda', () => this.api.withdraw(item));
  }

  protected async remove(item: Item): Promise<void> {
    if (confirm(`Izbrišem predmet »${item.title}«? Tega ni mogoče razveljaviti.`)) {
      await this.change(item, 'je izbrisan', () => this.api.delete(item));
    }
  }

  /** @param action answers with the changed item, or null if it is gone */
  private async change(
    item: Item,
    outcome: string,
    action: () => Promise<Item | null>,
  ): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.done.set(null);
    this.error.set(null);
    try {
      const changed = await action();
      this.items.update((items) => [
        ...(changed ? [changed] : []),
        ...(items ?? []).filter((other) => other.id !== item.id),
      ]);
      this.done.set(`Predmet »${item.title}« ${outcome}.`);
    } catch (error) {
      this.error.set(describeItemError(error));
      // The usual reason is that the item is no longer what the page shows.
      this.resource.reload();
    } finally {
      this.busy.set(false);
      this.outcome()?.nativeElement.focus();
    }
  }
}
