import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

// The routes fire the recompute off without awaiting it (it must not delay the
// response), so tests poll for the resulting write instead of assuming it has
// already landed by the time the response arrives.
async function waitForOperationalScore(companyId: string, expected: number, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let latest: number | null | undefined;
  while (Date.now() < deadline) {
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    latest = company?.operationalScore;
    if (latest === expected) return company;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`operationalScore never reached ${expected} (last seen: ${latest})`);
}

async function setup(email: string, verificationStatus: 'VERIFIED' | 'PENDING') {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({
    data: {
      ownerUserId: user.id,
      role: 'VENDOR',
      verificationStatus,
      // Four of the eight operational signals are satisfied by scalars alone.
      description: 'A vendor.',
      websiteUrl: 'https://example.com',
      productionCapacity: '1,000 units',
      moq: '100 units',
      ...(verificationStatus === 'VERIFIED'
        ? {
            identityScore: 100,
            financialScore: 100,
            operationalScore: 50,
            trackRecordScore: 72,
            complianceScore: 85,
            trustScore: 100 * 0.25 + 100 * 0.2 + 50 * 0.2 + 72 * 0.25 + 85 * 0.1,
          }
        : {}),
    },
  });
  return { user, company, token: signAccessToken(user.id) };
}

describe('Operational score recompute on profile edit', () => {
  afterEach(async () => {
    await prisma.trustScoreEvent.deleteMany();
    await prisma.document.deleteMany();
    await prisma.director.deleteMany();
    await prisma.companyLink.deleteMany();
    await prisma.portfolioLink.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('refreshes a VERIFIED company\'s operational and trust scores when a director is added', async () => {
    const { company, token } = await setup('recompute-verified@example.com', 'VERIFIED');

    const createRes = await request(app)
      .post('/company/directors')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Priya Rao', email: 'priya@example.com' });
    expect(createRes.status).toBe(201);

    // 5 of 8 operational signals now satisfied.
    const updated = await waitForOperationalScore(company.id, 62.5);
    expect(updated?.trustScore).toBeCloseTo(100 * 0.25 + 100 * 0.2 + 62.5 * 0.2 + 72 * 0.25 + 85 * 0.1, 5);

    const scoreRes = await request(app).get('/company/trust-score').set('Authorization', `Bearer ${token}`);
    expect(scoreRes.status).toBe(200);
    const operational = scoreRes.body.pillars.find((p: { name: string }) => p.name === 'Operational capability');
    expect(operational.pct).toBe('63%');
  });

  it('reflects a portfolio link addition and its removal', async () => {
    const { company, token } = await setup('recompute-portfolio@example.com', 'VERIFIED');

    const createRes = await request(app)
      .post('/company/portfolio-links')
      .set('Authorization', `Bearer ${token}`)
      .send({ url: 'https://example.com/case' });
    expect(createRes.status).toBe(201);
    await waitForOperationalScore(company.id, 62.5);

    const deleteRes = await request(app)
      .delete(`/company/portfolio-links/${createRes.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);
    await waitForOperationalScore(company.id, 50);
  });

  it('leaves a PENDING company\'s scores untouched — recompute is a no-op before verification', async () => {
    const { company, token } = await setup('recompute-pending@example.com', 'PENDING');

    const createRes = await request(app)
      .post('/company/directors')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Priya Rao', email: 'priya@example.com' });
    expect(createRes.status).toBe(201);

    // Give any fire-and-forget recompute time to land before asserting it did not.
    await new Promise((resolve) => setTimeout(resolve, 300));

    const updated = await prisma.company.findUnique({ where: { id: company.id } });
    expect(updated?.operationalScore).toBeNull();
    expect(updated?.trustScore).toBeNull();
    expect(updated?.verificationStatus).toBe('PENDING');
  });
});
