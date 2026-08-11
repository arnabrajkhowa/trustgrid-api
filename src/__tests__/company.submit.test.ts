import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function setup(email: string, isExporter = false) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR', isExporter } });
  return { user, company, token: signAccessToken(user.id) };
}

async function uploadMandatoryDocs(companyId: string, includeIec: boolean) {
  const types = ['GST', 'PAN', 'MCA', 'EPFO', 'FINANCIAL_STATEMENT', 'GST_RETURNS', ...(includeIec ? ['IEC'] : [])];
  for (const type of types) {
    await prisma.document.create({ data: { companyId, type: type as any, status: 'UPLOADED', imageBase64: 'YQ==' } });
  }
}

describe('POST /company/documents/submit', () => {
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

  it('submits successfully once every mandatory requirement is met', async () => {
    const { company, token } = await setup('submit-ok@example.com');
    await uploadMandatoryDocs(company.id, false);
    await prisma.company.update({ where: { id: company.id }, data: { bankVerifiedAt: new Date() } });

    const res = await request(app).post('/company/documents/submit').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verificationStatus: 'PENDING' });
    const updated = await prisma.company.findUnique({ where: { id: company.id } });
    expect(updated?.verificationStatus).toBe('PENDING');
  });

  it('rejects submission when mandatory documents are missing, listing which', async () => {
    const { company, token } = await setup('submit-missing@example.com');
    await prisma.document.create({ data: { companyId: company.id, type: 'GST', status: 'UPLOADED', imageBase64: 'YQ==' } });

    const res = await request(app).post('/company/documents/submit').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('incomplete_submission');
    expect(res.body.missing).toEqual(
      expect.arrayContaining(['PAN', 'MCA', 'EPFO', 'FINANCIAL_STATEMENT', 'GST_RETURNS', 'BANK_VERIFICATION']),
    );
    expect(res.body.missing).not.toContain('GST');
  });

  it('requires IEC for an exporter company', async () => {
    const { company, token } = await setup('submit-exporter@example.com', true);
    await uploadMandatoryDocs(company.id, false); // no IEC
    await prisma.company.update({ where: { id: company.id }, data: { bankVerifiedAt: new Date() } });

    const res = await request(app).post('/company/documents/submit').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.missing).toEqual(['IEC']);
  });
});
