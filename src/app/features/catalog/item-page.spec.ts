import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeSl from '@angular/common/locales/sl';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TENANT } from '../../core/tenant/tenant';
import { AuctionStatus } from '../auctions/auctions.api';
import { CatalogStatus } from './catalog.api';
import ItemPage from './item-page';

describe('ItemPage', () => {
  let fixture: ComponentFixture<ItemPage>;
  let http: HttpTestingController;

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
    fixture = TestBed.createComponent(ItemPage);
    fixture.componentRef.setInput('id', 'item-1');
    TestBed.tick();
  });

  afterEach(() => http.verify());

  async function answerItem(status: CatalogStatus) {
    http.expectOne('/catalog/graphql').flush({
      data: {
        item: {
          id: 'item-1',
          title: 'Vespa Primavera 125',
          description: null,
          category: { code: 'VEHICLES', name: 'Vozila' },
          status,
          thumbnailUrl: null,
          photoUrl: null,
          approvedAt: null,
        },
      },
    });
    // The resource takes the answer over asynchronously; only then does it ask for the auction.
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  async function answerAuction(status: AuctionStatus) {
    const request = http.expectOne((r) => r.url === '/auction/api/v1/auctions');
    expect(request.request.params.get('itemId')).toBe('item-1');
    expect(request.request.params.get('size')).toBe('1');
    const endsAt = new Date(Date.now() + 3_600_000).toISOString();
    request.flush({
      items: [
        { id: 'auction-1', itemId: 'item-1', status, currentPrice: 2310, currency: 'EUR', endsAt },
      ],
    });
    await fixture.whenStable();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent;

  it('shows the price of the auction the item is in', async () => {
    await answerItem('IN_AUCTION');
    await answerAuction('ACTIVE');
    expect(text()).toContain('2.310,00');
  });

  it('shows no price from an auction that has ended', async () => {
    await answerItem('IN_AUCTION');
    await answerAuction('ENDED');
    expect(text()).not.toContain('2.310,00');
  });

  it('asks for no auction when the item is in none', async () => {
    await answerItem('APPROVED');
    await fixture.whenStable();
    http.expectNone((r) => r.url === '/auction/api/v1/auctions');
    expect(text()).toContain('Vespa Primavera 125');
  });
});
