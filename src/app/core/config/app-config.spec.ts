import { AppConfig, parseAppConfig, resolveKeycloakUrl } from './app-config';

describe('parseAppConfig', () => {
  const keycloak = {
    url: 'https://auctions.example.me/auth',
    realm: 'rso-auctions',
    clientId: 'auction-web',
  };

  it('keeps the Keycloak settings, the local tenant and the branding', () => {
    const config = parseAppConfig({
      keycloak,
      localTenant: 'avto',
      tenants: { avto: { name: 'Avto dražbe', accent: '#0f5b45' } },
    });

    expect(config).toEqual({
      keycloak,
      localTenant: 'avto',
      tenants: { avto: { name: 'Avto dražbe', accent: '#0f5b45' } },
    });
  });

  it('defaults to no branding', () => {
    expect(parseAppConfig({ keycloak }).tenants).toEqual({});
  });

  it('treats an empty Keycloak URL as none', () => {
    expect(parseAppConfig({ keycloak: { ...keycloak, url: '' } }).keycloak.url).toBeUndefined();
  });

  it.each([null, {}, { keycloak: { ...keycloak, clientId: '' } }])(
    'rejects a config without realm or client: %j',
    (value) => {
      expect(() => parseAppConfig(value)).toThrow(/keycloak.realm and keycloak.clientId/);
    },
  );
});

describe('resolveKeycloakUrl', () => {
  const withoutUrl: AppConfig = {
    keycloak: { realm: 'rso-auctions', clientId: 'auction-web' },
    tenants: {},
  };

  it('uses the configured URL', () => {
    const config = {
      ...withoutUrl,
      keycloak: { ...withoutUrl.keycloak, url: 'http://localhost:8080/auth' },
    };
    expect(
      resolveKeycloakUrl(config, { protocol: 'http:', hostname: 'localhost', port: '4200' }),
    ).toBe('http://localhost:8080/auth');
  });

  it('defaults to /auth on the base domain of the host', () => {
    expect(
      resolveKeycloakUrl(withoutUrl, {
        protocol: 'https:',
        hostname: 'avto.auctions.example.me',
        port: '',
      }),
    ).toBe('https://auctions.example.me/auth');
  });

  it('keeps the port of the host', () => {
    expect(
      resolveKeycloakUrl(withoutUrl, {
        protocol: 'http:',
        hostname: 'tech.auctions.127-0-0-1.sslip.io',
        port: '8080',
      }),
    ).toBe('http://auctions.127-0-0-1.sslip.io:8080/auth');
  });

  it.each(['localhost', 'avto.localhost'])('has no default on %s', (hostname) => {
    expect(resolveKeycloakUrl(withoutUrl, { protocol: 'http:', hostname, port: '' })).toBeNull();
  });
});
