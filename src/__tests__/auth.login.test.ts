import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('POST /auth/login', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('logs in with correct credentials', async () => {
    await request(app).post('/auth/register/start').send({ email: 'login@example.com', password: 'hunter2hunter2' });

    const res = await request(app).post('/auth/login').send({ email: 'login@example.com', password: 'hunter2hunter2' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      userId: expect.any(String),
    });
  });

  it('rejects a wrong password with 401', async () => {
    await request(app).post('/auth/register/start').send({ email: 'wrongpass@example.com', password: 'hunter2hunter2' });

    const res = await request(app).post('/auth/login').send({ email: 'wrongpass@example.com', password: 'nope' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_credentials' });
  });
});
