import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('forgot / reset password', () => {
  afterEach(async () => {
    await prisma.otpCode.deleteMany();
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('resets the password with a valid code and allows login with the new one', async () => {
    await request(app).post('/auth/register/start').send({ email: 'forgot@example.com', password: 'oldpassword1' });

    const forgotRes = await request(app).post('/auth/password/forgot').send({ email: 'forgot@example.com' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.sent).toBe(true);
    expect(forgotRes.body.devCode).toMatch(/^\d{6}$/);

    const resetRes = await request(app).post('/auth/password/reset').send({
      email: 'forgot@example.com',
      code: forgotRes.body.devCode,
      newPassword: 'newpassword1',
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body).toEqual({ reset: true });

    const loginRes = await request(app).post('/auth/login').send({ email: 'forgot@example.com', password: 'newpassword1' });
    expect(loginRes.status).toBe(200);
  });

  it('does not reveal whether an email exists', async () => {
    const res = await request(app).post('/auth/password/forgot').send({ email: 'never-registered@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(true);
  });

  it('rejects reset with a wrong code', async () => {
    await request(app).post('/auth/register/start').send({ email: 'badcode@example.com', password: 'oldpassword1' });
    await request(app).post('/auth/password/forgot').send({ email: 'badcode@example.com' });

    const res = await request(app).post('/auth/password/reset').send({
      email: 'badcode@example.com',
      code: '000000',
      newPassword: 'newpassword1',
    });
    expect(res.status).toBe(400);
    expect(res.body.reset).toBe(false);
  });
});
