import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('POST /projects and GET /projects', () => {
  afterEach(async () => {
    await prisma.projectMessage.deleteMany();
    await prisma.project.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setup() {
    const buyerUser = await prisma.user.create({ data: { email: 'pc-buyer@example.com', passwordHash: 'x' } });
    const buyer = await prisma.company.create({ data: { ownerUserId: buyerUser.id, role: 'BUYER', legalNameDraft: 'Zoya Retail Ventures' } });
    const vendorUser = await prisma.user.create({ data: { email: 'pc-vendor@example.com', passwordHash: 'x' } });
    const vendor = await prisma.company.create({ data: { ownerUserId: vendorUser.id, role: 'VENDOR', legalNameDraft: 'Sundaram Knits' } });
    return { buyer, vendor, buyerToken: signAccessToken(buyerUser.id), vendorToken: signAccessToken(vendorUser.id) };
  }

  it('creates a targeted request, and it appears in both buyer-created and vendor lists', async () => {
    const { vendor, buyerToken, vendorToken } = await setup();

    const create = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        vendorCompanyId: vendor.id,
        category: "Men's Wear — Shirts",
        quantity: '5,000 units',
        budgetRange: '₹8L – ₹9L',
        timeline: '6 weeks',
        notes: 'Cotton shirting, sample required before bulk order.',
      });
    expect(create.status).toBe(201);
    expect(create.body.origin).toBe('TARGETED');
    expect(create.body.stage).toBe('REQUESTED');
    expect(create.body.vendorCompany.legalNameDraft).toBe('Sundaram Knits');

    const buyerList = await request(app).get('/projects?as=buyer&view=created').set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerList.body.projects).toHaveLength(1);

    const vendorList = await request(app).get('/projects?as=vendor').set('Authorization', `Bearer ${vendorToken}`);
    expect(vendorList.body.projects).toHaveLength(1);
    expect(vendorList.body.projects[0].buyerCompany.legalNameDraft).toBe('Zoya Retail Ventures');
  });

  it('creates an open post with no vendor, and it does not appear in "received" until claimed', async () => {
    const { buyerToken } = await setup();

    const create = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ category: 'Kids & Infant Wear', quantity: '2,000 units', budgetRange: '₹3L – ₹4L', timeline: '4 weeks' });
    expect(create.status).toBe(201);
    expect(create.body.origin).toBe('OPEN_POST');
    expect(create.body.vendorCompanyId).toBeNull();

    const created = await request(app).get('/projects?as=buyer&view=created').set('Authorization', `Bearer ${buyerToken}`);
    expect(created.body.projects).toHaveLength(1);

    const received = await request(app).get('/projects?as=buyer&view=received').set('Authorization', `Bearer ${buyerToken}`);
    expect(received.body.projects).toHaveLength(0);
  });

  it('rejects a request missing required fields', async () => {
    const { vendor, buyerToken } = await setup();
    const res = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ vendorCompanyId: vendor.id, category: "Men's Wear" });
    expect(res.status).toBe(400);
  });

  it('rejects targeting your own company', async () => {
    const { buyer, buyerToken } = await setup();
    const res = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ vendorCompanyId: buyer.id, category: 'X', quantity: '1', budgetRange: '₹1L', timeline: '1 week' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('cannot_target_own_company');
  });
});
