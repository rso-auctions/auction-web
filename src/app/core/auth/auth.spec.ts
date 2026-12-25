import { mayActAt, toUserProfile, UserProfile } from './auth';

describe('mayActAt', () => {
  const user = (overrides: Partial<UserProfile>): UserProfile => ({
    username: 'ana',
    name: 'Ana',
    email: null,
    tenant: 'avto',
    roles: ['bidder'],
    ...overrides,
  });

  it('needs the role and the same auction house', () => {
    expect(mayActAt('avto', user({}), 'bidder')).toBe(true);
    expect(mayActAt('avto', user({ roles: ['seller'] }), 'bidder')).toBe(false);
    expect(mayActAt('avto', user({ tenant: 'tech' }), 'bidder')).toBe(false);
    expect(mayActAt('avto', user({ tenant: null }), 'bidder')).toBe(false);
    expect(mayActAt('avto', null, 'bidder')).toBe(false);
    expect(mayActAt('avto', user({}), 'seller')).toBe(false);
  });
});

describe('toUserProfile', () => {
  it('reads name, e-mail, tenant and the known realm roles from the token', () => {
    const profile = toUserProfile({
      sub: 'f3b1',
      preferred_username: 'ana',
      name: 'Ana Novak',
      email: 'ana@example.com',
      tenant: 'avto',
      realm_access: { roles: ['seller', 'offline_access', 'bidder'] },
    } as never);

    expect(profile).toEqual({
      username: 'ana',
      name: 'Ana Novak',
      email: 'ana@example.com',
      tenant: 'avto',
      roles: ['bidder', 'seller'],
    });
  });

  it('builds the name from given and family name, else uses the username', () => {
    expect(toUserProfile({ preferred_username: 'ana', given_name: 'Ana' } as never).name).toBe(
      'Ana',
    );
    expect(toUserProfile({ preferred_username: 'ana' } as never).name).toBe('ana');
  });

  it('has no tenant, e-mail or roles when the token carries none', () => {
    expect(toUserProfile({ sub: 'f3b1' })).toEqual({
      username: 'f3b1',
      name: 'f3b1',
      email: null,
      tenant: null,
      roles: [],
    });
  });
});
