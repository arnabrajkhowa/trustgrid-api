import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('GET /company/trust-score/events', () => {
  afterEach(async () => {
    await prisma.trustScoreEvent.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns reverse-chronological history with summary stats', async () => {
    const user = await prisma.user.create({ data: { email: 'trust-events@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: { ownerUserId: user.id, role: 'VENDOR', verificationStatus: 'VERIFIED', trustScore: 78 },
    });
    const token = signAccessToken(user.id);

    await prisma.trustScoreEvent.create({ data: { companyId: company.id, pillar: 'Financial health', event: 'FY24 financials uploaded', scoreDelta: 1.1 } });
    await new Promise((r) => setTimeout(r, 5));
    await prisma.trustScoreEvent.create({ data: { companyId: company.id, pillar: 'Compliance & risk', event: 'WRAP certification expired', scoreDelta: -1.5 } });

    const res = await request(app).get('/company/trust-score/events').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.trustHistory).toHaveLength(2);
    expect(res.body.trustHistory[0].event).toBe('WRAP certification expired');
    expect(res.body.trustHistory[0].delta).toBe('-1.5');
    expect(res.body.trustHistory[1].delta).toBe('+1.1');
    expect(res.body.historyStats).toHaveLength(3);
    expect(res.body.historyStats[0]).toEqual({ label: 'Total events', value: '2', color: '#0f172a' });
  });
});
