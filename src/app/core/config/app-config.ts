import { InjectionToken } from '@angular/core';

/** Branding of one tenant (auction house). */
export interface TenantBranding {
  /** Name shown in the header and the page title, e.g. "Avto dražbe". */
  name: string;
  /** Accent colour as a hex value, e.g. "#0f5b45". */
  accent: string;
}

/** Where Keycloak is and which client the app is. */
export interface KeycloakSettings {
  /** Keycloak's base URL including /auth, e.g. https://auctions.example.me/auth. */
  url: string;
  realm: string;
  clientId: string;
}

/**
 * Runtime configuration, read from /config.json before the app starts. The same image runs on kind and on AKS: the
 * Helm chart mounts the environment's file next to the default one in public/config.json, and nginx serves it.
 */
export interface AppConfig {
  keycloak: {
    /**
     * Keycloak's base URL. Optional: by default Keycloak is on the base domain of the app's host, as the gateway
     * routes it (see resolveKeycloakUrl). Required on localhost.
     */
    url?: string;
    realm: string;
    clientId: string;
  };
  /**
   * Tenant for localhost and 127.0.0.1, where the host names no tenant (ng serve). Ignored on every other host,
   * so a deployed app always takes the tenant from its host.
   */
  localTenant?: string;
  /** Branding per tenant id. Tenants without an entry get their id as name and the default accent. */
  tenants: Record<string, TenantBranding>;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');

/** Fetches and checks /config.json; throws with a readable message if it is missing or incomplete. */
export async function loadAppConfig(fetchFn: typeof fetch = fetch): Promise<AppConfig> {
  const response = await fetchFn('/config.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`/config.json: HTTP ${response.status}`);
  }
  return parseAppConfig(await response.json());
}

export function parseAppConfig(value: unknown): AppConfig {
  const config = (value ?? {}) as Partial<AppConfig>;
  const keycloak = config.keycloak;
  if (!keycloak?.realm || !keycloak.clientId) {
    throw new Error('/config.json: keycloak.realm and keycloak.clientId are required');
  }
  return {
    keycloak: {
      url: keycloak.url || undefined,
      realm: keycloak.realm,
      clientId: keycloak.clientId,
    },
    localTenant: config.localTenant,
    tenants: config.tenants ?? {},
  };
}

/** The parts of window.location that decide the Keycloak address. */
export type AppLocation = Pick<Location, 'protocol' | 'hostname' | 'port'>;

/**
 * Keycloak's base URL: the configured one, or /auth on the base domain of the app's host, with the same scheme and
 * port. avto.auctions.example.me → https://auctions.example.me/auth: the gateway serves every tenant on
 * <tenant>.<baseDomain> and Keycloak on <baseDomain>, so the app needs no domain in its configuration. Returns null
 * if neither works (localhost without keycloak.url, or a host without a base domain).
 */
export function resolveKeycloakUrl(config: AppConfig, location: AppLocation): string | null {
  if (config.keycloak.url) {
    return config.keycloak.url;
  }
  const baseDomain = location.hostname.split('.').slice(1).join('.');
  if (!baseDomain.includes('.')) {
    return null;
  }
  const port = location.port ? `:${location.port}` : '';
  return `${location.protocol}//${baseDomain}${port}/auth`;
}
