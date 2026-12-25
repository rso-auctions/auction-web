/**
 * What was typed on a page when the session ended. Signing in again leaves the page, so the text waits in the tab's
 * sessionStorage and the page takes it back, once, when it opens under the same path.
 */
const PREFIX = 'kept-text:';

export function keepText(path: string, text: unknown): void {
  sessionStorage.setItem(PREFIX + path, JSON.stringify(text));
}

export function takeKeptText<T>(path: string): T | null {
  const text = sessionStorage.getItem(PREFIX + path);
  sessionStorage.removeItem(PREFIX + path);
  return text === null ? null : (JSON.parse(text) as T);
}
