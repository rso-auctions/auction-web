import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  numberAttribute,
  OnDestroy,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CatalogApi, CatalogFilter, CatalogPage as Page, CatalogStatus } from './catalog.api';
import { STATUS_LABELS } from './catalog-status';

const STATUSES: CatalogStatus[] = ['APPROVED', 'IN_AUCTION', 'SOLD'];
const SEARCH_DELAY_MS = 300;
/** The server's limits (CatalogGraphQlApi); longer values from a hand-edited URL are cut instead of failing. */
const MAX_SEARCH = 100;
const MAX_CATEGORY_CODE = 64;
const MAX_PAGE = 10_000;

/** "1 predmet", "2 predmeta", "3 predmeti", "5 predmetov"; Slovenian plurals go by the last two digits. */
export function itemCount(n: number): string {
  const rest = n % 100;
  const noun =
    rest === 1
      ? 'predmet'
      : rest === 2
        ? 'predmeta'
        : rest === 3 || rest === 4
          ? 'predmeti'
          : 'predmetov';
  return `${n} ${noun}`;
}

/**
 * The public catalog: search by title, filter by category and status, page through. The filter lives in the URL
 * (?q=…&kategorija=…&stanje=…&stran=…), so a search can be shared and the back button works.
 */
@Component({
  selector: 'app-catalog-page',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="catalog-heading" class="pt-12 pb-10 sm:pt-20">
      <h1 id="catalog-heading" class="sr-only">Katalog</h1>
      <label for="catalog-search" class="mb-3 block text-slate">Iščite po naslovu predmeta</label>
      <input
        id="catalog-search"
        type="search"
        maxlength="100"
        autocomplete="off"
        placeholder="Golf, vespa, radio …"
        class="type-wide w-full border-b-2 border-ink bg-transparent pb-3 text-4xl placeholder:text-rule focus-visible:border-accent-ink focus-visible:outline-none sm:text-6xl"
        [value]="searchText()"
        (input)="onSearch($any($event.target).value)"
      />
    </section>

    <div class="grid gap-x-12 gap-y-8 lg:grid-cols-[13rem_1fr]">
      <aside class="flex flex-col gap-8" aria-label="Filtri">
        <fieldset>
          <legend class="mb-3 font-semibold">Kategorija</legend>
          <ul class="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            <li>
              <button
                type="button"
                class="filter"
                [attr.aria-pressed]="!kategorija()"
                (click)="go({ kategorija: null })"
              >
                Vse kategorije
              </button>
            </li>
            @for (category of categoryList(); track category.code) {
              <li>
                <button
                  type="button"
                  class="filter"
                  [attr.aria-pressed]="kategorija() === category.code"
                  (click)="go({ kategorija: category.code })"
                >
                  {{ category.name }}
                </button>
              </li>
            }
          </ul>
        </fieldset>
        <fieldset>
          <legend class="mb-3 font-semibold">Stanje</legend>
          <ul class="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            <li>
              <button
                type="button"
                class="filter"
                [attr.aria-pressed]="!stanje()"
                (click)="go({ stanje: null })"
              >
                Na voljo in v dražbi
              </button>
            </li>
            @for (status of statuses; track status) {
              <li>
                <button
                  type="button"
                  class="filter"
                  [attr.aria-pressed]="stanje() === status"
                  (click)="go({ stanje: status })"
                >
                  {{ labels[status] }}
                </button>
              </li>
            }
          </ul>
        </fieldset>
      </aside>

      <section aria-labelledby="results-heading" [attr.aria-busy]="items.isLoading()">
        <h2 id="results-heading" class="mb-4 text-slate" aria-live="polite">{{ summary() }}</h2>

        @if (shown(); as result) {
          @if (result.totalCount === 0) {
            <p class="max-w-prose py-6 text-lg">
              @if (q() || kategorija() || stanje()) {
                Noben predmet ne ustreza iskanju. Poskusite krajši naslov ali drugo kategorijo.
                <button type="button" class="button button-quiet ml-1 mt-4" (click)="clear()">
                  Počisti iskanje
                </button>
              } @else {
                Katalog je še prazen. Predmeti se pojavijo, ko jih moderator odobri.
              }
            </p>
          } @else if (result.items.length === 0) {
            <p class="max-w-prose py-6 text-lg">
              Te strani ni; zadetki so na {{ result.totalPages }}
              {{ result.totalPages === 1 ? 'strani' : 'straneh' }}.
              <button
                type="button"
                class="button button-quiet ml-1 mt-4"
                (click)="go({ stran: 1 })"
              >
                Na prvo stran
              </button>
            </p>
          } @else {
            <ol
              class="divide-y divide-rule border-y border-rule transition-opacity"
              [class.opacity-50]="items.isLoading()"
            >
              @for (item of result.items; track item.id) {
                <li>
                  <a
                    [routerLink]="['/katalog', item.id]"
                    [state]="{ fromCatalog: true }"
                    class="group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_9rem_7rem_6rem]"
                  >
                    <span
                      class="font-semibold group-hover:underline group-hover:decoration-accent-ink group-hover:underline-offset-4"
                    >
                      {{ item.title }}
                    </span>
                    <span class="order-3 text-sm text-slate sm:order-none sm:text-base">{{
                      item.category.name
                    }}</span>
                    <span
                      class="text-right text-sm sm:text-left sm:text-base"
                      [class.text-accent-ink]="item.status === 'IN_AUCTION'"
                      [class.font-semibold]="item.status === 'IN_AUCTION'"
                      [class.text-slate]="item.status !== 'IN_AUCTION'"
                    >
                      {{ labels[item.status] }}
                    </span>
                    <span class="order-4 text-right text-sm text-slate sm:order-none sm:text-base">
                      @if (item.approvedAt) {
                        <time [attr.datetime]="item.approvedAt">{{
                          item.approvedAt | date: 'd. M.'
                        }}</time>
                      }
                    </span>
                  </a>
                </li>
              }
            </ol>

            @if (result.totalPages > 1) {
              <nav aria-label="Strani" class="mt-8 flex items-center gap-4">
                <button
                  type="button"
                  class="button button-quiet"
                  [disabled]="result.page === 0"
                  (click)="go({ stran: result.page })"
                >
                  Prejšnja stran
                </button>
                <span class="text-slate"
                  >Stran {{ result.page + 1 }} od {{ result.totalPages }}</span
                >
                <button
                  type="button"
                  class="button button-quiet"
                  [disabled]="!result.hasNext"
                  (click)="go({ stran: result.page + 2 })"
                >
                  Naslednja stran
                </button>
              </nav>
            }
          }
        } @else if (items.error()) {
          <div role="alert" class="rounded-lg border border-rule bg-surface p-6">
            <p class="font-semibold text-danger">Kataloga ni bilo mogoče naložiti.</p>
            <p class="mt-1 text-slate">
              Storitev za katalog se ne odziva. Poskusite znova čez minuto.
            </p>
            <button type="button" class="button button-quiet mt-4" (click)="items.reload()">
              Poskusi znova
            </button>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .filter {
      border-radius: 999px;
      padding: 0.25rem 0.75rem;
      color: var(--slate);
      text-align: left;
      cursor: pointer;
    }
    .filter:hover {
      color: var(--ink);
    }
    .filter[aria-pressed='true'] {
      background: var(--accent-ink);
      color: var(--paper);
      font-weight: 600;
    }
  `,
})
export default class CatalogPage implements OnDestroy {
  /** Query parameters, bound by the router (withComponentInputBinding). */
  // The router sets a missing parameter to undefined, so each input turns that into its empty value.
  readonly q = input('', { transform: (value: string | undefined) => value ?? '' });
  readonly kategorija = input(null, { transform: (value: string | undefined) => value || null });
  readonly stanje = input(null, { transform: (value: string | undefined) => value || null });
  /** One-based in the URL, as people count pages. */
  readonly stran = input(1, { transform: (value: unknown) => numberAttribute(value, 1) });

  private readonly router = inject(Router);
  private readonly api = inject(CatalogApi);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly labels = STATUS_LABELS;
  protected readonly statuses = STATUSES;
  private readonly categories = this.api.categories();
  /** value() throws while a resource is in an error state; without categories the filter offers only "all". */
  protected readonly categoryList = computed(() =>
    this.categories.hasValue() ? this.categories.value() : [],
  );

  /** The last search the page sent to the URL (trimmed), to tell its own navigation from back and forward. */
  private sentSearch: string | null = null;
  /**
   * The search field's text. It follows q from the URL (back button, shared link), except when q is the search
   * this page just sent: then the field keeps what the user typed, trailing spaces and later keystrokes included.
   */
  protected readonly searchText = linkedSignal<string, string>({
    source: this.q,
    computation: (q, previous) => (previous && q === this.sentSearch ? previous.value : q),
  });

  private readonly filter = computed<CatalogFilter>(() => {
    const status = this.stanje();
    const category = this.kategorija();
    return {
      categoryCode: (category?.length ?? 0) <= MAX_CATEGORY_CODE ? category : null,
      search: this.q().trim().slice(0, MAX_SEARCH).trim() || null,
      statuses: STATUSES.includes(status as CatalogStatus) ? [status as CatalogStatus] : [],
      page: Math.min(Math.max(Math.trunc(this.stran()) - 1, 0), MAX_PAGE),
    };
  });

  protected readonly items = this.api.items(this.filter);

  /**
   * The page on screen. While a new search loads, httpResource has no value; the previous result stays (dimmed)
   * instead of the list disappearing on every keystroke. After an error there is nothing to show.
   */
  protected readonly shown = linkedSignal<
    { page: Page | undefined; loading: boolean },
    Page | undefined
  >({
    source: () => ({
      page: this.items.hasValue() ? this.items.value() : undefined,
      loading: this.items.isLoading(),
    }),
    computation: (now, previous) => now.page ?? (now.loading ? previous?.value : undefined),
  });

  /** The results heading, also what a screen reader announces after each search. */
  protected readonly summary = computed(() => {
    if (this.items.isLoading()) {
      return 'Iščem …';
    }
    const result = this.shown();
    if (!result) {
      return this.items.error() ? 'Katalog ni na voljo' : 'Iščem …';
    }
    return result.totalCount === 0 ? 'Ni zadetkov' : itemCount(result.totalCount);
  });

  protected onSearch(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.sentSearch = text.trim();
      this.go({ q: this.sentSearch || null });
    }, SEARCH_DELAY_MS);
  }

  /** Changes the filter in the URL; any change but the page starts again at page one. */
  protected go(change: {
    q?: string | null;
    kategorija?: string | null;
    stanje?: string | null;
    stran?: number;
  }): void {
    const stran = change.stran && change.stran > 1 ? change.stran : null;
    void this.router.navigate([], {
      queryParams: { ...change, stran },
      queryParamsHandling: 'merge',
      replaceUrl: change.q !== undefined,
    });
  }

  protected clear(): void {
    clearTimeout(this.searchTimer);
    this.searchText.set('');
    void this.router.navigate([], { queryParams: {} });
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }
}
