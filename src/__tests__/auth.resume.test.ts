import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('GET /auth/register/resume', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reports no draft for an unknown email', async () => {
    const res = await request(app).get('/auth/register/resume').query({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hasDraft: false });
  });

  it('reports the current step for an in-progress registration', async () => {
    await request(app)
      .post('/auth/register/start')
      .send({ email: 'resume-me@example.com', password: 'hunter2hunter2' });

    const res = await request(app).get('/auth/register/resume').query({ email: 'resume-me@example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hasDraft: true, userId: expect.any(String), currentStep: 'otp', payload: {} });
  });
});
