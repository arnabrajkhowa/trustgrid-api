import { generateAndStoreOtp, verifyStoredOtp } from '../utils/otp';
import { prisma } from '../db/prisma';

describe('otp utils', () => {
  afterEach(async () => {
    await prisma.otpCode.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('generates a 6-digit code and verifies it correctly', async () => {
    const code = await generateAndStoreOtp('test@example.com', 'register_email');
    expect(code).toMatch(/^\d{6}$/);

    const result = await verifyStoredOtp('test@example.com', 'register_email', code);
    expect(result).toEqual({ ok: true });
  });

  it('rejects a wrong code and locks out after 3 attempts', async () => {
    await generateAndStoreOtp('locked@example.com', 'register_email');

    await verifyStoredOtp('locked@example.com', 'register_email', '000000');
    await verifyStoredOtp('locked@example.com', 'register_email', '000000');
    const third = await verifyStoredOtp('locked@example.com', 'register_email', '000000');

    expect(third).toEqual({ ok: false, reason: 'too_many_attempts' });
  });
});
