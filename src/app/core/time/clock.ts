import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** The current time as a signal, updated every second, for countdowns. */
@Injectable({ providedIn: 'root' })
export class Clock {
  private readonly current = signal(Date.now());
  readonly now = this.current.asReadonly();

  constructor() {
    const timer = setInterval(() => this.current.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}

/**
 * Time left until an end, for a countdown: "3 d 4 h" for more than a day, "02:14:33" below that, null once it has
 * passed.
 */
export function formatRemaining(ms: number): string | null {
  if (ms <= 0) {
    return null;
  }
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  if (days > 0) {
    return `${days} d ${hours} h`;
  }
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

/** "dan", "dneva", "dnevi" or "dni": the Slovenian form for n days (1, 2, 3–4, otherwise; by the last two digits). */
export function days(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo === 1) {
    return `${n} dan`;
  }
  if (lastTwo === 2) {
    return `${n} dneva`;
  }
  if (lastTwo === 3 || lastTwo === 4) {
    return `${n} dnevi`;
  }
  return `${n} dni`;
}

/**
 * Time left in words, for a single item: "3 dni 4 h" for more than a day, "02:14:33" below that, null once it has
 * passed.
 */
export function formatRemainingInDays(ms: number): string | null {
  if (ms <= 0) {
    return null;
  }
  const totalHours = Math.floor(ms / 3_600_000);
  if (totalHours < 24) {
    return formatRemaining(ms);
  }
  return `${days(Math.floor(totalHours / 24))} ${totalHours % 24} h`;
}
