import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Auth } from '../core/auth/auth';

/** Instead of a page's content, when the user may not see it: why, and what to do about it. */
@Component({
  selector: 'app-access-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (auth.status()) {
      <!-- The session can end while the page is open: that says nothing about what the account may do. -->
      @case ('signed-out') {
        <p class="max-w-xl text-slate">Niste več prijavljeni. Za ogled te strani se prijavite.</p>
        <button type="button" class="button button-primary mt-6" (click)="auth.signIn()">
          Prijava
        </button>
      }
      @case ('unavailable') {
        <p class="max-w-xl text-slate">
          Prijava trenutno ni mogoča, zato te strani ne moremo prikazati. Poskusite znova čez
          minuto.
        </p>
      }
      @case ('signed-in') {
        <p class="max-w-xl text-slate">{{ refusal() }}</p>
      }
    }
  `,
})
export class AccessNotice {
  /** What a signed-in user without the needed role reads. */
  readonly refusal = input.required<string>();

  protected readonly auth = inject(Auth);
}
