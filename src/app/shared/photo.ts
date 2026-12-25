import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

/** Waiting between attempts, in milliseconds; usually the first one is enough. */
const RETRIES = [2_000, 4_000, 8_000, 15_000, 30_000];

/**
 * A photo of an item. Its sizes are made a few seconds after the upload; until then the address answers 404, so this
 * shows a note and tries again. The element around it decides the size.
 */
@Component({
  selector: 'app-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (!src()) {
      <span class="block size-full rounded-lg bg-surface"></span>
    } @else {
      @if (state().failed) {
        <span
          class="flex size-full items-center justify-center rounded-lg bg-surface p-2 text-center text-sm text-slate"
        >
          @if (!small()) {
            {{ gaveUp() ? 'Fotografije ni mogoče prikazati.' : 'Fotografija se pripravlja …' }}
          }
        </span>
      } @else {
        <!-- A new element for every attempt, or the browser would not ask again. -->
        @for (attempt of [state().attempt]; track attempt) {
          <img
            [src]="src()"
            [alt]="alt()"
            class="rounded-lg"
            [class]="small() ? 'size-full object-cover' : 'max-h-full max-w-full'"
            [attr.loading]="small() ? 'lazy' : null"
            (error)="failed()"
          />
        }
      }
    }
  `,
})
export class Photo {
  /** Null: the item has no photo, the place stays empty. */
  readonly src = input.required<string | null>();
  /** Empty where the title stands next to the photo. */
  readonly alt = input('');
  /** In a list: fills its square and says nothing while the photo is not ready. */
  readonly small = input(false, { transform: booleanAttribute });

  /** Starts over with every new address. */
  protected readonly state = linkedSignal<string | null, { attempt: number; failed: boolean }>({
    source: this.src,
    computation: () => ({ attempt: 0, failed: false }),
  });
  protected readonly gaveUp = computed(() => this.state().attempt >= RETRIES.length);

  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected failed(): void {
    const { attempt } = this.state();
    this.state.set({ attempt, failed: true });
    clearTimeout(this.timer);
    if (attempt < RETRIES.length) {
      const src = this.src();
      this.timer = setTimeout(() => {
        if (this.src() === src) {
          this.state.set({ attempt: attempt + 1, failed: false });
        }
      }, RETRIES[attempt]);
    }
  }
}
