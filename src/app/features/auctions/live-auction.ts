import { effect, signal, Signal } from '@angular/core';
import { AuctionSummary } from './auctions.api';

/** After an answer that EventSource does not retry by itself (e.g. 503 while the service restarts). */
const RETRY_MS = 5000;

const OVER = new Set(['ENDED', 'CANCELLED']);

export interface LiveAuction {
  /** The latest state received; undefined before the first one. */
  auction: Signal<AuctionSummary | undefined>;
  /** 'lost' after a failure, until a new connection is open; changes may be missing meanwhile. */
  connection: Signal<'connecting' | 'open' | 'lost'>;
}

/**
 * Follows an auction over Server-Sent Events, for as long as the calling component lives (call it in an injection
 * context). Public, so no token is needed and the browser's EventSource will do; it also reconnects by itself after
 * a lost connection. Each new connection starts with the current state, so nothing missed stays missed.
 *
 * @param gone the auction does not exist, so there is nothing to try again for
 */
export function watchAuction(id: Signal<string>, gone: Signal<boolean>): LiveAuction {
  const auction = signal<AuctionSummary | undefined>(undefined);
  const connection = signal<'connecting' | 'open' | 'lost'>('connecting');

  effect((onCleanup) => {
    const url = `/auction/api/v1/live/auctions/${encodeURIComponent(id())}`;
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;
    auction.set(undefined);
    connection.set('connecting');

    const open = () => {
      source = new EventSource(url);
      source.onopen = () => connection.set('open');
      source.addEventListener('auction', (event) => {
        const current = JSON.parse((event as MessageEvent<string>).data) as AuctionSummary;
        auction.set(current);
        if (OVER.has(current.status)) {
          // Nothing more will happen. Closed here, because EventSource would reconnect if the server ended it.
          source.close();
        }
      });
      source.onerror = () => {
        connection.set('lost');
        if (source.readyState === EventSource.CLOSED && !gone()) {
          retry = setTimeout(open, RETRY_MS);
        }
      };
    };
    open();

    onCleanup(() => {
      clearTimeout(retry);
      source.close();
    });
  });

  return { auction: auction.asReadonly(), connection: connection.asReadonly() };
}
