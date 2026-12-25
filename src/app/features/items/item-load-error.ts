import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Instead of a form whose item could not be read. */
@Component({
  selector: 'app-item-load-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (missing()) {
      <p role="alert" class="max-w-xl text-slate">Tega predmeta ni (več).</p>
    } @else {
      <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
        <p class="font-semibold text-danger">Predmeta ni bilo mogoče naložiti.</p>
        <p class="mt-1 text-slate">Storitev za katalog se ne odziva. Poskusite znova čez minuto.</p>
        <button type="button" class="button button-quiet mt-4" (click)="retry.emit()">
          Poskusi znova
        </button>
      </div>
    }
  `,
})
export class ItemLoadError {
  readonly error = input.required<unknown>();
  readonly retry = output<void>();

  protected readonly missing = computed(() => {
    const error = this.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });
}
