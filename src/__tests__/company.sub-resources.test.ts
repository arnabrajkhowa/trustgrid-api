import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function setup(email: string) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
  return { user, company, token: signAccessToken(user.id) };
}

describe('Profile sub-resource endpoints', () => {
  afterEach(async () => {
    await prisma.director.deleteMany();
    await prisma.companyLink.deleteMany();
    await prisma.portfolioLink.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('adds and removes a director', async () => {
    const { token } = await setup('sub-directors@example.com');

    const createRes = await request(app)
      .post('/company/directors')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Priya Rao', email: 'priya@example.com' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('Priya Rao');

    const deleteRes = await request(app)
      .delete(`/company/directors/${createRes.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);

    const remaining = await prisma.director.findMany();
    expect(remaining).toHaveLength(0);
  });

  it('adds and removes a company link', async () => {
    const { token } = await setup('sub-links@example.com');

    const createRes = await request(app)
      .post('/company/links')
      .set('Authorization', `Bearer ${token}`)
      .send({ url: 'https://linkedin.com/company/example' });
    expect(createRes.status).toBe(201);

    const deleteRes = await request(app)
      .delete(`/company/links/${createRes.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);
  });

  it('adds and removes a portfolio link', async () => {
    const { token } = await setup('sub-portfolio@example.com');

    const createRes = await request(app)
      .post('/company/portfolio-links')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Case study', url: 'https://example.com/case' });
    expect(createRes.status).toBe(201);

    const deleteRes = await request(app)
      .delete(`/company/portfolio-links/${createRes.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);
  });

  it('rejects a director with no name or email', async () => {
    const { token } = await setup('sub-director-invalid@example.com');

    const res = await request(app)
      .post('/company/directors')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Priya Rao' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'name_and_email_required' });
    expect(await prisma.director.count()).toBe(0);
  });

  it('rejects a company link with no url', async () => {
    const { token } = await setup('sub-link-invalid@example.com');

    const res = await request(app)
      .post('/company/links')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'url_required' });
  });

  it('rejects a portfolio link with no url', async () => {
    const { token } = await setup('sub-portfolio-invalid@example.com');

    const res = await request(app)
      .post('/company/portfolio-links')
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Case study' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'url_required' });
  });

  it('returns 404 when deleting a director belonging to a different company', async () => {
    const owner = await setup('sub-owner@example.com');
    const attacker = await setup('sub-attacker@example.com');

    const director = await prisma.director.create({
      data: { companyId: owner.company.id, name: 'Owner Director', email: 'od@example.com' },
    });

    const res = await request(app)
      .delete(`/company/directors/${director.id}`)
      .set('Authorization', `Bearer ${attacker.token}`);

    expect(res.status).toBe(404);
  });

  it('returns 404 when deleting a company link belonging to a different company', async () => {
    const owner = await setup('sub-link-owner@example.com');
    const attacker = await setup('sub-link-attacker@example.com');

    const link = await prisma.companyLink.create({
      data: { companyId: owner.company.id, url: 'https://linkedin.com/company/owner' },
    });

    const res = await request(app)
      .delete(`/company/links/${link.id}`)
      .set('Authorization', `Bearer ${attacker.token}`);

    expect(res.status).toBe(404);

    const stillExists = await prisma.companyLink.findUnique({ where: { id: link.id } });
    expect(stillExists).not.toBeNull();
  });

  it('returns 404 when deleting a portfolio link belonging to a different company', async () => {
    const owner = await setup('sub-portfolio-owner@example.com');
    const attacker = await setup('sub-portfolio-attacker@example.com');

    const link = await prisma.portfolioLink.create({
      data: { companyId: owner.company.id, label: 'Owner case study', url: 'https://example.com/owner-case' },
    });

    const res = await request(app)
      .delete(`/company/portfolio-links/${link.id}`)
      .set('Authorization', `Bearer ${attacker.token}`);

    expect(res.status).toBe(404);

    const stillExists = await prisma.portfolioLink.findUnique({ where: { id: link.id } });
    expect(stillExists).not.toBeNull();
  });
});
