import crypto from 'crypto';
import { prisma } from '../db/prisma';
import { hashPassword, verifyPassword } from './password';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

export async function generateAndStoreOtp(key: string, purpose: string): Promise<string> {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const codeHash = await hashPassword(code);

  await prisma.otpCode.create({
    data: {
      key,
      purpose,
      codeHash,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
  });

  return code;
}

type VerifyResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'expired' | 'mismatch' | 'too_many_attempts' };

export async function verifyStoredOtp(key: string, purpose: string, code: string): Promise<VerifyResult> {
  const record = await prisma.otpCode.findFirst({
    where: { key, purpose },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) return { ok: false, reason: 'not_found' };
  if (record.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'too_many_attempts' };
  if (record.expiresAt < new Date()) return { ok: false, reason: 'expired' };

  const matches = await verifyPassword(code, record.codeHash);

  if (!matches) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    const updated = await prisma.otpCode.findUnique({ where: { id: record.id } });
    if (updated && updated.attempts >= MAX_ATTEMPTS) {
      return { ok: false, reason: 'too_many_attempts' };
    }
    return { ok: false, reason: 'mismatch' };
  }

  return { ok: true };
}
