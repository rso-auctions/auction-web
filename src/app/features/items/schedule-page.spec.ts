import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { AuctionRules } from '../auctions/auctions.api';
import SchedulePage from './schedule-page';

describe('SchedulePage', () => {
  let fixture: ComponentFixture<SchedulePage>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { status: signal('signed-in'), maySell: signal(true) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(SchedulePage);
    fixture.componentRef.setInput('id', 'item-1');
    TestBed.tick();
    http
      .expectOne('/catalog/api/v1/items/item-1')
      .flush({ id: 'item-1', title: 'Golf', status: 'APPROVED', version: 2 });
  });

  afterEach(() => http.verify());

  async function rules(overrides: Partial<AuctionRules> = {}) {
    http.expectOne('/auction/api/v1/rules').flush({
      currency: 'EUR',
      minDuration: 'PT1H',
      maxDuration: 'PT336H',
      schedulingEnabled: true,
      ...overrides,
    });
    await settle();
  }

  const page = () => fixture.nativeElement as HTMLElement;
  const alert = () => page().querySelector('form [role=alert]')?.textContent;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }
  function type(selector: string, value: string) {
    const field = page().querySelector(selector) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }
  function submit() {
    page()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    TestBed.tick();
  }

  it('starts a seven-day auction by default and opens it', async () => {
    await rules();
    type('#starting-price', '1.250');
    submit();
    const request = http.expectOne('/auction/api/v1/auctions');
    const { endsAt, ...rest } = request.request.body;
    expect(rest).toEqual({ itemId: 'item-1', startingPrice: 1250, reservePrice: null });
    const days = (Date.parse(endsAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
    request.flush({ id: 'auction-1' });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/drazbe', 'auction-1']);
  });

  it('refuses what the service would refuse, without asking it', async () => {
    await rules();
    submit();
    expect(alert()).toContain('izklicno ceno');
    type('#starting-price', '1000');
    type('#reserve-price', '900');
    submit();
    expect(alert()).toContain('Najnižja prodajna cena');
    type('#reserve-price', 'nekaj');
    submit();
    expect(alert()).toContain('ni mogoče prebrati');
    type('#reserve-price', '');
    type('#ends-at', '');
    submit();
    expect(alert()).toContain('datum in uro');
    type('#ends-at', '2020-01-01T10:00');
    submit();
    expect(alert()).toContain('od 1 ure do 14 dni');
    http.expectNone('/auction/api/v1/auctions');
  });

  it('says when the catalog cannot confirm the item', async () => {
    await rules();
    type('#starting-price', '1000');
    submit();
    http
      .expectOne('/auction/api/v1/auctions')
      .flush({ code: 'CATALOG_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(alert()).toContain('čez nekaj sekund');
    expect(navigate).not.toHaveBeenCalled();
    await rules();
  });

  it('follows the rules of the house', async () => {
    await rules({ minDuration: 'PT30M', maxDuration: 'PT72H' });
    expect(page().textContent).toContain('od 30 minut do 3 dni');
    const end = (page().querySelector('#ends-at') as HTMLInputElement).value;
    expect(new Date(end).getTime() - Date.now()).toBeLessThanOrEqual(72 * 3_600_000);
  });

  it('says so at once when the house accepts no new auctions', async () => {
    await rules({ schedulingEnabled: false });
    expect(page().querySelector('form')).toBeNull();
    expect(page().textContent).toContain('ne sprejema novih dražb');
  });

  it('still works without the rules; the service decides then', async () => {
    http
      .expectOne('/auction/api/v1/rules')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    type('#starting-price', '1000');
    submit();
    http.expectOne('/auction/api/v1/auctions').flush({ id: 'auction-1' });
    await settle();
    expect(navigate).toHaveBeenCalled();
  });
});
