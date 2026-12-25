import {
  computed,
  EnvironmentProviders,
  inject,
  Injectable,
  provideAppInitializer,
  Provider,
  signal,
} from '@angular/core';
import {
  AutoRefreshTokenService,
  createInterceptorCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  IncludeBearerTokenCondition,
  KEYCLOAK_EVENT_SIGNAL,
  provideKeycloak,
  UserActivityService,
} from 'keycloak-angular';
import Keycloak, { KeycloakTokenParsed } from 'keycloak-js';
import { KeycloakSettings } from '../config/app-config';
import { TENANT } from '../tenant/tenant';

/** Realm roles the auction-web client receives (scope mapping in the realm). */
export const ROLES = ['bidder', 'seller', 'moderator', 'tenant-admin'] as const;
export type Role = (typeof ROLES)[number];

export type AuthStatus = 'pending' | 'unavailable' | 'signed-out' | 'signed-in';

export interface UserProfile {
  username: string;
  name: string;
  email: string | null;
  /** The user's auction house (claim "tenant"); null if the administrator has not set it. */
  tenant: string | null;
  roles: Role[];
}

/** Calls to our own services carry the token; nothing else does (the pattern only matches relative URLs). */
const API_URL = /^\/(catalog|auction)\/api\//;

/** Realm setting ssoSessionIdleTimeout (30 min): after that much inactivity the session is gone anyway. */
const SESSION_IDLE_TIMEOUT_MS = 30 * 60_000;

/**
 * How long the silent sign-in check waits for Keycloak's answer (keycloak-js default: 10 s). Pages do not wait for
 * it, but the header and the account page show no sign-in state until then.
 */
const SILENT_CHECK_TIMEOUT_MS = 5000;

export function provideAuth(keycloak: KeycloakSettings): (Provider | EnvironmentProviders)[] {
  return [
    // No initOptions: keycloak-angular would then await keycloak.init() in an app initializer, and the whole app
    // would stay blank while Keycloak is slow or down. Auth.start() initializes it in the background instead.
    provideKeycloak({
      config: keycloak,
      providers: [AutoRefreshTokenService, UserActivityService],
    }),
    provideAppInitializer(() => {
      inject(Auth).start();
    }),
    {
      provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
      useValue: [createInterceptorCondition<IncludeBearerTokenCondition>({ urlPattern: API_URL })],
    },
  ];
}

/** Sign-in state of the current user as signals, and the sign-in and sign-out actions. */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly keycloak = inject(Keycloak);
  private readonly event = inject(KEYCLOAK_EVENT_SIGNAL);
  private readonly tenant = inject(TENANT);
  private readonly autoRefresh = inject(AutoRefreshTokenService);
  private readonly activity = inject(UserActivityService);

  private readonly initialization = signal<'pending' | 'done' | 'failed'>('pending');
  private ready?: Promise<void>;

  /** Re-evaluated on every Keycloak event (ready, sign-in, token refresh, sign-out). */
  readonly status = computed<AuthStatus>(() => {
    this.event();
    switch (this.initialization()) {
      case 'pending':
        return 'pending';
      case 'failed':
        return 'unavailable';
      default:
        return this.keycloak.authenticated ? 'signed-in' : 'signed-out';
    }
  });

  readonly user = computed<UserProfile | null>(() =>
    this.status() === 'signed-in' ? toUserProfile(this.keycloak.tokenParsed) : null,
  );

  /** The user belongs to another auction house than the one on this host; the services will refuse their calls. */
  readonly wrongTenant = computed(() => {
    const tenant = this.user()?.tenant;
    return tenant !== undefined && tenant !== this.tenant.id;
  });

  /** Whether the user may bid here: has the role, and belongs to this auction house. */
  readonly mayBid = computed(() => mayActAt(this.tenant.id, this.user(), 'bidder'));
  /** The same for listing items and putting them up for auction. */
  readonly maySell = computed(() => mayActAt(this.tenant.id, this.user(), 'seller'));
  /** The same for reviewing the items of others. */
  readonly mayModerate = computed(() => mayActAt(this.tenant.id, this.user(), 'moderator'));

  /**
   * Initializes Keycloak once, without blocking the app. Signs in silently if a Keycloak session exists, but never
   * forces the sign-in page: browsing is public.
   */
  start(): Promise<void> {
    this.ready ??= this.keycloak
      .init({
        onLoad: 'check-sso',
        silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
        messageReceiveTimeout: SILENT_CHECK_TIMEOUT_MS,
        pkceMethod: 'S256',
        // The session iframe needs third-party cookies; token refreshes notice an ended session instead.
        checkLoginIframe: false,
      })
      .then(() => {
        // Refreshes the token when it expires while the user is active. After the realm's idle timeout it stops,
        // and the user stays on the page; the next call that needs a token finds the session gone.
        this.autoRefresh.start({
          sessionTimeout: SESSION_IDLE_TIMEOUT_MS,
          onInactivityTimeout: 'none',
        });
        this.initialization.set('done');
      })
      .catch((error: unknown) => {
        console.error('Keycloak could not be initialized', error);
        this.initialization.set('failed');
      });
    return this.ready;
  }

  /** Resolves once Keycloak has answered or given up; for guards that need the final sign-in state. */
  whenReady(): Promise<void> {
    return this.start();
  }

  hasRole(role: Role): boolean {
    return this.user()?.roles.includes(role) ?? false;
  }

  /**
   * Whether the user has done nothing for as long as a session may be idle. Every call with a token refreshes it, so
   * a page that asks by itself must stop then, or an unattended tab would keep the session alive.
   */
  isIdle(): boolean {
    return !this.activity.isActive(SESSION_IDLE_TIMEOUT_MS);
  }

  /** Opens Keycloak's sign-in page and comes back to `returnPath` (default: the current page). */
  signIn(returnPath = window.location.pathname + window.location.search): Promise<void> {
    return this.keycloak.login({ redirectUri: window.location.origin + returnPath });
  }

  /** Ends the Keycloak session and comes back to the start page (a post-logout redirect URI of the client). */
  signOut(): Promise<void> {
    return this.keycloak.logout({ redirectUri: `${window.location.origin}/` });
  }
}

export function mayActAt(tenant: string, user: UserProfile | null, role: Role): boolean {
  return user !== null && user.tenant === tenant && user.roles.includes(role);
}

export function toUserProfile(token: KeycloakTokenParsed | undefined): UserProfile {
  const claims = (token ?? {}) as KeycloakTokenParsed & Record<string, unknown>;
  const username = stringClaim(claims, 'preferred_username') ?? claims.sub ?? '';
  const name =
    stringClaim(claims, 'name') ??
    [stringClaim(claims, 'given_name'), stringClaim(claims, 'family_name')]
      .filter(Boolean)
      .join(' ');
  const realmRoles = claims.realm_access?.roles ?? [];
  return {
    username,
    name: name || username,
    email: stringClaim(claims, 'email'),
    tenant: stringClaim(claims, 'tenant'),
    roles: ROLES.filter((role) => realmRoles.includes(role)),
  };
}

function stringClaim(claims: Record<string, unknown>, name: string): string | null {
  const value = claims[name];
  return typeof value === 'string' && value !== '' ? value : null;
}
