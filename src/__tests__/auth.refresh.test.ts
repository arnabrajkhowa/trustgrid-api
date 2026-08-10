import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('POST /auth/refresh', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('issues a new token pair for a valid refresh token', async () => {
    await request(app).post('/auth/register/start').send({ email: 'refresh@example.com', password: 'hunter2hunter2' });
    const loginRes = await request(app).post('/auth/login').send({ email: 'refresh@example.com', password: 'hunter2hunter2' });

    const res = await request(app).post('/auth/refresh').send({ refreshToken: loginRes.body.refreshToken });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accessToken: expect.any(String), refreshToken: expect.any(String) });
  });

  it('rejects a garbage refresh token', async () => {
    const res = await request(app).post('/auth/refresh').send({ refreshToken: 'not-a-real-token' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_refresh_token' });
  });
});
