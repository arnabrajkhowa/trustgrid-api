// src/__tests__/marketplace.search.test.ts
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

describe('GET /marketplace — category filter (seeded listings)', () => {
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

describe('GET /marketplace — real verified companies', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('includes a real VERIFIED company alongside seeded listings, with band info', async () => {
    const user = await prisma.user.create({ data: { email: 'realvendor@example.com', passwordHash: 'x' } });
    await prisma.company.create({
      data: {
        ownerUserId: user.id,
        legalNameDraft: 'Real Verified Vendor',
        primaryCategory: "Men's Wear",
        location: 'Tiruppur',
        verificationStatus: 'VERIFIED',
        trustScore: 82,
      },
    });

    const res = await request(app).get('/marketplace?query=Real Verified');
    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].band).toBe('gold');
    expect(res.body.results[0].bandLabel).toBe('Gold');
    expect(res.body.results[0].bandFg).toBe('#3b82f6');
  });

  it('excludes an UNVERIFIED, non-seed company', async () => {
    const user = await prisma.user.create({ data: { email: 'unverified@example.com', passwordHash: 'x' } });
    await prisma.company.create({
      data: { ownerUserId: user.id, legalNameDraft: 'Not Yet Verified', verificationStatus: 'UNVERIFIED' },
    });

    const res = await request(app).get('/marketplace');
    expect(res.body.results).toHaveLength(0);
  });

  it('filters by trust score band', async () => {
    const goldUser = await prisma.user.create({ data: { email: 'gold@example.com', passwordHash: 'x' } });
    const bronzeUser = await prisma.user.create({ data: { email: 'bronze@example.com', passwordHash: 'x' } });
    await prisma.company.create({ data: { ownerUserId: goldUser.id, legalNameDraft: 'Gold Vendor', verificationStatus: 'VERIFIED', trustScore: 75 } });
    await prisma.company.create({ data: { ownerUserId: bronzeUser.id, legalNameDraft: 'Bronze Vendor', verificationStatus: 'VERIFIED', trustScore: 30 } });

    const res = await request(app).get('/marketplace?band=gold');
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].legalNameDraft).toBe('Gold Vendor');
  });
});
