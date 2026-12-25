import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from './core/auth/auth';
import { TENANT } from './core/tenant/tenant';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <a
      href="#vsebina"
      class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
    >
      Na vsebino
    </a>

    <header class="border-b border-rule">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
        <a routerLink="/" class="type-wide flex items-center gap-3 text-xl">
          <span aria-hidden="true" class="inline-block size-3.5 rounded-full bg-accent-ink"></span>
          {{ tenant.name }}
        </a>

        <nav aria-label="Glavni meni" class="flex flex-wrap gap-x-6 gap-y-1 text-[0.9375rem]">
          @for (link of links(); track link.path) {
            <a
              [routerLink]="link.path"
              routerLinkActive="text-ink! decoration-accent-ink underline decoration-2 underline-offset-8"
              [routerLinkActiveOptions]="{ exact: link.path === '/' }"
              ariaCurrentWhenActive="page"
              class="py-1 text-slate hover:text-ink"
            >
              {{ link.label }}
            </a>
          }
        </nav>

        <div class="ml-auto flex items-center gap-3">
          @switch (auth.status()) {
            @case ('signed-in') {
              <a
                routerLink="/racun"
                class="flex items-center gap-2 text-[0.9375rem]"
                [attr.aria-label]="'Moj račun: ' + auth.user()?.name"
              >
                <span
                  aria-hidden="true"
                  class="grid size-9 place-items-center rounded-full bg-accent text-sm font-bold text-white"
                >
                  {{ initials() }}
                </span>
                <span class="hidden sm:inline">{{ auth.user()?.name }}</span>
              </a>
              <button type="button" class="button button-quiet" (click)="auth.signOut()">
                Odjava
              </button>
            }
            @case ('signed-out') {
              <button type="button" class="button button-primary" (click)="auth.signIn()">
                Prijava
              </button>
            }
            @case ('unavailable') {
              <p class="text-sm text-slate">Prijava trenutno ni mogoča.</p>
            }
          }
        </div>
      </div>
    </header>

    @if (auth.wrongTenant()) {
      <p role="status" class="bg-soon-wash px-4 py-3 text-center text-sm text-ink sm:px-6">
        @if (auth.user()?.tenant; as home) {
          Vaš račun pripada drugi dražbeni hiši ({{ home }}), zato tukaj ne morete licitirati ali
          prodajati. Prijavite se na strani svoje hiše.
        } @else {
          Vaš račun še ni povezan z nobeno dražbeno hišo. Skrbnik vam jo mora dodeliti, preden lahko
          licitirate ali prodajate.
        }
      </p>
    }

    <main id="vsebina" class="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 sm:px-6">
      <router-outlet />
    </main>
  `,
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly tenant = inject(TENANT);

  protected readonly links = computed(() => [
    { path: '/', label: 'Dražbe' },
    { path: '/katalog', label: 'Katalog' },
    ...(this.auth.mayBid() ? [{ path: '/moje-ponudbe', label: 'Moje ponudbe' }] : []),
    ...(this.auth.maySell() ? [{ path: '/moji-predmeti', label: 'Moji predmeti' }] : []),
    ...(this.auth.mayModerate() ? [{ path: '/pregled', label: 'Pregled predmetov' }] : []),
    { path: '/racun', label: 'Moj račun' },
  ]);

  protected initials(): string {
    const name = this.auth.user()?.name ?? '';
    return (
      name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('') || '?'
    );
  }
}
