import { InjectionToken } from '@angular/core';
import { AppConfig } from '../config/app-config';

/** The tenant (auction house) this copy of the app belongs to. */
export interface Tenant {
  id: string;
  name: string;
  accent: string;
}

export const TENANT = new InjectionToken<Tenant>('TENANT');

/** Same rule as the services and the Keycloak user profile. */
const TENANT_ID = /^[a-z]([a-z0-9_]{0,29}[a-z0-9])?$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
export const DEFAULT_ACCENT = '#23408e';

/**
 * The tenant from the host name: avto.auctions.example.me is tenant "avto", tech-shop.… is "tech_shop" (the gateway
 * turns an underscore into a hyphen). On localhost the config's localTenant applies. Returns null if the host names
 * no valid tenant.
 */
export function resolveTenant(hostname: string, config: AppConfig): Tenant | null {
  const id = LOCAL_HOSTS.has(hostname)
    ? config.localTenant
    : hostname.split('.')[0]?.replaceAll('-', '_');
  if (!id || !TENANT_ID.test(id)) {
    return null;
  }
  const branding = config.tenants[id];
  // The accent ends up in a CSS custom property, so only a plain hex colour is accepted.
  const accent =
    branding?.accent && HEX_COLOUR.test(branding.accent) ? branding.accent : DEFAULT_ACCENT;
  return { id, name: branding?.name || id, accent };
}
