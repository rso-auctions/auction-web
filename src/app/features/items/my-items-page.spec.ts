import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, AuthStatus } from '../../core/auth/auth';
import { Item } from './items.api';
import MyItemsPage from './my-items-page';

describe('MyItemsPage', () => {
  let fixture: ComponentFixture<MyItemsPage>;
  let http: HttpTestingController;
  const maySell = signal(true);
  const status = signal<AuthStatus>('signed-in');

  const item = (overrides: Partial<Item>): Item => ({
    id: 'item-1',
    title: 'Vespa Primavera 125',
    description: null,
    categoryId: 'vehicles',
    categoryCode: 'VEHICLES',
    status: 'DRAFT',
    rejectionReason: null,
    submittedAt: null,
    thumbnailUrl: null,
    photoUrl: null,
    photoCheck: null,
    updatedAt: '2026-12-20T10:00:00Z',
    version: 3,
    ...overrides,
  });

  beforeEach(() => {
    maySell.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { status, maySell, signIn: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function open() {
    fixture = TestBed.createComponent(MyItemsPage);
    TestBed.tick();
  }

  afterEach(() => http.verify());

  const page = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    page().querySelector(`button[aria-label^="${label}"]`) as HTMLButtonElement;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }
  async function answer(items: Item[]) {
    http.expectOne('/catalog/api/v1/me/items').flush(items);
    await settle();
  }

  it('groups the items by what they need, with the reason of a rejection', async () => {
    open();
    await answer([
      item({ id: 'a', title: 'Osnutek' }),
      item({ id: 'b', title: 'Odobren', status: 'APPROVED' }),
      item({ id: 'c', title: 'Zavrnjen', status: 'REJECTED', rejectionReason: 'Dodajte letnik.' }),
    ]);
    const headings = [...page().querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Zavrnjeni', 'Odobreni', 'Osnutki']);
    expect(page().textContent).toContain('Dodajte letnik.');
    expect(page().querySelector('a[href="/moji-predmeti/b/drazba"]')).not.toBeNull();
  });

  it('submits the version on screen and shows the answer without reading the list again', async () => {
    open();
    await answer([item({})]);
    button('Pošlji v pregled').click();
    const request = http.expectOne('/catalog/api/v1/items/item-1/submit');
    expect(request.request.body).toEqual({ version: 3 });
    request.flush(item({ status: 'PENDING_REVIEW', version: 4 }));
    await settle();
    expect(page().querySelector('h2')?.textContent).toBe('V pregledu');
    expect(page().querySelector('[role=status]')?.textContent).toContain('je poslan v pregled');

    button('Umakni').click();
    const withdraw = http.expectOne('/catalog/api/v1/items/item-1/withdraw');
    expect(withdraw.request.body).toEqual({ version: 4 });
    withdraw.flush(item({ version: 5 }));
    await settle();
    expect(page().querySelector('h2')?.textContent).toBe('Osnutki');
  });

  it('deletes only what the user confirms', async () => {
    open();
    await answer([item({})]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    button('Izbriši').click();
    http.expectNone('/catalog/api/v1/items/item-1');
    confirm.mockReturnValue(true);
    button('Izbriši').click();
    http.expectOne({ method: 'DELETE', url: '/catalog/api/v1/items/item-1' }).flush(null);
    await settle();
    expect(page().textContent).toContain('Predmetov še nimate');
    confirm.mockRestore();
  });

  it('explains a refused change and shows the current state, or that it may be out of date', async () => {
    open();
    await answer([item({})]);
    const refuse = async () => {
      button('Pošlji v pregled').click();
      http
        .expectOne('/catalog/api/v1/items/item-1/submit')
        .flush({ code: 'VERSION_CONFLICT' }, { status: 409, statusText: 'Conflict' });
      await settle();
    };
    await refuse();
    expect(page().querySelector('[role=alert]')?.textContent).toContain('medtem spremenil');
    http
      .expectOne('/catalog/api/v1/me/items')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(page().textContent).toContain('je morda zastarel');
    expect(button('Pošlji v pregled').disabled).toBe(false);

    await refuse();
    await answer([item({ status: 'APPROVED' })]);
    expect(page().querySelector('h2')?.textContent).toBe('Odobreni');
    expect(page().textContent).not.toContain('je morda zastarel');
  });

  it('asks for nothing when the account may not sell', () => {
    maySell.set(false);
    open();
    http.expectNone('/catalog/api/v1/me/items');
    expect(page().textContent).toContain('ne more prodajati');
    expect(page().textContent).not.toContain('Dodaj predmet');
  });
});
