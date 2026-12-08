import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { Auth } from './auth';

/**
 * Pages for signed-in users. A signed-out user goes to Keycloak's sign-in page and comes back to the page they
 * asked for. If Keycloak cannot be reached, the page opens and explains that signing in is not possible right now.
 */
export const signedInGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(Auth);
  await auth.whenReady();
  if (auth.status() !== 'signed-out') {
    return true;
  }
  await auth.signIn(state.url);
  return false;
};
