import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

async function seedVendor(overrides: Partial<{
  legalNameDraft: string; primaryCategory: string; location: string; trustScore: number;
}>) {
  const owner = await prisma.user.create({
    data: { email: `${Math.random()}@seed.example.com`, passwordHash: 'x' },
  });
  return prisma.company.create({
    data: {
      ownerUserId: owner.id,
      isSeedListing: true,
      legalNameDraft: overrides.legalNameDraft ?? 'Sundaram Knits Pvt. Ltd.',
      primaryCategory: overrides.primaryCategory ?? "Men's Wear",
      location: overrides.location ?? 'Tiruppur, Tamil Nadu',
      trustScore: overrides.trustScore ?? 82,
      role: 'VENDOR',
    },
  });
}

describe('GET /marketplace', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns seeded vendors matching a category filter', async () => {
    await seedVendor({ primaryCategory: "Men's Wear" });
    await seedVendor({ primaryCategory: 'Fabrics & Textiles', legalNameDraft: 'Coimbatore Cotton Co.' });

    const res = await request(app).get('/marketplace').query({ category: "Men's Wear" });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0]).toMatchObject({ primaryCategory: "Men's Wear", verifiedBadge: true });
  });

  it('returns an empty array (not an error) when nothing matches', async () => {
    const res = await request(app).get('/marketplace').query({ category: 'Nonexistent Category' });
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
  });
});
