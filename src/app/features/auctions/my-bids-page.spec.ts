import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeSl from '@angular/common/locales/sl';
import { LOCALE_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, AuthStatus } from '../../core/auth/auth';
import { AuctionSummary, MyBid } from './auctions.api';
import MyBidsPage from './my-bids-page';

describe('MyBidsPage', () => {
  let fixture: ComponentFixture<MyBidsPage>;
  let http: HttpTestingController;
  const mayBid = signal(true);
  const status = signal<AuthStatus>('signed-in');
  let idle: boolean;

  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const bid = (auction: Partial<AuctionSummary>, leading: boolean): MyBid => ({
    auction: {
      id: crypto.randomUUID(),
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
      ...auction,
    },
    bidder: 1,
    maxAmount: 2300,
    leading,
    lastBidAt: inMinutes(-5),
  });

  beforeAll(() => registerLocaleData(localeSl));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    mayBid.set(true);
    status.set('signed-in');
    idle = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'sl' },
        { provide: Auth, useValue: { status, mayBid, isIdle: () => idle, signIn: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyBidsPage);
    TestBed.tick();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const page = () => fixture.nativeElement as HTMLElement;

  /** Resources take an answer over asynchronously. */
  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }
  async function answer(bids: MyBid[] | 'error') {
    const request = http.expectOne('/auction/api/v1/my-bids');
    if (bids === 'error') {
      request.flush(null, { status: 503, statusText: 'Service Unavailable' });
    } else {
      request.flush(bids);
    }
    await settle();
  }

  it('shows where the user stands, running auctions first and the next to end on top', async () => {
    await answer([
      bid({ title: 'Končana', status: 'ENDED', outcome: 'SOLD' }, true),
      bid({ title: 'Pozna', endsAt: inMinutes(900) }, true),
      bid({ title: 'Zgodnja', endsAt: inMinutes(30) }, false),
    ]);
    const rows = [...page().querySelectorAll('li')].map((row) => row.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Zgodnja');
    expect(rows[0]).toContain('Vodi nekdo drug');
    expect(rows[1]).toContain('Vodite');
    expect(rows[1]).toContain('2.300,00');
    expect(rows[2]).toContain('Dobili ste');
  });

  it('asks again while an auction runs, and keeps the list when that fails', async () => {
    await answer([bid({}, true)]);
    vi.advanceTimersByTime(15_000);
    TestBed.tick();
    expect(page().textContent).toContain('Vodite');
    await answer('error');
    expect(page().textContent).toContain('Vodite');
    expect(page().textContent).toContain('Osveževanje trenutno ne deluje');

    vi.advanceTimersByTime(15_000);
    TestBed.tick();
    await answer([bid({}, false)]);
    expect(page().textContent).toContain('Vodi nekdo drug');
    expect(page().textContent).not.toContain('Osveževanje');
  });

  it('does not ask again when every auction is over', async () => {
    await answer([bid({ status: 'ENDED', outcome: 'RESERVE_NOT_MET' }, true)]);
    expect(page().textContent).toContain('Neprodano');
    vi.advanceTimersByTime(60_000);
    TestBed.tick();
    http.expectNone('/auction/api/v1/my-bids');
  });

  it('says so when there are no bids, the service is down, or the user may not bid', async () => {
    await answer('error');
    expect(page().querySelector('[role=alert]')).not.toBeNull();
    (page().querySelector('[role=alert] button') as HTMLButtonElement).click();
    TestBed.tick();
    await answer([]);
    expect(page().textContent).toContain('Licitirali še niste');

    mayBid.set(false);
    TestBed.tick();
    expect(page().textContent).toContain('ne more licitirati');

    // The session ended: the account may bid as before.
    status.set('signed-out');
    TestBed.tick();
    expect(page().textContent).not.toContain('ne more licitirati');
    expect(page().textContent).toContain('Niste več prijavljeni');
  });

  it('does not call a lead below the hidden minimum good news', async () => {
    await answer([bid({ reserve: 'NOT_MET' }, true)]);
    expect(page().querySelector('li')?.textContent).toContain('najnižja cena prodajalca še ni');
    expect(page().querySelector('li .text-accent-ink')).toBeNull();
  });

  it('asks only while somebody looks, and at once when they come back', async () => {
    await answer([bid({}, true)]);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(60_000);
    TestBed.tick();
    http.expectNone('/auction/api/v1/my-bids');

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    TestBed.tick();
    await answer([bid({}, false)]);
    expect(page().textContent).toContain('Vodi nekdo drug');

    idle = true;
    vi.advanceTimersByTime(60_000);
    TestBed.tick();
    http.expectNone('/auction/api/v1/my-bids');
    hidden.mockRestore();
  });
});
