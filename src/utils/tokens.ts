import jwt from 'jsonwebtoken';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-change-me';

export function signAccessToken(userId: string): string {
  return jwt.sign({ userId, type: 'access' }, ACCESS_SECRET, { expiresIn: '15m' });
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ userId, type: 'refresh' }, REFRESH_SECRET, { expiresIn: '30d' });
}

export function verifyAccessToken(token: string): { userId: string } {
  const decoded = jwt.verify(token, ACCESS_SECRET) as { userId: string; type: string };
  if (decoded.type !== 'access') throw new Error('Not an access token');
  return { userId: decoded.userId };
}

export function verifyRefreshToken(token: string): { userId: string } {
  const decoded = jwt.verify(token, REFRESH_SECRET) as { userId: string; type: string };
  if (decoded.type !== 'refresh') throw new Error('Not a refresh token');
  return { userId: decoded.userId };
}
