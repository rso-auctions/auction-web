import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Previous and next page of a list; nothing for a single page. */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalPages() > 1) {
      <nav aria-label="Strani" class="mt-8 flex items-center gap-4">
        <button
          type="button"
          class="button button-quiet"
          [disabled]="page() === 0"
          (click)="go.emit(page())"
        >
          Prejšnja stran
        </button>
        <span class="text-slate">Stran {{ page() + 1 }} od {{ totalPages() }}</span>
        <button
          type="button"
          class="button button-quiet"
          [disabled]="page() + 1 >= totalPages()"
          (click)="go.emit(page() + 2)"
        >
          Naslednja stran
        </button>
      </nav>
    }
  `,
})
export class Pager {
  /** Zero-based, as the services count pages. */
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
  /** The page asked for, one-based as in the URL. */
  readonly go = output<number>();
}
