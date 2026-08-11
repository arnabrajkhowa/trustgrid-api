import { Router } from 'express';
import { prisma } from '../db/prisma';
import { hashPassword, verifyPassword } from '../utils/password';
import { generateAndStoreOtp, verifyStoredOtp } from '../utils/otp';
import {
  signAccessToken,
  signRefreshToken,
  signRegistrationToken,
  verifyRefreshToken,
  verifyRegistrationToken,
} from '../utils/tokens';

export const authRouter = Router();

authRouter.post('/register/start', async (req, res) => {
  const { email, phone, password } = req.body as { email?: string; phone?: string; password?: string };

  if (!email || !password) {
    return res.status(400).json({ error: 'email_and_password_required' });
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: 'email_taken' });
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { email, phone: phone ?? null, passwordHash },
  });

  await prisma.company.create({
    data: { ownerUserId: user.id },
  });

  await prisma.registrationDraft.create({
    data: {
      userId: user.id,
      currentStep: 'otp',
      emailVerified: false,
      payload: {},
    },
  });

  res.status(201).json({ userId: user.id, currentStep: 'otp' });
});

authRouter.post('/otp/send', async (req, res) => {
  const { key, purpose } = req.body as { key?: string; purpose?: string };
  if (!key || !purpose) {
    return res.status(400).json({ error: 'key_and_purpose_required' });
  }

  const code = await generateAndStoreOtp(key, purpose);

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEV-ONLY] OTP for ${key} (${purpose}): ${code}`);
    return res.status(200).json({ sent: true, devCode: code });
  }

  // Real SMS/email dispatch is a Phase 6 vendor integration — not built here.
  res.status(200).json({ sent: true });
});

authRouter.post('/otp/verify', async (req, res) => {
  const { key, purpose, code } = req.body as { key?: string; purpose?: string; code?: string };
  if (!key || !purpose || !code) {
    return res.status(400).json({ error: 'key_purpose_and_code_required' });
  }

  const result = await verifyStoredOtp(key, purpose, code);
  if (!result.ok) {
    return res.status(400).json({ verified: false, reason: result.reason });
  }

  if (purpose === 'register_email') {
    const user = await prisma.user.findUnique({ where: { email: key } });
    if (user) {
      await prisma.registrationDraft.update({
        where: { userId: user.id },
        data: { emailVerified: true, currentStep: 'role' },
      });
      // Proof of email ownership, valid for the rest of the registration session.
      // POST /register/role requires this instead of trusting a userId in the body —
      // otherwise anyone who learns a userId (e.g. via GET /register/resume) could
      // set another user's role. Resuming at the role step (possibly on a new
      // device) goes through this same otp/send -> otp/verify path to mint a fresh
      // token, so it never bypasses the check.
      return res.status(200).json({ verified: true, registrationToken: signRegistrationToken(user.id) });
    }
  }

  res.status(200).json({ verified: true });
});

authRouter.post('/register/role', async (req, res) => {
  const { role } = req.body as { role?: 'VENDOR' | 'BUYER' | 'BOTH' };
  if (!role) {
    return res.status(400).json({ error: 'role_required' });
  }

  const authHeader = req.header('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : undefined;
  if (!token) {
    return res.status(401).json({ error: 'missing_registration_token' });
  }

  let userId: string;
  try {
    ({ userId } = verifyRegistrationToken(token));
  } catch {
    return res.status(401).json({ error: 'invalid_registration_token' });
  }

  const draft = await prisma.registrationDraft.findUnique({ where: { userId } });
  if (!draft) {
    return res.status(404).json({ error: 'user_not_found' });
  }
  if (!draft.emailVerified) {
    return res.status(400).json({ error: 'email_not_verified' });
  }

  const company = await prisma.company.findFirstOrThrow({ where: { ownerUserId: userId } });
  await prisma.company.update({ where: { id: company.id }, data: { role } });
  await prisma.registrationDraft.delete({ where: { userId } });

  // Registration is complete, so the client needs a real session: every screen it
  // reaches next hits requireAuth, and the short-lived registration token is not
  // an access token. Same shape as POST /auth/login, plus the registration result,
  // so the client can store it exactly as it stores a login response.
  res.status(200).json({
    companyId: company.id,
    status: 'complete',
    accessToken: signAccessToken(userId),
    refreshToken: signRefreshToken(userId),
    userId,
  });
});

authRouter.get('/register/resume', async (req, res) => {
  const email = req.query.email as string | undefined;
  if (!email) {
    return res.status(400).json({ error: 'email_required' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return res.status(200).json({ hasDraft: false });
  }

  const draft = await prisma.registrationDraft.findUnique({ where: { userId: user.id } });
  if (!draft) {
    return res.status(200).json({ hasDraft: false });
  }

  res.status(200).json({ hasDraft: true, userId: user.id, currentStep: draft.currentStep, payload: draft.payload });
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    return res.status(400).json({ error: 'email_and_password_required' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  res.status(200).json({
    accessToken: signAccessToken(user.id),
    refreshToken: signRefreshToken(user.id),
    userId: user.id,
  });
});

authRouter.post('/password/forgot', async (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email) {
    return res.status(400).json({ error: 'email_required' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    // Same response shape either way — don't leak which emails are registered.
    return res.status(200).json({ sent: true });
  }

  const code = await generateAndStoreOtp(email, 'reset_password');

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEV-ONLY] Password reset OTP for ${email}: ${code}`);
    return res.status(200).json({ sent: true, devCode: code });
  }

  res.status(200).json({ sent: true });
});

authRouter.post('/password/reset', async (req, res) => {
  const { email, code, newPassword } = req.body as { email?: string; code?: string; newPassword?: string };
  if (!email || !code || !newPassword) {
    return res.status(400).json({ reset: false, reason: 'missing_fields' });
  }

  const result = await verifyStoredOtp(email, 'reset_password', code);
  if (!result.ok) {
    return res.status(400).json({ reset: false, reason: result.reason });
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({ where: { email }, data: { passwordHash } });

  res.status(200).json({ reset: true });
});

authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) {
    return res.status(400).json({ error: 'refreshToken_required' });
  }

  try {
    const { userId } = verifyRefreshToken(refreshToken);
    res.status(200).json({
      accessToken: signAccessToken(userId),
      refreshToken: signRefreshToken(userId),
    });
  } catch {
    res.status(401).json({ error: 'invalid_refresh_token' });
  }
});
