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
