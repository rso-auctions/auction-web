import { HttpResourceRef } from '@angular/common/http';
import { linkedSignal, Signal } from '@angular/core';

/**
 * The resource's value for the screen. While a new page or search loads, httpResource has no value; the previous one
 * stays (the pages dim it) instead of the list disappearing on every change. After an error there is nothing to
 * show. Undefined until the first answer.
 */
export function keepPrevious<T>(resource: HttpResourceRef<T | undefined>): Signal<T | undefined> {
  return linkedSignal<{ value: T | undefined; loading: boolean }, T | undefined>({
    source: () => ({
      value: resource.hasValue() ? resource.value() : undefined,
      loading: resource.isLoading(),
    }),
    computation: (now, previous) => now.value ?? (now.loading ? previous?.value : undefined),
  });
}
