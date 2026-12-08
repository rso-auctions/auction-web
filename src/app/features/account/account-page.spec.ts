import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth, AuthStatus, UserProfile } from '../../core/auth/auth';
import { TENANT } from '../../core/tenant/tenant';
import AccountPage from './account-page';

describe('AccountPage', () => {
  const ana: UserProfile = {
    username: 'ana',
    name: 'Ana Novak',
    email: 'ana@example.com',
    tenant: 'avto',
    roles: ['bidder', 'seller'],
  };

  async function render(status: AuthStatus, user: UserProfile | null, wrongTenant = false) {
    const signOut = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Auth,
          useValue: {
            status: signal(status),
            user: signal(user),
            wrongTenant: signal(wrongTenant),
            signOut,
          },
        },
        { provide: TENANT, useValue: { id: 'avto', name: 'Avto dražbe', accent: '#0f5b45' } },
      ],
    });
    const fixture = TestBed.createComponent(AccountPage);
    await fixture.whenStable();
    return { page: fixture.nativeElement as HTMLElement, signOut };
  }

  it('shows the user, the house and what the roles allow', async () => {
    const { page } = await render('signed-in', ana);

    expect(page.querySelector('h1')?.textContent).toContain('Ana Novak');
    expect(page.textContent).toContain('ana, ana@example.com');
    expect(page.textContent).toContain('Avto dražbe');
    const roles = [...page.querySelectorAll('li')].map((li) => li.textContent);
    expect(roles).toHaveLength(2);
    expect(roles[0]).toContain('Licitiranje');
    expect(roles[1]).toContain('Prodaja');
  });

  it('points out an account of another house', async () => {
    const { page } = await render('signed-in', { ...ana, tenant: 'tech' }, true);

    expect(page.textContent).toContain('tech');
    expect(page.textContent).toContain('Ta stran pripada hiši Avto dražbe.');
  });

  it('signs out', async () => {
    const { page, signOut } = await render('signed-in', ana);

    (page.querySelector('button') as HTMLButtonElement).click();

    expect(signOut).toHaveBeenCalled();
  });

  it('explains that signing in is not possible while Keycloak is down', async () => {
    const { page } = await render('unavailable', null);

    expect(page.querySelector('h1')?.textContent).toContain('Prijava trenutno ni mogoča');
  });
});
