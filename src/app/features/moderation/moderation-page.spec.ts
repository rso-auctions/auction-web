import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeSl from '@angular/common/locales/sl';
import { LOCALE_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth, AuthStatus } from '../../core/auth/auth';
import { Item } from '../items/items.api';
import ModerationPage from './moderation-page';

describe('ModerationPage', () => {
  let fixture: ComponentFixture<ModerationPage>;
  let http: HttpTestingController;
  const mayModerate = signal(true);
  const status = signal<AuthStatus>('signed-in');
  const QUEUE = '/catalog/api/v1/moderation/items';

  const item = (id: string, title: string): Item => ({
    id,
    title,
    description: 'Letnik 2016.',
    categoryId: 'vehicles',
    categoryCode: 'VEHICLES',
    status: 'PENDING_REVIEW',
    rejectionReason: null,
    submittedAt: '2026-12-20T10:00:00Z',
    thumbnailUrl: null,
    photoUrl: null,
    photoCheck: null,
    updatedAt: '2026-12-20T10:00:00Z',
    version: 1,
  });

  beforeAll(() => registerLocaleData(localeSl));

  beforeEach(() => {
    mayModerate.set(true);
    status.set('signed-in');
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LOCALE_ID, useValue: 'sl' },
        { provide: Auth, useValue: { status, mayModerate, signIn: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const page = () => fixture.nativeElement as HTMLElement;
  const titles = () => [...page().querySelectorAll('h2')].map((h) => h.textContent);
  const button = (label: string) =>
    page().querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;

  const reason = () => page().querySelector('textarea');
  function write(text: string) {
    reason()!.value = text;
    reason()!.dispatchEvent(new Event('input'));
    TestBed.tick();
  }
  function submit() {
    page()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    TestBed.tick();
  }
  function click(label: string) {
    button(label).click();
    TestBed.tick();
  }

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }
  async function open(items: Item[]) {
    fixture = TestBed.createComponent(ModerationPage);
    TestBed.tick();
    http
      .expectOne('/catalog/api/v1/categories')
      .flush([{ id: 'vehicles', code: 'VEHICLES', name: 'Vozila', description: null }]);
    http.expectOne(QUEUE).flush(items);
    await settle();
  }

  it('passes on what the automatic check found, and still lets the moderator decide', async () => {
    const photo = { photoUrl: '/catalog/photo' };
    await open([
      item('a', 'Brez fotografije'),
      { ...item('b', 'Nož'), ...photo, photoCheck: { status: 'FLAGGED', concerns: ['VIOLENCE'] } },
      { ...item('c', 'Golf'), ...photo, photoCheck: { status: 'CLEAR', concerns: [] } },
      { ...item('d', 'Vespa'), ...photo, photoCheck: { status: 'NOT_CHECKED', concerns: [] } },
    ]);
    const texts = [...page().querySelectorAll('article')].map((article) => article.textContent);
    expect(texts[0]).not.toContain('Samodejni');
    expect(texts[1]).toContain('Samodejni pregled opozarja: nasilje.');
    expect(texts[2]).toContain('ni našel spornega');
    expect(texts[3]).toContain('ni bila samodejno pregledana');
    expect(button('Odobri: Nož').disabled).toBe(false);
  });

  it('approves the version on screen and takes the item off the list', async () => {
    await open([item('a', 'Golf'), item('b', 'Vespa')]);
    expect(page().textContent).toContain('Vozila');
    button('Odobri: Golf').click();
    const request = http.expectOne(`${QUEUE}/a/approve`);
    expect(request.request.body).toEqual({ version: 1 });
    request.flush({ ...item('a', 'Golf'), status: 'APPROVED' });
    await settle();
    expect(titles()).toEqual(['Vespa']);
    expect(page().querySelector('[role=status]')?.textContent).toContain('»Golf« je odobren');
  });

  it('rejects only with a reason', async () => {
    await open([item('a', 'Golf')]);
    button('Zavrni: Golf').click();
    TestBed.tick();
    write('   ');
    submit();
    http.expectNone(`${QUEUE}/a/reject`);
    expect(page().querySelector('form [role=alert]')?.textContent).toContain('Vpišite razlog');

    write(' Dodajte letnik. ');
    submit();
    const request = http.expectOne(`${QUEUE}/a/reject`);
    expect(request.request.body).toEqual({ version: 1, reason: 'Dodajte letnik.' });
    request.flush({ ...item('a', 'Golf'), status: 'REJECTED' });
    await settle();
    expect(titles()).toEqual([]);
    expect(page().textContent).toContain('Noben predmet ne čaka');
  });

  it('reads the list again when the item has changed in the meantime', async () => {
    await open([item('a', 'Golf')]);
    button('Odobri: Golf').click();
    http
      .expectOne(`${QUEUE}/a/approve`)
      .flush({ code: 'INVALID_STATUS_TRANSITION' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(page().querySelector('[role=alert]')?.textContent).toContain('Odločitev ni shranjena');
    http.expectOne(QUEUE).flush([]);
    await settle();
    expect(titles()).toEqual([]);
  });

  it('asks for no items when the account is not a moderator', () => {
    mayModerate.set(false);
    fixture = TestBed.createComponent(ModerationPage);
    TestBed.tick();
    http.expectOne('/catalog/api/v1/categories').flush([]);
    http.expectNone(QUEUE);
    expect(page().textContent).toContain('nima pravice za pregled');
  });

  it('keeps a reason while another item is decided or opened, and when saving fails', async () => {
    await open([item('a', 'Golf'), item('b', 'Vespa'), item('c', 'Clio')]);
    click('Zavrni: Golf');
    write('Dodajte letnik.');
    click('Odobri: Vespa');
    http.expectOne(`${QUEUE}/b/approve`).flush(item('b', 'Vespa'));
    await settle();
    expect(reason()?.value).toBe('Dodajte letnik.');

    click('Zavrni: Clio');
    expect(reason()?.value).toBe('');
    click('Zavrni: Golf');
    expect(reason()?.value).toBe('Dodajte letnik.');

    submit();
    const buttons = [...page().querySelectorAll('button')];
    expect(buttons.every((b) => b.disabled)).toBe(true);
    http
      .expectOne(`${QUEUE}/a/reject`)
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    http.expectOne(QUEUE).flush([item('a', 'Golf')]);
    await settle();
    expect(page().querySelector('[role=alert]')?.textContent).toContain('Ne vemo');
    expect(reason()?.value).toBe('Dodajte letnik.');
  });

  it('gives the reason back after the session has ended and the moderator signed in again', async () => {
    await open([item('a', 'Golf')]);
    click('Zavrni: Golf');
    write('Dodajte letnik.');
    status.set('signed-out');
    mayModerate.set(false);
    TestBed.tick();
    expect(page().textContent).toContain('Vaše besedilo smo shranili');

    status.set('signed-in');
    mayModerate.set(true);
    fixture.destroy();
    await open([item('a', 'Golf')]);
    expect(reason()?.value).toBe('Dodajte letnik.');
  });
});
