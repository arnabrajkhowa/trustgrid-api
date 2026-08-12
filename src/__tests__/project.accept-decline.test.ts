import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('Accept/decline a project request', () => {
  afterEach(async () => {
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupProject() {
    const buyerUser = await prisma.user.create({ data: { email: 'ad-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'ad-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });
    return { project, buyerUser, vendorUser, vendorToken: signAccessToken(vendorUser.id), buyerToken: signAccessToken(buyerUser.id) };
  }

  it('vendor accepts a REQUESTED project, moving it to NEGOTIATING', async () => {
    const { project, vendorToken } = await setupProject();
    const res = await request(app).post(`/projects/${project.id}/accept`).set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe('NEGOTIATING');
  });

  it('the buyer cannot accept their own request', async () => {
    const { project, buyerToken } = await setupProject();
    const res = await request(app).post(`/projects/${project.id}/accept`).set('Authorization', `Bearer ${buyerToken}`);
    expect(res.status).toBe(404);
  });

  it('the buyer cannot decline their own request', async () => {
    const { project, buyerToken } = await setupProject();
    const res = await request(app)
      .post(`/projects/${project.id}/decline`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ reason: 'Not a fit.' });
    expect(res.status).toBe(404);
  });

  it('vendor declines with a reason, moving it to DECLINED', async () => {
    const { project, vendorToken } = await setupProject();
    const res = await request(app)
      .post(`/projects/${project.id}/decline`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ reason: 'MOQ too low for this fabric, capacity booked through next month.' });
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe('DECLINED');
    expect(res.body.declineReason).toBe('MOQ too low for this fabric, capacity booked through next month.');
  });

  it('decline without a reason is rejected', async () => {
    const { project, vendorToken } = await setupProject();
    const res = await request(app).post(`/projects/${project.id}/decline`).set('Authorization', `Bearer ${vendorToken}`).send({});
    expect(res.status).toBe(400);
  });

  it('cannot accept a project that is not REQUESTED', async () => {
    const { project, vendorToken } = await setupProject();
    await request(app).post(`/projects/${project.id}/accept`).set('Authorization', `Bearer ${vendorToken}`);
    const second = await request(app).post(`/projects/${project.id}/accept`).set('Authorization', `Bearer ${vendorToken}`);
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('invalid_stage');
  });

  it('cannot decline a project that is not REQUESTED', async () => {
    const { project, vendorToken } = await setupProject();
    await request(app).post(`/projects/${project.id}/accept`).set('Authorization', `Bearer ${vendorToken}`);
    const second = await request(app)
      .post(`/projects/${project.id}/decline`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ reason: 'Changed my mind.' });
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('invalid_stage');
  });
});
