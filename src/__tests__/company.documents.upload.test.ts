import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function setup(email: string) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
  return { user, company, token: signAccessToken(user.id) };
}

describe('POST /company/documents', () => {
  afterEach(async () => {
    await prisma.document.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a new document', async () => {
    const { token } = await setup('doc-upload@example.com');

    const res = await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST', imageBase64: 'ZmFrZS1nc3Q=' });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('GST');
    expect(res.body.status).toBe('UPLOADED');
  });

  it('re-uploading a rejected document clears the rejection', async () => {
    const { company, token } = await setup('doc-reupload@example.com');
    await prisma.company.update({ where: { id: company.id }, data: { verificationStatus: 'REJECTED' } });
    const rejected = await prisma.document.create({
      data: { companyId: company.id, type: 'GST', status: 'REJECTED', rejectionReason: 'Blurry', imageBase64: 'b2xk' },
    });

    const res = await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST', imageBase64: 'bmV3LWltYWdl' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(rejected.id);
    expect(res.body.status).toBe('UPLOADED');
    expect(res.body.rejectionReason).toBeNull();
  });

  it('flips company status back to PENDING once all rejected documents are re-uploaded', async () => {
    const { company, token } = await setup('doc-reupload-all@example.com');
    await prisma.company.update({ where: { id: company.id }, data: { verificationStatus: 'REJECTED' } });
    await prisma.document.create({
      data: { companyId: company.id, type: 'GST', status: 'REJECTED', rejectionReason: 'Blurry', imageBase64: 'b2xk' },
    });
    await prisma.document.create({
      data: { companyId: company.id, type: 'PAN', status: 'UPLOADED', imageBase64: 'b2xk' },
    });

    await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST', imageBase64: 'bmV3' });

    const updated = await prisma.company.findUnique({ where: { id: company.id } });
    expect(updated?.verificationStatus).toBe('PENDING');
  });

  it('creates a new row each time for EXTRA documents rather than replacing', async () => {
    const { token } = await setup('doc-extra@example.com');

    await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'EXTRA', name: 'ISO Certificate', imageBase64: 'YQ==' });
    await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'EXTRA', name: 'BIS Certificate', imageBase64: 'Yg==' });

    const docs = await prisma.document.findMany({ where: { type: 'EXTRA' } });
    expect(docs).toHaveLength(2);
  });

  it('creates a new row each time for PORTFOLIO_PHOTO documents rather than replacing', async () => {
    const { token } = await setup('doc-portfolio-photo@example.com');

    await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'PORTFOLIO_PHOTO', imageBase64: 'YQ==' });
    await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'PORTFOLIO_PHOTO', imageBase64: 'Yg==' });

    const docs = await prisma.document.findMany({ where: { type: 'PORTFOLIO_PHOTO' } });
    expect(docs).toHaveLength(2);
  });
});
