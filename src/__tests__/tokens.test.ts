import {
  signAccessToken,
  signRefreshToken,
  signRegistrationToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyRegistrationToken,
} from '../utils/tokens';

describe('token utils', () => {
  it('signs and verifies an access token', () => {
    const token = signAccessToken('user-123');
    expect(verifyAccessToken(token)).toEqual({ userId: 'user-123' });
  });

  it('signs and verifies a refresh token', () => {
    const token = signRefreshToken('user-123');
    expect(verifyRefreshToken(token)).toEqual({ userId: 'user-123' });
  });

  it('rejects an access token verified as a refresh token', () => {
    const token = signAccessToken('user-123');
    expect(() => verifyRefreshToken(token)).toThrow();
  });

  it('signs and verifies a registration token', () => {
    const token = signRegistrationToken('user-123');
    expect(verifyRegistrationToken(token)).toEqual({ userId: 'user-123' });
  });

  it('rejects an access token verified as a registration token', () => {
    const token = signAccessToken('user-123');
    expect(() => verifyRegistrationToken(token)).toThrow();
  });

  it('rejects a registration token verified as an access token', () => {
    const token = signRegistrationToken('user-123');
    expect(() => verifyAccessToken(token)).toThrow();
  });
});
