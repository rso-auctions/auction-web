import { toUserProfile } from './auth';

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
