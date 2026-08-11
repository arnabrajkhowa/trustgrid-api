import express from 'express';
import request from 'supertest';
import { requireAuth } from '../middleware/requireAuth';
import { signAccessToken, signRefreshToken } from '../utils/tokens';

function buildTestApp() {
  const app = express();
  app.get('/protected', requireAuth, (req: any, res) => {
    res.status(200).json({ userId: req.userId });
  });
  return app;
}

describe('requireAuth middleware', () => {
  it('returns 401 when no Authorization header is present', async () => {
    const res = await request(buildTestApp()).get('/protected');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthorized' });
  });

  it('returns 401 for a malformed or invalid token', async () => {
    const res = await request(buildTestApp()).get('/protected').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });

  it('returns 401 for a refresh token used as an access token', async () => {
    const refreshToken = signRefreshToken('user-123');
    const res = await request(buildTestApp()).get('/protected').set('Authorization', `Bearer ${refreshToken}`);
    expect(res.status).toBe(401);
  });

  it('sets req.userId and calls next for a valid access token', async () => {
    const accessToken = signAccessToken('user-123');
    const res = await request(buildTestApp()).get('/protected').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: 'user-123' });
  });
});
