import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('Save/unsave vendor', () => {
  afterEach(async () => {
    await prisma.savedVendor.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setup() {
    const buyerUser = await prisma.user.create({ data: { email: 'save-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'save-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR', isSeedListing: true } });
    return { buyer, vendor, token: signAccessToken(buyerUser.id) };
  }

  it('saves a vendor, is idempotent, then unsaves', async () => {
    const { vendor, token } = await setup();

    const first = await request(app).post(`/marketplace/${vendor.id}/save`).set('Authorization', `Bearer ${token}`);
    expect(first.status).toBe(200);

    const second = await request(app).post(`/marketplace/${vendor.id}/save`).set('Authorization', `Bearer ${token}`);
    expect(second.status).toBe(200);
    expect(await prisma.savedVendor.count()).toBe(1);

    const del = await request(app).delete(`/marketplace/${vendor.id}/save`).set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);
    expect(await prisma.savedVendor.count()).toBe(0);
  });

  it('rejects saving without auth', async () => {
    const { vendor } = await setup();
    const res = await request(app).post(`/marketplace/${vendor.id}/save`);
    expect(res.status).toBe(401);
  });

  it('unsaving a vendor that was never saved is a no-op 204', async () => {
    const { vendor, token } = await setup();
    const del = await request(app).delete(`/marketplace/${vendor.id}/save`).set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);
  });

  it('rejects saving a nonexistent/unverified vendor id with 404', async () => {
    const { token } = await setup();
    const res = await request(app)
      .post('/marketplace/00000000-0000-0000-0000-000000000000/save')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(await prisma.savedVendor.count()).toBe(0);
  });
});
