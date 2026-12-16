import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeSl from '@angular/common/locales/sl';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TENANT } from '../../core/tenant/tenant';
import AuctionsPage from './auctions-page';
import { AuctionSummary } from './auctions.api';

describe('AuctionsPage', () => {
  let fixture: ComponentFixture<AuctionsPage>;
  let http: HttpTestingController;

  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const auction = (overrides: Partial<AuctionSummary>): AuctionSummary => ({
    id: crypto.randomUUID(),
    itemId: crypto.randomUUID(),
    title: 'Volkswagen Golf 1.6 TDI, 2014',
    status: 'ACTIVE',
    currentPrice: 4500,
    currency: 'EUR',
    endsAt: inMinutes(42),
    ...overrides,
  });

  beforeAll(() => registerLocaleData(localeSl));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'sl' },
        { provide: TENANT, useValue: { id: 'avto', name: 'Avto dražbe', accent: '#0f5b45' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuctionsPage);
    // Not whenStable(): it waits for the pending requests, which the tests answer themselves.
    TestBed.tick();
  });

  afterEach(() => fixture.destroy());

  async function respond(
    auctions: AuctionSummary[] | 'error',
    categories = [] as { name: string }[],
  ) {
    const auctionsRequest = http.expectOne('/auction/api/v1/auctions');
    if (auctions === 'error') {
      auctionsRequest.flush(null, { status: 503, statusText: 'Service Unavailable' });
    } else {
      auctionsRequest.flush(auctions);
    }
    http.expectOne('/catalog/api/v1/categories').flush(categories);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('features the running auction that ends first, with its price and countdown', async () => {
    const page = await respond([
      auction({ title: 'Volkswagen Golf 1.6 TDI, 2014', endsAt: inMinutes(42) }),
      auction({ title: 'Vespa Primavera 125, 2021', endsAt: inMinutes(60 * 30) }),
    ]);

    expect(page.querySelector('h1')?.textContent).toContain('Volkswagen Golf 1.6 TDI, 2014');
    const figures = page.querySelectorAll('dd');
    expect(figures[0]?.textContent).toContain('4.500,00');
    expect(figures[1]?.textContent).toMatch(/00:4[12]:\d\d/);
    expect(figures[1]?.classList).toContain('text-soon');
    expect(page.querySelectorAll('li')).toHaveLength(2);
  });

  it('skips an auction whose end has passed, which shows as closing in the list', async () => {
    const page = await respond([
      auction({ title: 'Volkswagen Golf 1.6 TDI, 2014', endsAt: inMinutes(-5) }),
      auction({ title: 'Vespa Primavera 125, 2021', endsAt: inMinutes(60 * 30) }),
    ]);

    expect(page.querySelector('h1')?.textContent).toContain('Vespa Primavera 125, 2021');
    expect(page.querySelectorAll('dd')[1]?.textContent).toContain('1 dan 6 h');
    expect(page.querySelectorAll('li')[0]?.textContent).toContain('Zaključuje se');
  });

  it('shows the house name when no auction is running', async () => {
    const page = await respond([auction({ status: 'SCHEDULED', endsAt: inMinutes(600) })]);

    expect(page.querySelector('h1')?.textContent).toContain('Avto dražbe');
    expect(page.textContent).toContain('Trenutno ni nobene dražbe v teku');
    expect(page.querySelector('li')?.textContent).toContain('Načrtovana');
  });

  it('names the categories of catalog-service', async () => {
    const page = await respond(
      [],
      [{ name: 'Vozila' }, { name: 'Motorji' }, { name: 'Rezervni deli' }],
    );

    expect(page.textContent).toContain('Dražimo v kategorijah Vozila, Motorji in Rezervni deli.');
  });

  it('says so when the house has no auctions yet', async () => {
    const page = await respond([]);

    expect(page.textContent).toContain('Ta dražbena hiša še nima nobene dražbe.');
    expect(page.textContent).not.toContain('Trenutno ni nobene dražbe v teku');
  });

  it('explains a failure of auction-service and offers to try again', async () => {
    const page = await respond('error');

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'Dražb ni bilo mogoče naložiti.',
    );
    (page.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    TestBed.tick();
    http.expectOne('/auction/api/v1/auctions').flush([]);
  });
});
