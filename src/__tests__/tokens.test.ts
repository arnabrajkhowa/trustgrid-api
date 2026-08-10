import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../utils/tokens';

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
});
