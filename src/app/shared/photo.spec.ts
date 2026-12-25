import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Photo } from './photo';

describe('Photo', () => {
  let fixture: ComponentFixture<Photo>;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(Photo);
  });
  afterEach(() => vi.useRealTimers());

  const image = () => (fixture.nativeElement as HTMLElement).querySelector('img');
  const text = () => (fixture.nativeElement as HTMLElement).textContent?.trim();

  function show(src: string | null) {
    fixture.componentRef.setInput('src', src);
    TestBed.tick();
  }
  function fail() {
    image()!.dispatchEvent(new Event('error'));
    TestBed.tick();
  }

  it('tries again while the photo is being prepared', () => {
    show('/a');
    fail();
    expect(image()).toBeNull();
    expect(text()).toBe('Fotografija se pripravlja …');

    vi.advanceTimersByTime(2_000);
    TestBed.tick();
    expect(image()?.getAttribute('src')).toBe('/a');
  });

  it('stops after a minute', () => {
    show('/a');
    for (const wait of [2_000, 4_000, 8_000, 15_000, 30_000]) {
      fail();
      vi.advanceTimersByTime(wait);
      TestBed.tick();
    }
    fail();
    expect(text()).toBe('Fotografije ni mogoče prikazati.');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows a new address at once, and an old attempt does not disturb it', () => {
    show('/a');
    fail();
    show('/b');
    const shown = image();
    expect(shown?.getAttribute('src')).toBe('/b');
    vi.advanceTimersByTime(2_000);
    TestBed.tick();
    expect(image()).toBe(shown);
  });

  it('is empty without a photo', () => {
    show(null);
    expect(image()).toBeNull();
    expect(text()).toBe('');
  });
});
