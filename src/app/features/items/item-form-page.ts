import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { AccessNotice } from '../../shared/access-notice';
import { AuctionsApi } from '../auctions/auctions.api';
import { ItemLoadError } from './item-load-error';
import { describeItemError, isConflict, isUnclear, Item, ItemContent, ItemsApi } from './items.api';

/** A new item, or changes to a draft or a rejected one. */
@Component({
  selector: 'app-item-form-page',
  imports: [AccessNotice, ItemLoadError, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="pt-8">
      <a
        routerLink="/moji-predmeti"
        class="text-slate underline-offset-4 hover:text-ink hover:underline"
        >Nazaj na moje predmete</a
      >
    </p>
    <h1 class="type-wide pt-8 pb-8 text-2xl sm:text-3xl">
      {{ id() ? 'Uredi predmet' : 'Nov predmet' }}
    </h1>

    @if (!auth.maySell()) {
      @if (kept()) {
        <p class="mb-6 max-w-xl">Vaše besedilo smo shranili. Po prijavi vas bo počakalo tukaj.</p>
      }
      <app-access-notice refusal="Vaš račun na tej dražbeni hiši ne more prodajati." />
    } @else if (id() && !item() && loaded.error()) {
      <app-item-load-error [error]="loaded.error()" (retry)="loaded.reload()" />
    } @else if (id() && !item()) {
      <p class="text-slate">Nalagam predmet …</p>
    } @else if (item() && !editable()) {
      <p class="max-w-xl text-slate">Tega predmeta zdaj ni mogoče spreminjati.</p>
    } @else {
      @if (item()?.rejectionReason; as reason) {
        <p class="mb-8 max-w-xl rounded-lg bg-soon-wash p-4">
          <span class="font-semibold">Moderator:</span> {{ reason }}
        </p>
      }
      <form class="grid max-w-xl gap-6" (submit)="save($event, true)" novalidate>
        <div>
          <label for="title" class="mb-1 block font-semibold">Naslov</label>
          <input
            id="title"
            type="text"
            maxlength="200"
            autocomplete="off"
            class="h-12 w-full rounded-lg border border-rule bg-surface px-3"
            [value]="title()"
            (input)="title.set($any($event.target).value)"
            required
            [attr.aria-invalid]="errorField() === 'title'"
            aria-describedby="title-help form-error"
          />
          <p id="title-help" class="mt-1 text-sm text-slate">
            Kaj prodajate, na primer Volkswagen Golf 1.6 TDI, 2016.
          </p>
        </div>
        <div>
          <label for="category" class="mb-1 block font-semibold">Kategorija</label>
          <select
            id="category"
            class="h-12 w-full rounded-lg border border-rule bg-surface px-3"
            required
            [attr.aria-invalid]="errorField() === 'category'"
            aria-describedby="form-error"
            (change)="categoryId.set($any($event.target).value)"
          >
            <option value="" [selected]="categoryId() === ''">Izberite kategorijo</option>
            @for (category of categoryOptions(); track category.id) {
              <option [value]="category.id" [selected]="category.id === categoryId()">
                {{ category.name }}
              </option>
            }
          </select>
          @if (categories.error()) {
            <p class="mt-1 text-sm text-danger">
              Kategorij ni bilo mogoče naložiti.
              <button type="button" class="underline" (click)="categories.reload()">
                Poskusi znova
              </button>
            </p>
          }
        </div>
        <div>
          <label for="description" class="mb-1 block font-semibold">Opis, ni obvezen</label>
          <textarea
            id="description"
            rows="6"
            maxlength="4000"
            class="w-full rounded-lg border border-rule bg-surface p-3"
            [value]="description()"
            (input)="description.set($any($event.target).value)"
            aria-describedby="description-help"
          ></textarea>
          <p id="description-help" class="mt-1 text-sm text-slate">
            Stanje, starost, napake. Kupci predmeta pred dražbo ne vidijo v živo.
          </p>
        </div>
        <p id="form-error" role="alert" class="text-danger empty:hidden">{{ error() }}</p>
        <div class="flex flex-wrap gap-3">
          <button type="submit" class="button button-primary" [disabled]="busy()">
            Pošlji v pregled
          </button>
          <button
            type="button"
            class="button button-quiet"
            [disabled]="busy()"
            (click)="save($event, false)"
          >
            Shrani osnutek
          </button>
        </div>
      </form>
    }
  `,
})
export default class ItemFormPage {
  /** Route parameter :id; none for a new item. */
  readonly id = input<string>();

  protected readonly auth = inject(Auth);
  private readonly api = inject(ItemsApi);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  protected readonly loaded = this.api.item(this.id);
  protected readonly categories = inject(AuctionsApi).categories();
  /** A failed resource throws when its value is read, also with a default value. */
  protected readonly categoryOptions = computed(() =>
    this.categories.hasValue() ? this.categories.value() : [],
  );

  /** What is stored. Also set by saving, so that a second attempt changes the new item instead of adding another. */
  protected readonly item = linkedSignal<Item | null>(() => this.stored());
  protected readonly editable = computed(() =>
    ['DRAFT', 'REJECTED'].includes(this.item()?.status ?? 'DRAFT'),
  );

  /** Typed before the session ended; see keep(). */
  private readonly restored = takeKept(this.location.path());
  protected readonly kept = signal(false);
  protected readonly title = linkedSignal(() => this.restored?.title ?? this.stored()?.title ?? '');
  protected readonly description = linkedSignal(
    () => this.restored?.description ?? this.stored()?.description ?? '',
  );
  protected readonly categoryId = linkedSignal(
    () => this.restored?.categoryId ?? this.stored()?.categoryId ?? '',
  );

  protected readonly error = signal<string | null>(null);
  protected readonly errorField = signal<'title' | 'category' | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    // Signing in again leaves the page, and with it everything typed since the last save.
    effect(() => {
      if (this.auth.status() === 'signed-out') {
        untracked(() => this.keep());
      }
    });
  }

  /** The form starts from what was loaded; saving does not touch what is being typed. */
  private stored(): Item | null {
    return this.loaded.hasValue() ? this.loaded.value() : null;
  }

  private keep(): void {
    const text: KeptText = {
      title: this.title(),
      description: this.description(),
      categoryId: this.categoryId(),
    };
    if (text.title || text.description) {
      sessionStorage.setItem(KEPT + this.location.path(), JSON.stringify(text));
      this.kept.set(true);
    }
  }

  protected async save(event: Event, submit: boolean): Promise<void> {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    const content: ItemContent = {
      title: this.title().trim(),
      description: this.description().trim() || null,
      categoryId: this.categoryId(),
    };
    this.errorField.set(!content.title ? 'title' : !content.categoryId ? 'category' : null);
    if (this.errorField()) {
      this.error.set(
        this.errorField() === 'title' ? 'Vnesite naslov predmeta.' : 'Izberite kategorijo.',
      );
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const problem = await this.store(content, submit);
      this.error.set(problem);
      if (problem === null) {
        await this.router.navigateByUrl('/moji-predmeti');
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Saves and, if asked, submits; the answer is what went wrong. */
  private async store(content: ItemContent, submit: boolean): Promise<string | null> {
    const item = this.item();
    let saved: Item;
    try {
      saved = item ? await this.api.update(item, content) : await this.api.create(content);
    } catch (error) {
      if (item && isConflict(error)) {
        return this.catchUp(item);
      }
      return !item && isUnclear(error)
        ? 'Ne vemo, ali je predmet shranjen. Preverite med svojimi predmeti, preden poskusite znova.'
        : describeItemError(error);
    }
    this.item.set(saved);
    if (!item) {
      // Loading the page again now opens the saved item, not another empty form.
      this.location.replaceState(`/moji-predmeti/${saved.id}`);
    }
    if (submit) {
      try {
        await this.api.submit(saved);
      } catch (error) {
        return `Osnutek je shranjen, v pregled pa ni poslan. ${describeItemError(error)}`;
      }
    }
    return null;
  }

  /** Takes over the item's current version but keeps the typed text; saving again is then a decision. */
  private async catchUp(item: Item): Promise<string> {
    try {
      this.item.set(await this.api.current(item.id));
      return 'Predmet se je medtem spremenil, morda v drugem zavihku. Vaše besedilo je še tukaj: če ga shranite znova, zamenja novejšega.';
    } catch (error) {
      return describeItemError(error);
    }
  }
}

type KeptText = Pick<ItemContent, 'title' | 'categoryId'> & { description: string };

const KEPT = 'item-form:';

/** The text kept for this page, once. */
function takeKept(path: string): KeptText | null {
  const text = sessionStorage.getItem(KEPT + path);
  sessionStorage.removeItem(KEPT + path);
  return text === null ? null : (JSON.parse(text) as KeptText);
}
