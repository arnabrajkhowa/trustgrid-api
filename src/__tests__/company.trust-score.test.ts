import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('GET /company/trust-score', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns the full pillar breakdown for a verified company', async () => {
    const user = await prisma.user.create({ data: { email: 'trust-score@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: {
        ownerUserId: user.id, role: 'VENDOR', verificationStatus: 'VERIFIED',
        trustScore: 82.5, identityScore: 100, financialScore: 100, operationalScore: 62.5,
        trackRecordScore: 72, complianceScore: 85,
      },
    });
    const token = signAccessToken(user.id);

    const res = await request(app).get('/company/trust-score').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.mainScore).toBe(82.5);
    expect(res.body.mainBand).toBe('gold');
    expect(res.body.mainBandLabel).toBe('Gold');
    expect(res.body.pillars).toHaveLength(5);
    expect(res.body.pillars[0]).toEqual({ name: 'Identity & regulatory verification', weight: '25%', pct: '100%', value: '100', note: 'All identity documents verified.' });
    expect(res.body.pillars[3].name).toBe('Track record');
  });
});
