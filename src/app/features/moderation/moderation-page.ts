import { DatePipe, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Auth } from '../../core/auth/auth';
import { AccessNotice } from '../../shared/access-notice';
import { keepText, takeKeptText } from '../../shared/kept-text';
import { AuctionsApi } from '../auctions/auctions.api';
import {
  describeItemError,
  isConflict,
  isUnclear,
  Item,
  ItemsApi,
  PhotoCheck,
} from '../items/items.api';
import { Photo } from '../../shared/photo';

/** The moderator's queue: every item in full, with the two possible decisions. */
@Component({
  selector: 'app-moderation-page',
  imports: [AccessNotice, DatePipe, Photo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="type-wide pt-12 pb-8 text-2xl sm:pt-16 sm:text-3xl">Pregled predmetov</h1>

    @if (!auth.mayModerate()) {
      @if (kept()) {
        <p class="mb-6 max-w-xl">Vaše besedilo smo shranili. Po prijavi vas bo počakalo tukaj.</p>
      }
      <app-access-notice
        refusal="Vaš račun na tej dražbeni hiši nima pravice za pregled predmetov."
      />
    } @else if (items(); as all) {
      <!-- Focus comes here after a decision, because the item it was made on is gone from the page. -->
      <div #outcome tabindex="-1" class="outline-none">
        <p role="status" class="mb-6 text-accent-ink empty:mb-0">{{ done() }}</p>
        <p role="alert" class="mb-6 text-danger empty:mb-0">{{ error() }}</p>
      </div>
      @if (resource.error()) {
        <p class="mb-6 text-soon">Seznama ni bilo mogoče osvežiti, zato je morda zastarel.</p>
      }
      <div class="mb-6 flex flex-wrap items-center gap-4">
        <p class="text-slate">
          {{
            all.length === 0
              ? 'Noben predmet ne čaka na vaš pregled.'
              : 'Na pregled čaka: ' + all.length + '. Najprej tisti, ki čaka najdlje.'
          }}
        </p>
        <button
          type="button"
          class="button button-quiet"
          [disabled]="blocked()"
          (click)="refresh()"
        >
          Osveži
        </button>
      </div>
      <ul class="divide-y divide-rule border-y border-rule empty:border-0">
        @for (item of all; track item.id) {
          <li class="grid gap-x-10 gap-y-4 py-6 md:grid-cols-[1fr_20rem]">
            <article [attr.aria-labelledby]="'item-' + item.id">
              <h2 [id]="'item-' + item.id" class="type-wide text-xl">{{ item.title }}</h2>
              <p class="mt-1 text-sm text-slate">
                {{ categoryNames().get(item.categoryId) ?? item.categoryCode }}, oddano
                <time [attr.datetime]="item.submittedAt">{{
                  item.submittedAt | date: "d. M. y 'ob' H.mm"
                }}</time>
              </p>
              @if (item.photoUrl) {
                <app-photo [src]="item.photoUrl" [alt]="item.title" class="mt-3 h-72 max-w-prose" />
              }
              @if (item.photoCheck; as check) {
                <p
                  class="mt-2 max-w-prose text-sm"
                  [class]="check.status === 'FLAGGED' ? 'font-semibold text-danger' : 'text-slate'"
                >
                  {{ describeCheck(check) }}
                </p>
              }
              @if (item.description) {
                <p class="mt-3 max-w-prose whitespace-pre-line">{{ item.description }}</p>
              } @else {
                <p class="mt-3 text-slate">Brez opisa.</p>
              }
            </article>
            @if (rejecting() === item.id) {
              <form (submit)="reject($event, item)" novalidate>
                <label [attr.for]="'reason-' + item.id" class="mb-1 block font-semibold"
                  >Kaj naj prodajalec popravi?</label
                >
                <textarea
                  #reason
                  [id]="'reason-' + item.id"
                  rows="3"
                  maxlength="1000"
                  required
                  [value]="reasons()[item.id] ?? ''"
                  (input)="write(item, reason.value)"
                  class="w-full rounded-lg border border-rule bg-surface p-3"
                  [attr.aria-invalid]="reasonMissing()"
                  [attr.aria-describedby]="'reason-error-' + item.id"
                ></textarea>
                <p
                  [id]="'reason-error-' + item.id"
                  role="alert"
                  class="mt-1 text-sm text-danger empty:hidden"
                >
                  {{ reasonMissing() ? 'Vpišite razlog, prodajalec ga bo videl.' : '' }}
                </p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <button type="submit" class="button button-primary" [disabled]="blocked()">
                    Zavrni predmet
                  </button>
                  <button
                    type="button"
                    class="button button-quiet"
                    [disabled]="blocked()"
                    (click)="stopRejecting(item)"
                  >
                    Prekliči
                  </button>
                </div>
              </form>
            } @else {
              <div class="flex flex-wrap items-start gap-2 md:justify-end">
                <button
                  type="button"
                  class="button button-primary"
                  [disabled]="blocked()"
                  [attr.aria-label]="'Odobri: ' + item.title"
                  (click)="approve(item)"
                >
                  Odobri
                </button>
                <button
                  type="button"
                  class="button button-quiet"
                  [disabled]="blocked()"
                  [id]="'reject-' + item.id"
                  [attr.aria-label]="'Zavrni: ' + item.title"
                  (click)="startRejecting(item)"
                >
                  Zavrni
                </button>
              </div>
            }
          </li>
        }
      </ul>
    } @else if (resource.error()) {
      <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Predmetov za pregled ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za katalog se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="resource.reload()">
          Poskusi znova
        </button>
      </div>
    } @else {
      <p class="py-8 text-slate">Nalagam predmete …</p>
    }
  `,
})
export default class ModerationPage {
  protected readonly auth = inject(Auth);
  private readonly api = inject(ItemsApi);
  protected readonly resource = this.api.queue(this.auth.mayModerate);
  private readonly categories = inject(AuctionsApi).categories();
  protected readonly categoryNames = computed(
    () =>
      new Map(
        (this.categories.hasValue() ? this.categories.value() : []).map(({ id, name }) => [
          id,
          name,
        ]),
      ),
  );

  /** The last good answer, without what was decided since. */
  protected readonly items = linkedSignal<Item[] | undefined, Item[] | undefined>({
    source: () => (this.resource.hasValue() ? this.resource.value() : undefined),
    computation: (now, previous) => now ?? previous?.value,
  });

  protected readonly describeCheck = describeCheck;

  protected readonly done = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly busy = signal(false);
  /** While the list is on its way, a decision could be undone on screen by an older answer. */
  protected readonly blocked = computed(() => this.busy() || this.resource.isLoading());
  /** The item whose rejection is being written. */
  protected readonly rejecting = signal<string | null>(null);
  /** Reasons being written, by item: they outlive a decision on another item and, see keepText, the session. */
  protected readonly reasons = signal<Record<string, string>>({});
  protected readonly kept = signal(false);
  protected readonly reasonMissing = signal(false);

  private readonly outcome = viewChild<ElementRef<HTMLElement>>('outcome');
  private readonly reason = viewChild<ElementRef<HTMLElement>>('reason');

  constructor() {
    const path = inject(Location).path();
    const kept = takeKeptText<{ rejecting: string | null; reasons: Record<string, string> }>(path);
    if (kept) {
      this.rejecting.set(kept.rejecting);
      this.reasons.set(kept.reasons);
    }
    effect(() => {
      if (this.auth.status() === 'signed-out') {
        const [rejecting, reasons] = [untracked(this.rejecting), untracked(this.reasons)];
        if (Object.values(reasons).some(Boolean)) {
          keepText(path, { rejecting, reasons });
          this.kept.set(true);
        }
      }
    });
  }

  protected refresh(): void {
    this.done.set(null);
    this.error.set(null);
    this.resource.reload();
  }

  protected write(item: Item, reason: string): void {
    this.reasons.update((reasons) => ({ ...reasons, [item.id]: reason }));
    this.reasonMissing.set(false);
  }

  protected approve(item: Item): Promise<void> {
    return this.decide(item, 'je odobren, prodajalec lahko razpiše dražbo', () =>
      this.api.approve(item),
    );
  }

  protected startRejecting(item: Item): void {
    this.reasonMissing.set(false);
    this.rejecting.set(item.id);
    setTimeout(() => this.reason()?.nativeElement.focus());
  }

  protected stopRejecting(item: Item): void {
    this.rejecting.set(null);
    this.write(item, '');
    setTimeout(() => document.getElementById(`reject-${item.id}`)?.focus());
  }

  protected async reject(event: Event, item: Item): Promise<void> {
    event.preventDefault();
    const reason = (this.reasons()[item.id] ?? '').trim();
    this.reasonMissing.set(!reason);
    if (!this.reasonMissing()) {
      await this.decide(item, 'je zavrnjen, prodajalec vidi razlog', () =>
        this.api.reject(item, reason),
      );
    }
  }

  private async decide(item: Item, outcome: string, action: () => Promise<Item>): Promise<void> {
    if (this.blocked()) {
      return;
    }
    this.busy.set(true);
    this.done.set(null);
    this.error.set(null);
    try {
      await action();
      this.items.update((items) => items?.filter((other) => other.id !== item.id));
      if (this.rejecting() === item.id) {
        this.rejecting.set(null);
      }
      this.write(item, '');
      this.done.set(`Predmet »${item.title}« ${outcome}.`);
    } catch (error) {
      this.error.set(describe(error, item));
      // The usual reason is that the seller withdrew it or another moderator was faster.
      this.resource.reload();
    } finally {
      this.busy.set(false);
      this.outcome()?.nativeElement.focus();
    }
  }
}

const CONCERNS: Record<string, string> = {
  HATE: 'sovražna vsebina',
  SELF_HARM: 'samopoškodovanje',
  SEXUAL: 'spolna vsebina',
  VIOLENCE: 'nasilje',
};

/** The check only points something out; the decision stays with the moderator. */
function describeCheck({ status, concerns }: PhotoCheck): string {
  switch (status) {
    case 'IN_PROGRESS':
      return 'Samodejni pregled fotografije še poteka. Osvežite seznam čez nekaj sekund.';
    case 'CLEAR':
      return 'Samodejni pregled na fotografiji ni našel spornega.';
    case 'FLAGGED': {
      const found = concerns.map((concern) => CONCERNS[concern] ?? 'druga sporna vsebina');
      return `Samodejni pregled opozarja: ${found.join(', ')}. Dobro si oglejte fotografijo.`;
    }
    case 'NOT_CHECKED':
      return 'Fotografija ni bila samodejno pregledana.';
  }
}

function describe(error: unknown, item: Item): string {
  if (isConflict(error) || (error instanceof HttpErrorResponse && error.status === 404)) {
    return `Predmet »${item.title}« ne čaka več na pregled ali pa se je spremenil. Odločitev ni shranjena.`;
  }
  if (isUnclear(error)) {
    return `Ne vemo, ali je odločitev o predmetu »${item.title}« shranjena. Če je še na seznamu, poskusite znova.`;
  }
  return error instanceof HttpErrorResponse && error.status === 403
    ? 'O tem predmetu ne morete odločati.'
    : describeItemError(error);
}
