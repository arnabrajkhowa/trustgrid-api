import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

async function startAndVerify(email: string) {
  const startRes = await request(app).post('/auth/register/start').send({ email, password: 'hunter2hunter2' });
  const userId = startRes.body.userId as string;
  const sendRes = await request(app).post('/auth/otp/send').send({ key: email, purpose: 'register_email' });
  await request(app)
    .post('/auth/otp/verify')
    .send({ key: email, purpose: 'register_email', code: sendRes.body.devCode });
  return userId;
}

describe('POST /auth/register/role', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.otpCode.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('sets the company role and clears the draft once email is verified', async () => {
    const userId = await startAndVerify('role-flow@example.com');

    const res = await request(app).post('/auth/register/role').send({ userId, role: 'VENDOR' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ companyId: expect.any(String), status: 'complete' });

    const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
    expect(company?.role).toBe('VENDOR');

    const draft = await prisma.registrationDraft.findUnique({ where: { userId } });
    expect(draft).toBeNull();
  });

  it('rejects role selection before email verification', async () => {
    const startRes = await request(app)
      .post('/auth/register/start')
      .send({ email: 'unverified@example.com', password: 'hunter2hunter2' });

    const res = await request(app)
      .post('/auth/register/role')
      .send({ userId: startRes.body.userId, role: 'BUYER' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'email_not_verified' });
  });
});
