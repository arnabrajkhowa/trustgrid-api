import request from 'supertest';
import { app } from '../app';
import { prisma } from '../db/prisma';
import { signAccessToken } from '../utils/tokens';

async function setup(email: string) {
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const company = await prisma.company.create({ data: { ownerUserId: user.id, role: 'VENDOR' } });
  return { user, company, token: signAccessToken(user.id) };
}

describe('DELETE /company/documents/:id', () => {
  afterEach(async () => {
    await prisma.document.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('deletes an EXTRA document', async () => {
    const { company, token } = await setup('doc-delete@example.com');
    const doc = await prisma.document.create({
      data: { companyId: company.id, type: 'EXTRA', name: 'Custom Cert', status: 'UPLOADED', imageBase64: 'YQ==' },
    });

    const res = await request(app).delete(`/company/documents/${doc.id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(204);
    expect(await prisma.document.findUnique({ where: { id: doc.id } })).toBeNull();
  });

  it('refuses to delete a mandatory (non-EXTRA) document', async () => {
    const { company, token } = await setup('doc-delete-mandatory@example.com');
    const doc = await prisma.document.create({
      data: { companyId: company.id, type: 'GST', status: 'UPLOADED', imageBase64: 'YQ==' },
    });

    const res = await request(app).delete(`/company/documents/${doc.id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'cannot_delete_mandatory_document' });
  });
});
