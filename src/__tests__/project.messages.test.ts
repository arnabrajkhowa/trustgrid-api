import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('Negotiation messages', () => {
  afterEach(async () => {
    await prisma.projectMessage.deleteMany();
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupNegotiating() {
    const buyerUser = await prisma.user.create({ data: { email: 'msg-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const vendorUser = await prisma.user.create({ data: { email: 'msg-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, vendorCompanyId: vendor.id, origin: 'TARGETED', stage: 'NEGOTIATING', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });
    return { project, buyer, vendor, buyerToken: signAccessToken(buyerUser.id), vendorToken: signAccessToken(vendorUser.id) };
  }

  it('vendor sends a counter-offer, buyer reads the thread', async () => {
    const { project, vendor, vendorToken, buyerToken } = await setupNegotiating();

    const send = await request(app)
      .post(`/projects/${project.id}/messages`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ body: 'Can you do ₹8.2L for 5,000 units, 6 weeks?', amount: '₹8.2L' });
    expect(send.status).toBe(201);
    expect(send.body.isOffer).toBe(true);

    const list = await request(app).get(`/projects/${project.id}/messages`).set('Authorization', `Bearer ${buyerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.messages).toHaveLength(1);
    expect(list.body.messages[0].senderCompanyId).toBe(vendor.id);
  });

  it('a plain chat message is not an offer', async () => {
    const { project, buyerToken } = await setupNegotiating();
    const send = await request(app)
      .post(`/projects/${project.id}/messages`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ body: '₹8.4L works with sample approval upfront. Counter-offer sent.' });
    expect(send.body.isOffer).toBe(false);
    expect(send.body.amount).toBeNull();
  });

  it('rejects messaging on a project that is not NEGOTIATING', async () => {
    const buyerUser = await prisma.user.create({ data: { email: 'msg-buyer2@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER' } });
    const project = await prisma.project.create({
      data: { buyerCompanyId: buyer.id, origin: 'OPEN_POST', stage: 'REQUESTED', category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' },
    });
    const res = await request(app)
      .post(`/projects/${project.id}/messages`)
      .set('Authorization', `Bearer ${signAccessToken(buyerUser.id)}`)
      .send({ body: 'hello' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_stage');
  });
});
