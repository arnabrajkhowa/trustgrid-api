import jwt from 'jsonwebtoken';

// Exported so the production startup gate (src/config/validateEnv.ts) can detect
// an unchanged placeholder without duplicating the literal string.
export const DEV_ACCESS_SECRET_PLACEHOLDER = 'dev-access-secret-change-me';
export const DEV_REFRESH_SECRET_PLACEHOLDER = 'dev-refresh-secret-change-me';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? DEV_ACCESS_SECRET_PLACEHOLDER;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? DEV_REFRESH_SECRET_PLACEHOLDER;

export function signAccessToken(userId: string): string {
  return jwt.sign({ userId, type: 'access' }, ACCESS_SECRET, { expiresIn: '15m' });
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ userId, type: 'refresh' }, REFRESH_SECRET, { expiresIn: '30d' });
}

// Short-lived proof that the bearer recently passed OTP verification for their
// account's email. Issued by POST /auth/otp/verify (purpose: register_email) and
// required by POST /auth/register/role, so role selection can never be driven by
// a bare userId — only by someone who just demonstrated control of the mailbox.
export function signRegistrationToken(userId: string): string {
  return jwt.sign({ userId, type: 'registration' }, ACCESS_SECRET, { expiresIn: '15m' });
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

export function verifyRegistrationToken(token: string): { userId: string } {
  const decoded = jwt.verify(token, ACCESS_SECRET) as { userId: string; type: string };
  if (decoded.type !== 'registration') throw new Error('Not a registration token');
  return { userId: decoded.userId };
}
