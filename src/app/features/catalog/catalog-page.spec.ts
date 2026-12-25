import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeSl from '@angular/common/locales/sl';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import CatalogPage, { itemCount } from './catalog-page';
import { CatalogItem, CatalogPage as Page } from './catalog.api';

describe('CatalogPage', () => {
  let fixture: ComponentFixture<CatalogPage>;
  let http: HttpTestingController;

  const item = (overrides: Partial<CatalogItem>): CatalogItem => ({
    id: crypto.randomUUID(),
    title: 'Volkswagen Golf 1.6 TDI, 2016',
    description: null,
    category: { code: 'VEHICLES', name: 'Vozila' },
    status: 'APPROVED',
    thumbnailUrl: null,
    photoUrl: null,
    approvedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  });
  const page = (items: CatalogItem[], overrides: Partial<Page> = {}): Page => ({
    items,
    page: 0,
    size: 20,
    totalCount: items.length,
    totalPages: items.length > 0 ? 1 : 0,
    hasNext: false,
    ...overrides,
  });

  /** Answers the pending GraphQL requests: the categories and the items. */
  async function answer(items: Page | { errors: { message: string }[] }) {
    for (const request of http.match('/catalog/graphql')) {
      const query: string = request.request.body.query;
      if (query.includes('categories')) {
        request.flush({ data: { categories: [{ id: '1', code: 'VEHICLES', name: 'Vozila' }] } });
      } else {
        request.flush('errors' in items ? items : { data: { items } });
      }
    }
    await fixture.whenStable();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeAll(() => registerLocaleData(localeSl));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'sl' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CatalogPage);
    fixture.detectChanges();
    TestBed.tick();
  });

  afterEach(() => http.verify());

  it('lists items with their category and status', async () => {
    await answer(
      page([
        item({}),
        item({ title: 'Vespa Primavera 125', status: 'IN_AUCTION', thumbnailUrl: '/vespa' }),
      ]),
    );
    const images = (fixture.nativeElement as HTMLElement).querySelectorAll('app-photo img');
    expect([...images].map((image) => image.getAttribute('src'))).toEqual(['/vespa']);
    expect(text()).toContain('2 predmeta');
    expect(text()).toContain('Volkswagen Golf 1.6 TDI, 2016');
    expect(text()).toContain('V dražbi');
    expect(text()).toContain('Vozila');
  });

  it('sends the filter from the URL as GraphQL variables', () => {
    fixture.componentRef.setInput('q', ' golf ');
    fixture.componentRef.setInput('kategorija', 'VEHICLES');
    fixture.componentRef.setInput('stanje', 'SOLD');
    fixture.componentRef.setInput('stran', '3');
    fixture.detectChanges();
    TestBed.tick();
    const requests = http.match('/catalog/graphql');
    const last = requests.at(-1)!.request.body.variables;
    expect(last).toEqual({
      categoryCode: 'VEHICLES',
      search: 'golf',
      statuses: ['SOLD'],
      page: 2,
      size: 20,
    });
    requests
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush({ data: { items: page([]), categories: [] } }));
  });

  it('ignores an unknown status and a broken page number', () => {
    fixture.componentRef.setInput('stanje', 'DRAFT');
    fixture.componentRef.setInput('stran', 'abc');
    fixture.detectChanges();
    TestBed.tick();
    const requests = http.match('/catalog/graphql');
    expect(requests.at(-1)!.request.body.variables).toEqual(
      expect.objectContaining({ statuses: null, page: 0 }),
    );
    requests
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush({ data: { items: page([]), categories: [] } }));
  });

  it('treats missing query parameters (undefined from the router) as no filter', () => {
    fixture.componentRef.setInput('q', undefined);
    fixture.componentRef.setInput('kategorija', undefined);
    fixture.componentRef.setInput('stanje', undefined);
    fixture.componentRef.setInput('stran', undefined);
    fixture.detectChanges();
    TestBed.tick();
    const requests = http.match('/catalog/graphql');
    expect(requests.at(-1)!.request.body.variables).toEqual({
      categoryCode: null,
      search: null,
      statuses: null,
      page: 0,
      size: 20,
    });
    expect((fixture.nativeElement as HTMLElement).querySelector('input')?.value).toBe('');
    requests
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush({ data: { items: page([]), categories: [] } }));
  });

  it('says so when nothing matches', async () => {
    await answer(page([]));
    expect(text()).toContain('Ni zadetkov');
    expect(text()).toContain('Katalog je še prazen');
  });

  it('shows an error when GraphQL answers with errors', async () => {
    await answer({ errors: [{ message: 'System error' }] });
    expect(text()).toContain('Kataloga ni bilo mogoče naložiti');
  });

  it('still shows the error box when the categories fail too', async () => {
    for (const request of http.match('/catalog/graphql')) {
      request.flush(null, { status: 503, statusText: 'Service Unavailable' });
    }
    await fixture.whenStable();
    expect(text()).toContain('Kataloga ni bilo mogoče naložiti');
    expect(text()).toContain('Vse kategorije');
  });

  it('says when the page is past the last one', async () => {
    await answer(page([], { page: 49, totalCount: 41, totalPages: 3 }));
    expect(text()).toContain('Te strani ni');
    expect(text()).toContain('Na prvo stran');
  });

  it('cuts a too long search or category from the URL to what the server accepts', () => {
    fixture.componentRef.setInput('q', 'a'.repeat(150));
    fixture.componentRef.setInput('kategorija', 'X'.repeat(65));
    fixture.detectChanges();
    TestBed.tick();
    const requests = http.match('/catalog/graphql');
    const variables = requests.at(-1)!.request.body.variables;
    expect(variables.search).toHaveLength(100);
    expect(variables.categoryCode).toBeNull();
    requests
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush({ data: { items: page([]), categories: [] } }));
  });

  it('offers paging when there is more than one page', async () => {
    await answer(page([item({})], { totalCount: 41, totalPages: 3, hasNext: true }));
    expect(text()).toContain('Stran 1 od 3');
  });
});

describe('itemCount', () => {
  it('follows the Slovenian plural by the last two digits', () => {
    expect([1, 2, 3, 4, 5, 11, 101, 102, 103, 111, 1000].map(itemCount)).toEqual([
      '1 predmet',
      '2 predmeta',
      '3 predmeti',
      '4 predmeti',
      '5 predmetov',
      '11 predmetov',
      '101 predmet',
      '102 predmeta',
      '103 predmeti',
      '111 predmetov',
      '1000 predmetov',
    ]);
  });
});
