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
    // First: a verification-decision timer scheduled by one of these tests can fire
    // during teardown and insert TrustScoreEvent rows, which would then block the
    // company delete on its FK.
    await prisma.trustScoreEvent.deleteMany();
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

  it('accepts a real-sized photo payload, well over the old 100kb body-parser default', async () => {
    const { token } = await setup('doc-large-photo@example.com');
    // ~400KB of base64 — a mundane phone-camera photo, and 4x the old express.json() default.
    const imageBase64 = 'A'.repeat(400_000);

    const res = await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST', imageBase64 });

    expect(res.status).toBe(201);
    const stored = await prisma.document.findFirst({ where: { type: 'GST' } });
    expect(stored?.imageBase64.length).toBe(400_000);
  });

  it('rejects an absurdly large image with a JSON error rather than a body-parser crash', async () => {
    const { token } = await setup('doc-huge-photo@example.com');

    const res = await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST', imageBase64: 'A'.repeat(8_000_001) });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'image_too_large' });
    expect(await prisma.document.count()).toBe(0);
  });

  it('rejects an upload with no imageBase64', async () => {
    const { token } = await setup('doc-no-image@example.com');

    const res = await request(app)
      .post('/company/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'GST' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'image_required' });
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
