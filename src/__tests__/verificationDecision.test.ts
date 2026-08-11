import { prisma } from '../db/prisma';
import { decideVerification, applyVerificationDecision } from '../services/verificationDecision';

describe('decideVerification (pure)', () => {
  it('approves when the RNG rolls below the 85% threshold', () => {
    const result = decideVerification(() => 0.5);
    expect(result).toEqual({ approved: true });
  });

  it('rejects one document with a canned reason when the RNG rolls above the threshold', () => {
    const result = decideVerification(() => 0.99);
    expect(result.approved).toBe(false);
    if (!result.approved) {
      expect(['GST', 'PAN', 'MCA', 'EPFO', 'FINANCIAL_STATEMENT', 'GST_RETURNS']).toContain(result.rejectedDocumentType);
      expect(result.reason.length).toBeGreaterThan(0);
    }
  });
});

describe('applyVerificationDecision', () => {
  afterEach(async () => {
    await prisma.trustScoreEvent.deleteMany();
    await prisma.document.deleteMany();
    await prisma.director.deleteMany();
    await prisma.companyLink.deleteMany();
    await prisma.portfolioLink.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupSubmittedCompany(email: string) {
    const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: {
        ownerUserId: user.id, role: 'VENDOR', verificationStatus: 'PENDING',
        description: 'A vendor.', websiteUrl: 'https://example.com',
        productionCapacity: '1,000 units', moq: '100 units',
        bankVerifiedAt: new Date(), bankAccountMasked: '••••1234',
      },
    });
    for (const type of ['GST', 'PAN', 'MCA', 'EPFO', 'FINANCIAL_STATEMENT', 'GST_RETURNS']) {
      await prisma.document.create({ data: { companyId: company.id, type: type as any, status: 'UPLOADED', imageBase64: 'YQ==' } });
    }
    return company;
  }

  it('on approval, computes real pillars, seeds synthetic pillars, and logs events', async () => {
    const company = await setupSubmittedCompany('decision-approve@example.com');

    await applyVerificationDecision(company.id, () => 0.5);

    const updated = await prisma.company.findUnique({ where: { id: company.id }, include: { trustScoreEvents: true } });
    expect(updated?.verificationStatus).toBe('VERIFIED');
    expect(updated?.identityScore).toBe(100);
    expect(updated?.financialScore).toBe(100);
    expect(updated?.operationalScore).toBeGreaterThan(0);
    expect(updated?.trackRecordScore).toBeGreaterThan(0);
    expect(updated?.complianceScore).toBeGreaterThan(0);
    expect(updated?.trustScore).toBeGreaterThan(0);
    expect(updated?.trustScoreEvents.length).toBeGreaterThanOrEqual(5);
    const pillarsCovered = new Set(updated?.trustScoreEvents.map((e) => e.pillar));
    expect(pillarsCovered.has('Track record')).toBe(true);
    expect(pillarsCovered.has('Compliance & risk')).toBe(true);
  });

  it('reaches a full Operational score of 100 when every operational signal — including a portfolio photo — is present', async () => {
    const company = await setupSubmittedCompany('decision-operational-100@example.com');
    await prisma.director.create({ data: { companyId: company.id, name: 'Priya Rao', email: 'priya@example.com' } });
    await prisma.companyLink.create({ data: { companyId: company.id, url: 'https://linkedin.com/company/example' } });
    await prisma.portfolioLink.create({ data: { companyId: company.id, url: 'https://example.com/case' } });
    await prisma.document.create({
      data: { companyId: company.id, type: 'PORTFOLIO_PHOTO', status: 'UPLOADED', imageBase64: 'YQ==' },
    });

    await applyVerificationDecision(company.id, () => 0.5);

    const updated = await prisma.company.findUnique({ where: { id: company.id } });
    expect(updated?.operationalScore).toBe(100);
  });

  it('on rejection, flags exactly one document and does not touch trust scores', async () => {
    const company = await setupSubmittedCompany('decision-reject@example.com');

    await applyVerificationDecision(company.id, () => 0.99);

    const updated = await prisma.company.findUnique({ where: { id: company.id }, include: { documents: true } });
    expect(updated?.verificationStatus).toBe('REJECTED');
    expect(updated?.trustScore).toBeNull();
    const rejected = updated?.documents.filter((d) => d.status === 'REJECTED');
    expect(rejected).toHaveLength(1);
    expect(rejected?.[0]?.rejectionReason).toBeTruthy();
  });

  it('is idempotent: a second call on an already-decided company is a no-op', async () => {
    const company = await setupSubmittedCompany('decision-idempotent@example.com');

    await applyVerificationDecision(company.id, () => 0.5);

    const afterFirst = await prisma.company.findUnique({ where: { id: company.id }, include: { trustScoreEvents: true } });
    expect(afterFirst?.verificationStatus).toBe('VERIFIED');
    const eventCountAfterFirst = afterFirst?.trustScoreEvents.length;
    expect(eventCountAfterFirst).toBeGreaterThanOrEqual(5);

    // Second call races on the same company — even with an rng that would otherwise
    // reject, it must be a safe no-op because verificationStatus is no longer PENDING.
    await applyVerificationDecision(company.id, () => 0.99);

    const afterSecond = await prisma.company.findUnique({ where: { id: company.id }, include: { trustScoreEvents: true } });
    expect(afterSecond?.verificationStatus).toBe('VERIFIED');
    expect(afterSecond?.trustScoreEvents.length).toBe(eventCountAfterFirst);
    expect(afterSecond?.trustScore).toBe(afterFirst?.trustScore);
  });
});
