import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { verifyRegistrationToken } from '../utils/tokens';

describe('POST /auth/otp/send and /auth/otp/verify', () => {
  afterEach(async () => {
    await prisma.otpCode.deleteMany();
    await prisma.registrationDraft.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('sends a dev-mode code and verifies it, issuing a registration token for register_email', async () => {
    const startRes = await request(app)
      .post('/auth/register/start')
      .send({ email: 'otp-flow@example.com', password: 'hunter2hunter2' });

    const sendRes = await request(app)
      .post('/auth/otp/send')
      .send({ key: 'otp-flow@example.com', purpose: 'register_email' });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.sent).toBe(true);
    expect(sendRes.body.devCode).toMatch(/^\d{6}$/);

    const verifyRes = await request(app)
      .post('/auth/otp/verify')
      .send({ key: 'otp-flow@example.com', purpose: 'register_email', code: sendRes.body.devCode });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body).toEqual({ verified: true, registrationToken: expect.any(String) });

    // The token must actually be a valid, verifiable registration token for this user.
    expect(verifyRegistrationToken(verifyRes.body.registrationToken)).toEqual({ userId: startRes.body.userId });
  });

  it('returns 400 for a wrong code', async () => {
    await request(app)
      .post('/auth/otp/send')
      .send({ key: 'wrong-code@example.com', purpose: 'register_email' });

    const verifyRes = await request(app)
      .post('/auth/otp/verify')
      .send({ key: 'wrong-code@example.com', purpose: 'register_email', code: '111111' });

    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.verified).toBe(false);
  });

  it('does not issue a registration token for a purpose other than register_email', async () => {
    const sendRes = await request(app)
      .post('/auth/otp/send')
      .send({ key: 'someone@example.com', purpose: 'reset_password' });

    const verifyRes = await request(app)
      .post('/auth/otp/verify')
      .send({ key: 'someone@example.com', purpose: 'reset_password', code: sendRes.body.devCode });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body).toEqual({ verified: true });
  });
});
