import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { inject, Injectable, Signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export type ItemStatus =
  'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'IN_AUCTION' | 'SOLD';

/** What the automatic check found in the photo: a hint for the moderator, not a decision. */
export interface PhotoCheck {
  status: 'IN_PROGRESS' | 'CLEAR' | 'FLAGGED' | 'NOT_CHECKED';
  /** HATE, SELF_HARM, SEXUAL, VIOLENCE, OTHER; empty unless flagged. */
  concerns: string[];
}

/** An item as its seller and the moderators see it: catalog-service, REST. */
export interface Item {
  id: string;
  title: string;
  description: string | null;
  categoryId: string;
  categoryCode: string;
  status: ItemStatus;
  /** 400 and 1600 pixels; null without a photo. Ready a few seconds after the upload, see Photo. */
  thumbnailUrl: string | null;
  photoUrl: string | null;
  /** Only in the moderation queue; null without a photo. */
  photoCheck: PhotoCheck | null;
  /** What the moderator wants changed; kept while the item is corrected. */
  rejectionReason: string | null;
  /** When it was last sent to the moderators; null before that. */
  submittedAt: string | null;
  /** ISO 8601. */
  updatedAt: string;
  /** Sent back with every change, so that nobody overwrites what they have not seen. */
  version: number;
}

export interface ItemContent {
  title: string;
  description: string | null;
  categoryId: string;
}

/** What catalog-service accepts as a photo. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const ITEMS = '/catalog/api/v1/items';
const QUEUE = '/catalog/api/v1/moderation/items';

/** Items for their seller and for the moderators. Browsing the public catalog is GraphQL (CatalogApi). */
@Injectable({ providedIn: 'root' })
export class ItemsApi {
  private readonly http = inject(HttpClient);

  /** Most recently changed first; no request while `enabled` is false. */
  mine(enabled: Signal<boolean>) {
    return httpResource<Item[]>(() => (enabled() ? '/catalog/api/v1/me/items' : undefined));
  }

  /** One item; no request without an id. */
  item(id: Signal<string | undefined>) {
    return httpResource<Item>(() => {
      const itemId = id();
      return itemId ? url(itemId) : undefined;
    });
  }

  /** The item as it is now, for a form that has just learnt that its own is out of date. */
  current(id: string): Promise<Item> {
    return firstValueFrom(this.http.get<Item>(url(id)));
  }

  create(content: ItemContent): Promise<Item> {
    return firstValueFrom(this.http.post<Item>(ITEMS, content));
  }

  update(item: Item, content: ItemContent): Promise<Item> {
    return firstValueFrom(this.http.put<Item>(url(item.id), { ...content, version: item.version }));
  }

  /** Replaces the photo, if there is one. */
  setPhoto(item: Item, photo: File): Promise<Item> {
    return firstValueFrom(
      this.http.put<Item>(`${url(item.id)}/photo`, photo, {
        params: { version: item.version },
        headers: { 'Content-Type': photo.type },
      }),
    );
  }

  /** To the moderators; the item cannot be changed until they answer. */
  submit(item: Item): Promise<Item> {
    return firstValueFrom(
      this.http.post<Item>(`${url(item.id)}/submit`, { version: item.version }),
    );
  }

  /** Back from the moderators, to a draft. */
  withdraw(item: Item): Promise<Item> {
    return firstValueFrom(
      this.http.post<Item>(`${url(item.id)}/withdraw`, { version: item.version }),
    );
  }

  /** For good. Unlike the other changes it takes no version: it deletes the item as it is now. */
  async delete(item: Item): Promise<null> {
    await firstValueFrom(this.http.delete(url(item.id)));
    return null;
  }

  /** What waits for this moderator, longest first, without their own items; no request while `enabled` is false. */
  queue(enabled: Signal<boolean>) {
    return httpResource<Item[]>(() => (enabled() ? QUEUE : undefined));
  }

  approve(item: Item): Promise<Item> {
    return firstValueFrom(
      this.http.post<Item>(`${url(item.id, QUEUE)}/approve`, { version: item.version }),
    );
  }

  /** The seller sees the reason, corrects the item and sends it again. */
  reject(item: Item, reason: string): Promise<Item> {
    return firstValueFrom(
      this.http.post<Item>(`${url(item.id, QUEUE)}/reject`, { version: item.version, reason }),
    );
  }
}

function url(id: string, base = ITEMS): string {
  return `${base}/${encodeURIComponent(id)}`;
}

/** The item is no longer what the user was looking at. */
export function isConflict(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409;
}

/** No clear answer: the service may or may not have done what it was asked. */
export function isUnclear(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
}

/** What went wrong with a change of an item, for the person who made it. */
export function describeItemError(error: unknown): string {
  const response = error instanceof HttpErrorResponse ? error : null;
  switch ((response?.error as { code?: string } | null)?.code) {
    case 'VERSION_CONFLICT':
    case 'INVALID_STATUS_TRANSITION':
    case 'ITEM_NOT_EDITABLE':
      return 'Predmet se je medtem spremenil. Prikazano je trenutno stanje.';
    case 'UNKNOWN_CATEGORY':
      return 'Te kategorije ni več. Izberite drugo.';
    case 'ITEM_NOT_FOUND':
      return 'Tega predmeta ni več.';
    case 'INVALID_PHOTO':
      return 'Te datoteke ni mogoče uporabiti kot fotografijo.';
    case 'PHOTOS_BUSY':
      return 'Fotografije trenutno nalaga veliko ljudi. Poskusite znova čez nekaj sekund.';
    case 'PHOTOS_UNAVAILABLE':
      return 'Shramba za fotografije se ne odziva. Poskusite znova čez minuto.';
  }
  switch (response?.status) {
    case 400:
      return 'Podatkov ni mogoče sprejeti. Preverite, ali so pravilni.';
    case 401:
      return 'Prijava je potekla. Prijavite se znova.';
    case 403:
      return 'Tega predmeta ne morete spreminjati.';
    case 429:
      return 'Preveč sprememb v kratkem času. Počakajte minuto.';
    default:
      return 'Storitev za katalog se ne odziva. Poskusite znova čez minuto.';
  }
}
