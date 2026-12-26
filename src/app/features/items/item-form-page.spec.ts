import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Auth, AuthStatus } from '../../core/auth/auth';
import ItemFormPage from './item-form-page';
import { Item } from './items.api';

describe('ItemFormPage', () => {
  let fixture: ComponentFixture<ItemFormPage>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  const status = signal<AuthStatus>('signed-in');

  const stored: Item = {
    id: 'item-1',
    title: 'Golf',
    description: 'Rdeč',
    categoryId: 'vehicles',
    categoryCode: 'VEHICLES',
    status: 'DRAFT',
    rejectionReason: null,
    submittedAt: null,
    thumbnailUrl: null,
    photoUrl: null,
    photoCheck: null,
    updatedAt: '2026-12-20T10:00:00Z',
    version: 0,
  };

  beforeEach(() => {
    status.set('signed-in');
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { status, maySell: computed(() => status() === 'signed-in') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(ItemFormPage);
  });

  afterEach(() => http.verify());

  const page = () => fixture.nativeElement as HTMLElement;

  const alertText = () => page().querySelector('#form-error')?.textContent;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }
  async function open(id?: string) {
    fixture.componentRef.setInput('id', id);
    TestBed.tick();
    http
      .expectOne('/catalog/api/v1/categories')
      .flush([{ id: 'vehicles', code: 'VEHICLES', name: 'Vozila', description: null }]);
    await settle();
  }
  function type(selector: string, value: string, event = 'input') {
    const field = page().querySelector(selector) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event(event));
    TestBed.tick();
  }
  function submit() {
    page()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('does not add a second item when only the submission failed', async () => {
    await open();
    type('#title', '  Golf ');
    type('#category', 'vehicles', 'change');
    submit();
    const create = http.expectOne({ method: 'POST', url: '/catalog/api/v1/items' });
    expect(create.request.body).toEqual({
      title: 'Golf',
      description: null,
      categoryId: 'vehicles',
    });
    create.flush(stored);
    await settle();
    http
      .expectOne('/catalog/api/v1/items/item-1/submit')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(alertText()).toContain('Osnutek je shranjen, v pregled pa ni poslan');
    expect(TestBed.inject(Location).path()).toBe('/moji-predmeti/item-1');
    expect((page().querySelector('#title') as HTMLInputElement).value).toBe('  Golf ');

    submit();
    http
      .expectOne({ method: 'PUT', url: '/catalog/api/v1/items/item-1' })
      .flush({ ...stored, version: 1 });
    await settle();
    const again = http.expectOne('/catalog/api/v1/items/item-1/submit');
    expect(again.request.body).toEqual({ version: 1 });
    again.flush({ ...stored, status: 'PENDING_REVIEW', version: 2 });
    await settle();
    expect(navigate).toHaveBeenCalledWith('/moji-predmeti');
  });

  it('starts from the stored item and shows why it was rejected', async () => {
    await open('item-1');
    http
      .expectOne({ method: 'GET', url: '/catalog/api/v1/items/item-1' })
      .flush({ ...stored, status: 'REJECTED', rejectionReason: 'Dodajte letnik.' });
    await settle();
    expect(page().textContent).toContain('Dodajte letnik.');
    expect((page().querySelector('#title') as HTMLInputElement).value).toBe('Golf');
    expect((page().querySelector('#category') as HTMLSelectElement).value).toBe('vehicles');
  });

  it('asks for a title and a category before sending anything', async () => {
    await open();
    submit();
    TestBed.tick();
    expect(alertText()).toContain('Vnesite naslov');
    expect(page().querySelector('#title')?.getAttribute('aria-invalid')).toBe('true');
    http.expectNone('/catalog/api/v1/items');
  });

  it('does not offer changes of an item under review', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, status: 'PENDING_REVIEW' });
    await settle();
    expect(page().querySelector('form')).toBeNull();
    expect(page().textContent).toContain('ni mogoče spreminjati');
  });

  it('warns that an item may have been added when the answer is lost', async () => {
    await open();
    type('#title', 'Golf');
    type('#category', 'vehicles', 'change');
    submit();
    http.expectOne('/catalog/api/v1/items').error(new ProgressEvent('error'));
    await settle();
    expect(alertText()).toContain('Ne vemo, ali je predmet shranjen');
  });

  it('keeps the typed text when the item has changed, and saves over it only on a second try', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    type('#title', 'Golf 7');
    submit();
    http
      .expectOne({ method: 'PUT', url: '/catalog/api/v1/items/item-1' })
      .flush({ code: 'VERSION_CONFLICT' }, { status: 409, statusText: 'Conflict' });
    await settle();
    http
      .expectOne({ method: 'GET', url: '/catalog/api/v1/items/item-1' })
      .flush({ ...stored, title: 'Golf 6', version: 5 });
    await settle();
    expect(alertText()).toContain('Vaše besedilo je še tukaj');
    expect((page().querySelector('#title') as HTMLInputElement).value).toBe('Golf 7');

    submit();
    const update = http.expectOne({ method: 'PUT', url: '/catalog/api/v1/items/item-1' });
    expect(update.request.body).toMatchObject({ title: 'Golf 7', version: 5 });
    update.flush({ ...stored, version: 6 });
    await settle();
    http.expectOne('/catalog/api/v1/items/item-1/submit').flush(stored);
    await settle();
  });

  it('works on when the categories cannot be read, and offers to try again', async () => {
    fixture.componentRef.setInput('id', undefined);
    TestBed.tick();
    http
      .expectOne('/catalog/api/v1/categories')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(page().textContent).toContain('Kategorij ni bilo mogoče naložiti');
    expect(page().querySelector('#description')).not.toBeNull();
  });

  it('gives the typed text back after the session has ended and the user signed in again', async () => {
    await open();
    type('#title', 'Golf');
    status.set('signed-out');
    TestBed.tick();
    expect(page().textContent).toContain('Vaše besedilo smo shranili');

    status.set('signed-in');
    fixture.destroy();
    fixture = TestBed.createComponent(ItemFormPage);
    await open();
    expect((page().querySelector('#title') as HTMLInputElement).value).toBe('Golf');
    expect(sessionStorage.length).toBe(0);
  });

  function choose(file: File) {
    const field = page().querySelector('#photo') as HTMLInputElement;
    Object.defineProperty(field, 'files', { value: [file], configurable: true });
    field.dispatchEvent(new Event('change'));
    TestBed.tick();
  }
  const jpeg = (size = 10) => new File([new Uint8Array(size)], 'golf.jpg', { type: 'image/jpeg' });

  it('uploads the photo after saving the item and before submitting it', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    const photo = jpeg();
    choose(photo);
    submit();
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 1 });
    await settle();

    const upload = http.expectOne('/catalog/api/v1/items/item-1/photo?version=1');
    expect(upload.request.body).toBe(photo);
    expect(upload.request.headers.get('Content-Type')).toBe('image/jpeg');
    upload.flush({ ...stored, version: 2 });
    await settle();

    const review = http.expectOne('/catalog/api/v1/items/item-1/submit');
    expect(review.request.body).toEqual({ version: 2 });
    review.flush(stored);
    await settle();
    expect(navigate).toHaveBeenCalledWith('/moji-predmeti');
  });

  it('keeps the photo for the next attempt when only its upload failed', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    choose(jpeg());
    submit();
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 1 });
    await settle();
    http
      .expectOne('/catalog/api/v1/items/item-1/photo?version=1')
      .flush({ code: 'PHOTOS_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    // It asks whether the photo is there after all.
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 1 });
    await settle();
    expect(alertText()).toContain('Osnutek je shranjen, fotografija pa ne.');
    expect(navigate).not.toHaveBeenCalled();

    submit();
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 1 });
    await settle();
    http.expectOne('/catalog/api/v1/items/item-1/photo?version=1').flush(stored);
    await settle();
    http.expectOne('/catalog/api/v1/items/item-1/submit').flush(stored);
    await settle();
  });

  it('asks the item whether the photo has arrived when the answer is lost', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    choose(jpeg());
    submit();
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 1 });
    await settle();
    http
      .expectOne('/catalog/api/v1/items/item-1/photo?version=1')
      .error(new ProgressEvent('error'));
    await settle();
    http.expectOne('/catalog/api/v1/items/item-1').flush({ ...stored, version: 2, photoUrl: '/p' });
    await settle();
    const review = http.expectOne('/catalog/api/v1/items/item-1/submit');
    expect(review.request.body).toEqual({ version: 2 });
    review.flush(stored);
    await settle();
  });

  it('does not submit an item without the photo that was refused', async () => {
    await open('item-1');
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    choose(jpeg(5 * 1024 * 1024 + 1));
    submit();
    await settle();
    expect(alertText()).toContain('Izberite drugo fotografijo');
    // The seller has read it; the second time is a decision.
    submit();
    http.expectOne('/catalog/api/v1/items/item-1').flush(stored);
    await settle();
    http.expectOne('/catalog/api/v1/items/item-1/submit').flush(stored);
    await settle();
  });

  it('says that the photo has to be chosen again after a new sign-in', async () => {
    await open();
    type('#title', 'Golf');
    choose(jpeg());
    status.set('signed-out');
    TestBed.tick();
    expect(page().textContent).toContain('Fotografijo boste morali izbrati znova');
  });

  it('refuses a file that catalog-service would refuse', async () => {
    await open();
    choose(jpeg(5 * 1024 * 1024 + 1));
    expect(page().querySelector('#photo-error')?.textContent).toContain('večja od 5 MB');
    choose(new File(['x'], 'golf.pdf', { type: 'application/pdf' }));
    expect(page().querySelector('#photo-error')?.textContent).toContain('JPEG, PNG ali WebP');
  });
});
