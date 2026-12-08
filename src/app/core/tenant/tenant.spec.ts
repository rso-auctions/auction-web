import { AppConfig } from '../config/app-config';
import { DEFAULT_ACCENT, resolveTenant } from './tenant';

describe('resolveTenant', () => {
  const config: AppConfig = {
    keycloak: { url: 'http://localhost:8080/auth', realm: 'rso-auctions', clientId: 'auction-web' },
    localTenant: 'tech',
    tenants: { avto: { name: 'Avto dražbe', accent: '#0f5b45' } },
  };

  it('takes the tenant and its branding from the first label of the host', () => {
    expect(resolveTenant('avto.auctions.example.me', config)).toEqual({
      id: 'avto',
      name: 'Avto dražbe',
      accent: '#0f5b45',
    });
  });

  it('turns hyphens of the host back into underscores', () => {
    expect(resolveTenant('tech-shop.auctions.example.me', config)?.id).toBe('tech_shop');
  });

  it('uses the tenant id and the default accent without branding', () => {
    expect(resolveTenant('tech.auctions.example.me', config)).toEqual({
      id: 'tech',
      name: 'tech',
      accent: DEFAULT_ACCENT,
    });
  });

  it.each(['localhost', '127.0.0.1'])('uses localTenant on %s', (host) => {
    expect(resolveTenant(host, config)?.id).toBe('tech');
  });

  it('ignores localTenant on any other host', () => {
    expect(resolveTenant('auctions.example.me', { ...config, localTenant: 'avto' })?.id).toBe(
      'auctions',
    );
  });

  it.each(['1avto.auctions.example.me', 'Avto.auctions.example.me', 'avto_.auctions.example.me'])(
    'rejects a host that names no valid tenant: %s',
    (host) => {
      expect(resolveTenant(host, config)).toBeNull();
    },
  );

  it('rejects localhost without localTenant', () => {
    expect(resolveTenant('localhost', { ...config, localTenant: undefined })).toBeNull();
  });

  it('falls back to the default accent if the configured one is not a hex colour', () => {
    const tenants = { avto: { name: 'Avto dražbe', accent: 'red; background: url(x)' } };
    expect(resolveTenant('avto.auctions.example.me', { ...config, tenants })?.accent).toBe(
      DEFAULT_ACCENT,
    );
  });
});
