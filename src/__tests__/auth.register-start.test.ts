import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('POST /auth/register/start', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a User, a draft Company, and a RegistrationDraft at step otp', async () => {
    const res = await request(app)
      .post('/auth/register/start')
      .send({ email: 'vendor@sundaramknits.in', password: 'hunter2hunter2' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ userId: expect.any(String), currentStep: 'otp' });

    const user = await prisma.user.findUnique({ where: { email: 'vendor@sundaramknits.in' } });
    expect(user).not.toBeNull();

    const draft = await prisma.registrationDraft.findUnique({ where: { userId: user!.id } });
    expect(draft?.currentStep).toBe('otp');
    expect(draft?.emailVerified).toBe(false);

    const company = await prisma.company.findFirst({ where: { ownerUserId: user!.id } });
    expect(company).not.toBeNull();
    expect(company?.role).toBeNull();
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app)
      .post('/auth/register/start')
      .send({ email: 'dupe@sundaramknits.in', password: 'hunter2hunter2' });

    const res = await request(app)
      .post('/auth/register/start')
      .send({ email: 'dupe@sundaramknits.in', password: 'anotherpass' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'email_taken' });
  });
});
