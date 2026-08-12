import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('GET /projects/:id', () => {
  afterEach(async () => {
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns the project to buyer and vendor, 404s for an unrelated company', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'pd-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'pd-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const outsiderUser = await prisma.user.create({ data: { email: 'pd-outsider@example.com', passwordHash: 'x' } });
    await prisma.company.create({ data: { ownerUserId: outsiderUser.id, role: 'BUYER' } });

    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });

    const asBuyer = await request(app).get(`/projects/${project.id}`).set('Authorization', `Bearer ${signAccessToken(buyerUser.id)}`);
    expect(asBuyer.status).toBe(200);

    const asVendor = await request(app).get(`/projects/${project.id}`).set('Authorization', `Bearer ${signAccessToken(vendorUser.id)}`);
    expect(asVendor.status).toBe(200);

    const asOutsider = await request(app).get(`/projects/${project.id}`).set('Authorization', `Bearer ${signAccessToken(outsiderUser.id)}`);
    expect(asOutsider.status).toBe(404);
  });
});
