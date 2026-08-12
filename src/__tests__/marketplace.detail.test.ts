import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';

describe('GET /marketplace/:id', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns full detail for a seeded listing', async () => {
    const owner = await prisma.user.create({ data: { email: 'detail-owner@seed.example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: {
        ownerUserId: owner.id,
        isSeedListing: true,
        legalNameDraft: 'Detail Test Vendor',
        primaryCategory: "Men's Wear",
        location: 'Tiruppur, Tamil Nadu',
        trustScore: 91,
        description: 'A vendor for testing detail views.',
        role: 'VENDOR',
      },
    });

    const res = await request(app).get(`/marketplace/${company.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: company.id,
      legalNameDraft: 'Detail Test Vendor',
      primaryCategory: "Men's Wear",
      location: 'Tiruppur, Tamil Nadu',
      moq: null,
      trustScore: 91,
      verifiedBadge: true,
      band: 'unrated',
      bandLabel: 'Unrated/New',
      bandBg: 'rgba(100,116,139,.15)',
      bandFg: '#64748b',
      description: 'A vendor for testing detail views.',
    });
  });

  it('returns 404 for a non-seed company (real accounts are never publicly exposed in Phase 1)', async () => {
    const owner = await prisma.user.create({ data: { email: 'real-owner@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: { ownerUserId: owner.id, isSeedListing: false, legalNameDraft: 'Real Registrant Co.' },
    });

    const res = await request(app).get(`/marketplace/${company.id}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).get('/marketplace/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
