import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function startAndVerify(email: string) {
  const startRes = await request(app).post('/auth/register/start').send({ email, password: 'hunter2hunter2' });
  const userId = startRes.body.userId as string;
  const sendRes = await request(app).post('/auth/otp/send').send({ key: email, purpose: 'register_email' });
  const verifyRes = await request(app)
    .post('/auth/otp/verify')
    .send({ key: email, purpose: 'register_email', code: sendRes.body.devCode });
  const registrationToken = verifyRes.body.registrationToken as string;
  return { userId, registrationToken };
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

  it('sets the company role and clears the draft, given a valid registration token', async () => {
    const { userId, registrationToken } = await startAndVerify('role-flow@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${registrationToken}`)
      .send({ role: 'VENDOR' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      companyId: expect.any(String),
      status: 'complete',
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      userId,
    });

    const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
    expect(company?.role).toBe('VENDOR');

    const draft = await prisma.registrationDraft.findUnique({ where: { userId } });
    expect(draft).toBeNull();
  });

  it('issues a usable session so the client can immediately call an authenticated route', async () => {
    const { userId, registrationToken } = await startAndVerify('role-session@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${registrationToken}`)
      .send({ role: 'VENDOR' });

    expect(res.status).toBe(200);
    expect(res.body.accessToken.length).toBeGreaterThan(0);
    expect(res.body.refreshToken.length).toBeGreaterThan(0);
    expect(res.body.userId).toBe(userId);

    const meRes = await request(app)
      .get('/company/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.id).toBe(res.body.companyId);
    expect(meRes.body.role).toBe('VENDOR');
  });

  it('rejects role selection with no Authorization header at all, even with the correct userId in the body', async () => {
    // This is the C1 attack: an attacker who only learned the victim's userId
    // (e.g. via GET /auth/register/resume?email=victim@example.com) tries to
    // drive role selection directly, without ever having proven control of the
    // victim's mailbox.
    const { userId } = await startAndVerify('attacker-target@example.com');

    const res = await request(app).post('/auth/register/role').send({ userId, role: 'VENDOR' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'missing_registration_token' });

    // And the victim's account must be untouched.
    const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
    expect(company?.role).toBeNull();
    const draft = await prisma.registrationDraft.findUnique({ where: { userId } });
    expect(draft).not.toBeNull();
  });

  it('rejects role selection with a garbage/forged bearer token', async () => {
    const { userId } = await startAndVerify('forged-token@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', 'Bearer not-a-real-token')
      .send({ userId, role: 'VENDOR' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_registration_token' });
  });

  it('rejects role selection with a token of the wrong type (e.g. an access token)', async () => {
    const { userId } = await startAndVerify('wrong-token-type@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${signAccessToken(userId)}`)
      .send({ role: 'VENDOR' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_registration_token' });
  });

  it('rejects role selection before email verification (no token can exist yet)', async () => {
    const startRes = await request(app)
      .post('/auth/register/start')
      .send({ email: 'unverified@example.com', password: 'hunter2hunter2' });

    const res = await request(app)
      .post('/auth/register/role')
      .send({ userId: startRes.body.userId, role: 'BUYER' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'missing_registration_token' });
  });

  it('rejects role selection if the draft is somehow not marked email-verified (defense in depth)', async () => {
    // Not reachable through the normal API surface (otp/verify sets emailVerified
    // and issues the token atomically), but the route still checks the draft
    // directly rather than trusting the token's mere existence.
    const { userId, registrationToken } = await startAndVerify('defense-in-depth@example.com');
    await prisma.registrationDraft.update({ where: { userId }, data: { emailVerified: false } });

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${registrationToken}`)
      .send({ role: 'BUYER' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'email_not_verified' });
  });

  it('rejects a request missing the role field', async () => {
    const { registrationToken } = await startAndVerify('missing-role@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${registrationToken}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'role_required' });
  });

  it('a valid registration token cannot be used to set another user\'s role', async () => {
    // Even if an attacker somehow obtains their OWN valid token, it only ever
    // resolves to their own userId server-side, so it cannot be redirected at
    // a victim by also sending the victim's userId in the body.
    const attacker = await startAndVerify('attacker-own-account@example.com');
    const victim = await startAndVerify('victim-own-account@example.com');

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${attacker.registrationToken}`)
      .send({ userId: victim.userId, role: 'VENDOR' });

    expect(res.status).toBe(200);

    const attackerCompany = await prisma.company.findFirst({ where: { ownerUserId: attacker.userId } });
    expect(attackerCompany?.role).toBe('VENDOR');

    const victimCompany = await prisma.company.findFirst({ where: { ownerUserId: victim.userId } });
    expect(victimCompany?.role).toBeNull();
    const victimDraft = await prisma.registrationDraft.findUnique({ where: { userId: victim.userId } });
    expect(victimDraft).not.toBeNull();
  });
});

describe('resume-to-role path (GET /auth/register/resume + POST /auth/register/role)', () => {
  afterEach(async () => {
    await prisma.registrationDraft.deleteMany();
    await prisma.otpCode.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('lets a returning user complete role selection, but only after a fresh OTP verify — knowing the userId from resume is not enough', async () => {
    const email = 'resume-role@example.com';
    const { userId } = await startAndVerify(email);

    // Simulate the user closing the app (and discarding the original
    // registration token) and resuming later, possibly on a different device.
    const resumeRes = await request(app).get('/auth/register/resume').query({ email });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body).toEqual({ hasDraft: true, userId, currentStep: 'role', payload: {} });

    // Knowing the userId (as published by resume) is not sufficient — role
    // selection is still blocked without a fresh token.
    const blocked = await request(app).post('/auth/register/role').send({ userId, role: 'VENDOR' });
    expect(blocked.status).toBe(401);
    expect(blocked.body).toEqual({ error: 'missing_registration_token' });

    // The legitimate resume path: re-send and re-verify a fresh OTP for the
    // same email to obtain a new registration token, exactly as the fresh
    // registration path does.
    const sendRes = await request(app).post('/auth/otp/send').send({ key: email, purpose: 'register_email' });
    const verifyRes = await request(app)
      .post('/auth/otp/verify')
      .send({ key: email, purpose: 'register_email', code: sendRes.body.devCode });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.registrationToken).toEqual(expect.any(String));

    const res = await request(app)
      .post('/auth/register/role')
      .set('Authorization', `Bearer ${verifyRes.body.registrationToken}`)
      .send({ role: 'VENDOR' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      companyId: expect.any(String),
      status: 'complete',
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      userId,
    });

    const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
    expect(company?.role).toBe('VENDOR');
  });

  it('an attacker who only knows the victim email/userId via resume cannot hijack the role even by racing the resume response', async () => {
    const email = 'resume-attack-target@example.com';
    const { userId } = await startAndVerify(email);

    const resumeRes = await request(app).get('/auth/register/resume').query({ email });
    expect(resumeRes.body.userId).toBe(userId);
    expect(resumeRes.body.currentStep).toBe('role');

    // Attacker has everything resume publishes (userId, currentStep) but never
    // completed an OTP challenge themselves.
    const attack1 = await request(app).post('/auth/register/role').send({ userId, role: 'VENDOR' });
    expect(attack1.status).toBe(401);

    const attack2 = await request(app)
      .post('/auth/register/role')
      .set('Authorization', 'Bearer eyForged.Token.Value')
      .send({ userId, role: 'VENDOR' });
    expect(attack2.status).toBe(401);

    const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
    expect(company?.role).toBeNull();
    const draft = await prisma.registrationDraft.findUnique({ where: { userId } });
    expect(draft).not.toBeNull();
    expect(draft?.currentStep).toBe('role');
  });
});
