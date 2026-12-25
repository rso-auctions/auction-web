import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Auth, Role } from '../../core/auth/auth';
import { TENANT } from '../../core/tenant/tenant';

/** What each role lets the user do, in the user's words. */
const ROLE_DESCRIPTIONS: Record<Role, { name: string; description: string }> = {
  bidder: { name: 'Licitiranje', description: 'Oddajate ponudbe na dražbah v teku.' },
  seller: { name: 'Prodaja', description: 'Oddajate oglase in načrtujete dražbe zanje.' },
  moderator: { name: 'Moderiranje', description: 'Odobrite ali zavrnete oglase pred dražbo.' },
  'tenant-admin': { name: 'Upravljanje hiše', description: 'Urejate pravila dražbene hiše.' },
};

@Component({
  selector: 'app-account-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (auth.status()) {
      @case ('signed-in') {
        @if (auth.user(); as user) {
          <section aria-labelledby="account-heading" class="pt-12 sm:pt-20">
            <h1 id="account-heading" class="type-wide text-2xl sm:text-3xl">{{ user.name }}</h1>
            <p class="mt-3 text-lg text-slate">
              {{ user.email ? user.username + ', ' + user.email : user.username }}
            </p>

            <dl class="mt-12 grid max-w-3xl gap-y-8 sm:grid-cols-[12rem_1fr]">
              <dt class="text-slate">Dražbena hiša</dt>
              <dd>
                @if (auth.wrongTenant()) {
                  <span class="text-soon">{{ user.tenant ?? 'ni dodeljena' }}</span>
                  <span class="block text-sm text-slate">
                    Ta stran pripada hiši {{ tenant.name }}.
                  </span>
                } @else {
                  {{ tenant.name }}
                }
              </dd>

              <dt class="text-slate">Kaj lahko počnete</dt>
              <dd>
                @if (user.roles.length === 0) {
                  <p>
                    Za zdaj samo brskate. Za licitiranje ali prodajo se obrnite na skrbnika hiše.
                  </p>
                } @else {
                  <ul class="space-y-3">
                    @for (role of user.roles; track role) {
                      <li>
                        <span class="font-semibold">{{ roles[role].name }}</span>
                        <span class="block text-slate">{{ roles[role].description }}</span>
                      </li>
                    }
                  </ul>
                }
              </dd>
            </dl>

            <button type="button" class="button button-quiet mt-14" (click)="auth.signOut()">
              Odjava
            </button>
          </section>
        }
      }
      @case ('unavailable') {
        <section aria-labelledby="account-heading" class="max-w-xl pt-12 sm:pt-20">
          <h1 id="account-heading" class="type-wide text-2xl sm:text-3xl">
            Prijava trenutno ni mogoča
          </h1>
          <p class="mt-4 text-lg text-slate">
            Strežnik za prijavo se ne odziva, zato vašega računa ne moremo prikazati. Dražbe lahko
            še vedno pregledujete. Osvežite stran čez nekaj minut.
          </p>
        </section>
      }
    }
  `,
})
export default class AccountPage {
  protected readonly auth = inject(Auth);
  protected readonly tenant = inject(TENANT);
  protected readonly roles = ROLE_DESCRIPTIONS;
}
