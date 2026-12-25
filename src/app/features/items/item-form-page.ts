import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { AccessNotice } from '../../shared/access-notice';
import { Photo } from '../../shared/photo';
import { keepText, takeKeptText } from '../../shared/kept-text';
import { AuctionsApi } from '../auctions/auctions.api';
import { ItemLoadError } from './item-load-error';
import {
  describeItemError,
  isConflict,
  isUnclear,
  Item,
  ItemContent,
  ItemsApi,
  MAX_PHOTO_BYTES,
  PHOTO_TYPES,
} from './items.api';

/** A new item, or changes to a draft or a rejected one. */
@Component({
  selector: 'app-item-form-page',
  imports: [AccessNotice, ItemLoadError, Photo, RouterLink],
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
        <p class="mb-6 max-w-xl">
          Vaše besedilo smo shranili. Po prijavi vas bo počakalo tukaj.
          @if (photoLost()) {
            Fotografijo boste morali izbrati znova.
          }
        </p>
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
        <div>
          <label for="photo" class="mb-1 block font-semibold">Fotografija, ni obvezna</label>
          @if (preview(); as address) {
            <img [src]="address" alt="Izbrana fotografija" class="mb-3 max-h-72 rounded-lg" />
          } @else if (item()?.photoUrl; as address) {
            <app-photo [src]="address" alt="Trenutna fotografija" class="mb-3 h-72" />
          }
          <input
            #photo
            id="photo"
            type="file"
            [accept]="photoTypes"
            class="w-full text-slate"
            [attr.aria-invalid]="photoError() !== null"
            aria-describedby="photo-help photo-error"
            (change)="choose(photo)"
          />
          <p id="photo-help" class="mt-1 text-sm text-slate">
            JPEG, PNG ali WebP, največ 5 MB. Kraja posnetka kupci ne vidijo.
          </p>
          <p
            id="photo-error"
            role="alert"
            class="mt-1 text-sm text-danger empty:hidden"
            [textContent]="photoError()"
          ></p>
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
  private readonly restored = takeKeptText<KeptText>(this.location.path());
  protected readonly kept = signal(false);
  /** A file cannot be kept like the text. */
  protected readonly photoLost = signal(false);
  protected readonly title = linkedSignal(() => this.restored?.title ?? this.stored()?.title ?? '');
  protected readonly description = linkedSignal(
    () => this.restored?.description ?? this.stored()?.description ?? '',
  );
  protected readonly categoryId = linkedSignal(
    () => this.restored?.categoryId ?? this.stored()?.categoryId ?? '',
  );

  protected readonly photoTypes = PHOTO_TYPES.join(',');
  /** Chosen but not uploaded yet; saving the item uploads it. */
  private readonly photoField = viewChild<ElementRef<HTMLInputElement>>('photo');
  private readonly chosen = signal<File | null>(null);
  protected readonly preview = signal<string | null>(null);
  protected readonly photoError = signal<string | null>(null);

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
    inject(DestroyRef).onDestroy(() => this.setChosen(null));
  }

  protected choose(field: HTMLInputElement): void {
    const file = field.files?.[0] ?? null;
    const problem = !file
      ? null
      : !PHOTO_TYPES.includes(file.type)
        ? 'Izberite sliko JPEG, PNG ali WebP.'
        : file.size > MAX_PHOTO_BYTES
          ? 'Fotografija je večja od 5 MB. Izberite manjšo.'
          : null;
    this.photoError.set(problem);
    this.setChosen(problem ? null : file);
  }

  private setChosen(file: File | null): void {
    const old = this.preview();
    if (old) {
      URL.revokeObjectURL(old);
    }
    if (!file && this.photoField()) {
      // The field would still name a file that is not going to be uploaded, and choosing it again would do nothing.
      this.photoField()!.nativeElement.value = '';
    }
    this.chosen.set(file);
    this.preview.set(file && URL.createObjectURL(file));
  }

  /** The form starts from what was loaded; saving does not touch what is being typed. */
  private stored(): Item | null {
    return this.loaded.hasValue() ? this.loaded.value() : null;
  }

  private keep(): void {
    this.photoLost.set(this.chosen() !== null);
    const text: KeptText = {
      title: this.title(),
      description: this.description(),
      categoryId: this.categoryId(),
    };
    if (text.title || text.description) {
      keepText(this.location.path(), text);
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
    if (this.photoError()) {
      // Saved without it, the item could go to the moderators before the seller notices.
      this.error.set('Izberite drugo fotografijo ali shranite predmet brez nje.');
      this.photoError.set(null);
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
    const photo = this.chosen();
    if (photo) {
      try {
        saved = await this.upload(saved, photo);
      } catch (error) {
        return `Osnutek je shranjen, fotografija pa ne. ${isConflict(error) ? await this.catchUp(saved) : describeItemError(error)}`;
      }
      this.item.set(saved);
      this.setChosen(null);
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

  /** When the answer is lost, the item tells whether the photo has arrived. */
  private async upload(item: Item, photo: File): Promise<Item> {
    try {
      return await this.api.setPhoto(item, photo);
    } catch (error) {
      if (isUnclear(error)) {
        const current = await this.api.current(item.id).catch(() => null);
        if (current && current.version === item.version + 1 && current.photoUrl !== item.photoUrl) {
          return current;
        }
      }
      throw error;
    }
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
