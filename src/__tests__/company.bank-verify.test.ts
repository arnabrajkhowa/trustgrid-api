import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function setup(email: string) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
  return { user, company, token: signAccessToken(user.id) };
}

describe('POST /company/bank/verify', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('verifies a well-formed account number and IFSC', async () => {
    const { company, token } = await setup('bank-verify@example.com');

    const res = await request(app)
      .post('/company/bank/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountNumber: '123456781234', ifsc: 'HDFC0001234' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verified: true, bankAccountMasked: '••••••••1234' });

    const updated = await prisma.company.findUnique({ where: { id: company.id } });
    expect(updated?.bankVerifiedAt).not.toBeNull();
    expect(updated?.bankAccountMasked).toBe('••••••••1234');
  });

  it('rejects a malformed IFSC', async () => {
    const { token } = await setup('bank-verify-bad-ifsc@example.com');

    const res = await request(app)
      .post('/company/bank/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountNumber: '123456781234', ifsc: 'not-an-ifsc' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ verified: false, error: 'invalid_ifsc' });
  });

  it('rejects a malformed account number', async () => {
    const { token } = await setup('bank-verify-bad-acc@example.com');

    const res = await request(app)
      .post('/company/bank/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountNumber: 'abc', ifsc: 'HDFC0001234' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ verified: false, error: 'invalid_account_number' });
  });
});
