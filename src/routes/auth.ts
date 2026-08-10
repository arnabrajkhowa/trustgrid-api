import { Router } from 'express';
import { prisma } from '../db/prisma';
import { hashPassword } from '../utils/password';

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
