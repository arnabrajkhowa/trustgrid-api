// src/__tests__/schema.project-fields.test.ts
import { prisma } from '../db/prisma';

describe('Phase 3 schema additions', () => {
  afterEach(async () => {
    await prisma.projectMessage.deleteMany();
    await prisma.savedVendor.deleteMany();
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a targeted Project with messages, and a SavedVendor row', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'buyer@example.com', passwordHash: 'x' } });
    const vendorUser = await prisma.user.create({ data: { email: 'vendor@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER', legalNameDraft: 'Zoya Retail Ventures' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR', legalNameDraft: 'Sundaram Knits' } });

    const project = await prisma.project.create({
      data: {
        buyerCompanyId: buyer.id,
        vendorCompanyId: vendor.id,
        origin: 'TARGETED',
        stage: 'REQUESTED',
        category: "Men's Wear — Shirts",
        quantity: '5,000 units',
        budgetRange: '₹8L – ₹9L',
        timeline: '6 weeks',
        notes: 'Cotton shirting, sample required before bulk order.',
      },
    });

    const message = await prisma.projectMessage.create({
      data: { projectId: project.id, senderCompanyId: vendor.id, body: 'Can you do ₹8.2L?', isOffer: true, amount: '₹8.2L' },
    });

    const saved = await prisma.savedVendor.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id },
    });

    const found = await prisma.project.findUnique({ where: { id: project.id }, include: { messages: true } });
    expect(found?.origin).toBe('TARGETED');
    expect(found?.stage).toBe('REQUESTED');
    expect(found?.messages).toHaveLength(1);
    expect(found?.messages[0].isOffer).toBe(true);
    expect(saved.vendorCompanyId).toBe(vendor.id);

    // An OPEN_POST project has no vendor yet.
    const openPost = await prisma.project.create({
      data: {
        buyerCompanyId: buyer.id,
        origin: 'OPEN_POST',
        stage: 'REQUESTED',
        category: "Kids & Infant Wear",
        quantity: '2,000 units',
        budgetRange: '₹3L – ₹4L',
        timeline: '4 weeks',
      },
    });
    expect(openPost.vendorCompanyId).toBeNull();
  });

  it('rejects a duplicate SavedVendor for the same buyer+vendor pair', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'buyer2@example.com', passwordHash: 'x' } });
    const vendorUser = await prisma.user.create({ data: { email: 'vendor2@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });

    await prisma.savedVendor.create({ data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id } });
    await expect(
      prisma.savedVendor.create({ data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id } })
    ).rejects.toThrow();
  });
});
