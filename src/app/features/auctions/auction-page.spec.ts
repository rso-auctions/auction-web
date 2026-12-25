import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeSl from '@angular/common/locales/sl';
import { computed, LOCALE_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, AuthStatus } from '../../core/auth/auth';
import { TENANT } from '../../core/tenant/tenant';
import AuctionPage from './auction-page';
import { AuctionSummary, BidView, MyBid } from './auctions.api';

/** Stands in for the browser's EventSource; the test sends what the service would. */
class FakeEventSource {
  static readonly CLOSED = 2;
  static latest: FakeEventSource;
  readyState = 1;
  onopen?: () => void;
  onerror?: () => void;
  private listener?: (event: { data: string }) => void;

  constructor(readonly url: string) {
    FakeEventSource.latest = this;
  }
  addEventListener(_: string, listener: (event: { data: string }) => void) {
    this.listener = listener;
  }
  close() {
    this.readyState = FakeEventSource.CLOSED;
  }
  send(auction: AuctionSummary) {
    this.onopen?.();
    this.listener?.({ data: JSON.stringify(auction) });
  }
  fail() {
    this.readyState = FakeEventSource.CLOSED;
    this.onerror?.();
  }
}

describe('AuctionPage', () => {
  let fixture: ComponentFixture<AuctionPage>;
  let http: HttpTestingController;
  const status = signal<AuthStatus>('signed-in');

  const URL = '/auction/api/v1/auctions/auction-1';
  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const auction = (overrides: Partial<AuctionSummary> = {}): AuctionSummary => ({
    id: 'auction-1',
    itemId: 'item-1',
    title: 'Vespa Primavera 125',
    status: 'ACTIVE',
    outcome: null,
    currentPrice: 1800,
    minimumNextBid: 1810,
    currency: 'EUR',
    bidCount: 1,
    reserve: 'NONE',
    startsAt: inMinutes(-600),
    endsAt: inMinutes(600),
    ...overrides,
  });
  const mine = (overrides: Partial<MyBid> = {}): MyBid => ({
    auction: auction(),
    bidder: 1,
    maxAmount: 2300,
    leading: true,
    lastBidAt: inMinutes(-5),
    ...overrides,
  });

  beforeAll(() => registerLocaleData(localeSl));

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    status.set('signed-in');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'sl' },
        { provide: TENANT, useValue: { id: 'avto', name: 'Avto dražbe', accent: '#0f5b45' } },
        {
          provide: Auth,
          useValue: {
            status,
            wrongTenant: signal(false),
            mayBid: computed(() => status() === 'signed-in'),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuctionPage);
    fixture.componentRef.setInput('id', 'auction-1');
    TestBed.tick();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  /** Lets resources take over their answers and the page react to them. */
  async function settle() {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    }
  }

  async function answer(answers: { auction?: AuctionSummary; bids?: BidView[]; mine?: MyBid[] }) {
    if (answers.auction) {
      http.expectOne(URL).flush(answers.auction);
    }
    http.match(`${URL}/bids`).forEach((r) => r.flush(answers.bids ?? []));
    http
      .match((r) => r.url === '/auction/api/v1/my-bids')
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush(answers.mine ?? []));
    await settle();
    http.match('/catalog/graphql').forEach((r) => r.flush({ data: { item: null } }));
    await settle();
  }

  const page = () => fixture.nativeElement as HTMLElement;

  async function bid(text: string) {
    const input = page().querySelector('input') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await settle();
    (page().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();
  }

  it('shows a new price as it arrives, and that the user no longer leads', async () => {
    await answer({ auction: auction(), mine: [mine()] });
    expect(page().textContent).toContain('1.800,00');
    expect(page().textContent).toContain('Vodite');
    expect(FakeEventSource.latest.url).toBe('/auction/api/v1/live/auctions/auction-1');

    FakeEventSource.latest.send(auction({ currentPrice: 2310, bidCount: 2 }));
    await settle();
    expect(page().textContent).toContain('2.310,00');
    // The answer about the user is older than the price on screen.
    expect(page().textContent).not.toContain('Vodite');
    expect(page().textContent).toContain('Preverjam');

    const now = auction({ currentPrice: 2310, bidCount: 2 });
    await answer({ mine: [mine({ auction: now, leading: false })] });
    expect(page().textContent).toContain('Vodi nekdo drug');
  });

  it('bids the amount the button names', async () => {
    await answer({ auction: auction() });
    await bid('2.300');
    expect(page().querySelector('form button')?.textContent).toContain('2.300,00');

    const request = http.expectOne(`${URL}/bids`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ maxAmount: 2300 });
    request.flush({});
    await settle();
    await answer({ mine: [mine()] });
    expect(page().textContent).toContain('Vodite');
  });

  it('refuses an amount that is too low without asking the service', async () => {
    await answer({ auction: auction() });
    await bid('1805');
    http.expectNone(`${URL}/bids`);
    expect(page().querySelector('[role="alert"]')?.textContent).toContain('prenizek');
  });

  it('explains why the service refused a bid', async () => {
    await answer({ auction: auction() });
    await bid('1810');
    http
      .expectOne(`${URL}/bids`)
      .flush({ code: 'BID_TOO_LOW' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(page().querySelector('[role="alert"]')?.textContent).toContain('Znesek je prenizek');
  });

  it('tells the winner, and stops listening once the auction is over', async () => {
    await answer({ auction: auction(), mine: [mine()] });
    FakeEventSource.latest.send(
      auction({ status: 'ENDED', outcome: 'SOLD', minimumNextBid: null, endsAt: inMinutes(-1) }),
    );
    await settle();
    await answer({ mine: [mine()] });

    expect(page().textContent).toContain('Dražbo ste dobili');
    expect(page().querySelector('form')).toBeNull();
    expect(FakeEventSource.latest.readyState).toBe(FakeEventSource.CLOSED);
  });

  it('claims no victory before it knows about the last bids', async () => {
    await answer({ auction: auction(), mine: [mine()] });
    const end = auction({ status: 'ENDED', outcome: 'SOLD', bidCount: 4, currentPrice: 2900 });
    FakeEventSource.latest.send(end);
    await settle();
    expect(page().textContent).not.toContain('Dražbo ste dobili');

    await answer({ mine: [mine({ auction: end, leading: false })] });
    expect(page().textContent).toContain('Dobil jo je nekdo drug');
  });

  it('keeps the form, closed, until the result is known', async () => {
    await answer({ auction: auction({ endsAt: inMinutes(-0.01) }) });
    expect(page().textContent).toContain('Zaključuje se');
    expect((page().querySelector('form button') as HTMLButtonElement).disabled).toBe(true);

    // Soft close: a last bid of someone else extended the auction.
    FakeEventSource.latest.send(auction({ bidCount: 2, endsAt: inMinutes(2) }));
    await settle();
    expect((page().querySelector('form button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('says that the price may be old only after the connection was lost', async () => {
    await answer({ auction: auction() });
    expect(page().textContent).not.toContain('Povezava v živo');
    FakeEventSource.latest.fail();
    await settle();
    expect(page().textContent).toContain('Povezava v živo je prekinjena');
  });

  it('asks a visitor to sign in, and asks nothing about their bids', async () => {
    status.set('signed-out');
    TestBed.tick();
    expect(http.match((r) => r.url === '/auction/api/v1/my-bids').every((r) => r.cancelled)).toBe(
      true,
    );
    await answer({ auction: auction() });
    expect(page().textContent).toContain('Za licitiranje se prijavite');
  });

  it('says so when there is no such auction', async () => {
    http.expectOne(URL).flush(null, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(page().textContent).toContain('Te dražbe ni');
  });

  it('shows the photo beside the bidding, and the bidding also when the catalog is down', async () => {
    const image = () => (fixture.nativeElement as HTMLElement).querySelector('app-photo img');
    http.expectOne(URL).flush(auction());
    await settle();
    http.expectOne('/catalog/graphql').flush({
      data: {
        item: {
          id: 'item-1',
          title: 'Vespa Primavera 125',
          description: null,
          category: { code: 'VEHICLES', name: 'Vozila' },
          status: 'IN_AUCTION',
          thumbnailUrl: '/thumbnail',
          photoUrl: '/large',
          approvedAt: null,
        },
      },
    });
    await settle();
    expect(image()?.getAttribute('src')).toBe('/large');
    expect(image()?.getAttribute('alt')).toBe('Vespa Primavera 125');

    fixture.destroy();
    fixture = TestBed.createComponent(AuctionPage);
    fixture.componentRef.setInput('id', 'auction-1');
    TestBed.tick();
    http.match(URL).forEach((r) => r.flush(auction()));
    await settle();
    http
      .expectOne('/catalog/graphql')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(image()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-bid-panel')).not.toBeNull();
  });
});
