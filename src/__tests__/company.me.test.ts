import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function createVerifiedUser(email: string) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({
    data: {
      ownerUserId: user.id,
      legalNameDraft: 'Draft Co',
      role: 'VENDOR',
      secondaryCategories: ['Textiles', 'Apparel'],
    },
  });
  return { user, company };
}

describe('GET /company/me', () => {
  afterEach(async () => {
    await prisma.document.deleteMany();
    await prisma.director.deleteMany();
    await prisma.companyLink.deleteMany();
    await prisma.portfolioLink.deleteMany();
    await prisma.trustScoreEvent.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns the authenticated user\'s company profile', async () => {
    const { user, company } = await createVerifiedUser('me-test@example.com');
    await prisma.director.create({ data: { companyId: company.id, name: 'D1', email: 'd1@example.com' } });
    await prisma.document.create({
      data: { companyId: company.id, type: 'GST', status: 'UPLOADED', imageBase64: 'ZmFrZQ==' },
    });

    const token = signAccessToken(user.id);
    const res = await request(app).get('/company/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(company.id);
    expect(res.body.legalNameDraft).toBe('Draft Co');
    expect(res.body.directors).toHaveLength(1);
    expect(res.body.documents).toHaveLength(1);
    expect(res.body.documents[0]).not.toHaveProperty('imageBase64');
    expect(res.body.secondaryCategories).toEqual(['Textiles', 'Apparel']);
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/company/me');
    expect(res.status).toBe(401);
  });
});
