import { validateProductionEnv } from '../config/validateEnv';

describe('validateProductionEnv', () => {
  it('is a no-op outside production, even with no secrets set', () => {
    expect(() => validateProductionEnv({} as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => validateProductionEnv({ NODE_ENV: 'development' } as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => validateProductionEnv({ NODE_ENV: 'test' } as NodeJS.ProcessEnv)).not.toThrow();
  });

  it('throws in production when both secrets are unset', () => {
    expect(() => validateProductionEnv({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(
      /JWT_ACCESS_SECRET.*JWT_REFRESH_SECRET|JWT_REFRESH_SECRET.*JWT_ACCESS_SECRET/,
    );
  });

  it('throws in production when a secret still equals the committed dev placeholder', () => {
    expect(() =>
      validateProductionEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'dev-access-secret-change-me',
        JWT_REFRESH_SECRET: 'a-real-unique-refresh-secret',
      } as NodeJS.ProcessEnv),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws in production when only the refresh secret is missing', () => {
    expect(() =>
      validateProductionEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'a-real-unique-access-secret',
      } as NodeJS.ProcessEnv),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('passes in production when both secrets are set to real, non-placeholder values', () => {
    expect(() =>
      validateProductionEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'a-real-unique-access-secret',
        JWT_REFRESH_SECRET: 'a-real-unique-refresh-secret',
      } as NodeJS.ProcessEnv),
    ).not.toThrow();
  });
});
