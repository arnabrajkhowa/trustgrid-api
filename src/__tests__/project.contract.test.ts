import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('POST /projects/:id/contract', () => {
  afterEach(async () => {
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('either party can finalize a NEGOTIATING project into CONTRACT', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'ct-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'ct-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', stage: 'NEGOTIATING', category: 'X', quantity: '5,000 units', budgetRange: '₹8L', timeline: '6 weeks' },
    });

    const res = await request(app)
      .post(`/projects/${project.id}/contract`)
      .set('Authorization', `Bearer ${signAccessToken(vendorUser.id)}`)
      .send({ agreedAmount: '₹8.4L' });

    expect(res.status).toBe(200);
    expect(res.body.stage).toBe('CONTRACT');
    expect(res.body.agreedAmount).toBe('₹8.4L');
  });

  it('rejects finalizing a project that is not NEGOTIATING', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'ct-buyer2@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, origin: 'OPEN_POST', stage: 'REQUESTED', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });

    const res = await request(app)
      .post(`/projects/${project.id}/contract`)
      .set('Authorization', `Bearer ${signAccessToken(buyerUser.id)}`)
      .send({ agreedAmount: '₹1L' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_stage');
  });

  it('requires agreedAmount', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'ct-buyer3@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'ct-vendor3@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', stage: 'NEGOTIATING', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });

    const res = await request(app)
      .post(`/projects/${project.id}/contract`)
      .set('Authorization', `Bearer ${signAccessToken(buyerUser.id)}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('a company with no stake in the project cannot finalize the contract', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'ct-buyer4@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'ct-vendor4@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', stage: 'NEGOTIATING', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });
    const outsiderUser = await prisma.user.create({ data: { email: 'ct-outsider@example.com', passwordHash: 'x' } });
    await prisma.company.create({ data: { ownerUserId: outsiderUser.id, role: 'BUYER' } });

    const res = await request(app)
      .post(`/projects/${project.id}/contract`)
      .set('Authorization', `Bearer ${signAccessToken(outsiderUser.id)}`)
      .send({ agreedAmount: '₹1L' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });
});
