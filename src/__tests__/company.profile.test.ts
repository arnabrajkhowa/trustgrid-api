import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

describe('PATCH /company/profile', () => {
  afterEach(async () => {
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('updates only the fields provided', async () => {
    const user = await prisma.user.create({ data: { email: 'patch-test@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
    const token = signAccessToken(user.id);

    const res = await request(app)
      .patch('/company/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        description: 'A garment manufacturer.', productionCapacity: '20,000 units/month', isExporter: true,
        primaryCategory: "Men's Wear", secondaryCategories: ['Fabrics & Textiles'],
      });

    expect(res.status).toBe(200);
    expect(res.body.description).toBe('A garment manufacturer.');
    expect(res.body.productionCapacity).toBe('20,000 units/month');
    expect(res.body.isExporter).toBe(true);
    expect(res.body.secondaryCategories).toEqual(['Fabrics & Textiles']);

    const inDb = await prisma.company.findUnique({ where: { id: company.id } });
    expect(inDb?.description).toBe('A garment manufacturer.');
  });

  it('rejects an attempt to set legalName directly', async () => {
    const user = await prisma.user.create({ data: { email: 'patch-locked@example.com', passwordHash: 'x' } });
    await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
    const token = signAccessToken(user.id);

    const res = await request(app)
      .patch('/company/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ legalName: 'Sneaky Change Pvt Ltd' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'legal_name_is_locked' });
  });

  it('rejects secondaryCategories that is not an array', async () => {
    const user = await prisma.user.create({ data: { email: 'patch-bad-categories@example.com', passwordHash: 'x' } });
    await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
    const token = signAccessToken(user.id);

    const res = await request(app)
      .patch('/company/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ secondaryCategories: 'Fabrics & Textiles' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'secondary_categories_must_be_array' });
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).patch('/company/profile').send({ description: 'x' });
    expect(res.status).toBe(401);
  });

  it('returns 404 when the authenticated user has no company', async () => {
    const user = await prisma.user.create({ data: { email: 'patch-nocompany@example.com', passwordHash: 'x' } });
    const token = signAccessToken(user.id);

    const res = await request(app)
      .patch('/company/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ description: 'x' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'company_not_found' });
  });
});
