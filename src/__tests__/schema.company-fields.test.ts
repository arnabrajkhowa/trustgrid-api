import { prisma } from '../db/prisma';

describe('Phase 2 schema additions', () => {
  afterEach(async () => {
    await prisma.trustScoreEvent.deleteMany();
    await prisma.document.deleteMany();
    await prisma.portfolioLink.deleteMany();
    await prisma.companyLink.deleteMany();
    await prisma.director.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a Company with all Phase 2 fields and related rows', async () => {
    const owner = await prisma.user.create({ data: { email: 'schema-test@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({
      data: {
        ownerUserId: owner.id,
        legalName: 'Test Textiles Pvt. Ltd.',
        isExporter: true,
        size: '50-100 employees',
        websiteUrl: 'https://example.com',
        productionCapacity: '10,000 units/month',
        moq: '200 units',
        annualRevenue: '₹2.1 Cr',
        primaryCategory: "Men's Wear",
        secondaryCategories: ['Fabrics & Textiles', 'Trims, Notions & Job Work'],
        verificationStatus: 'PENDING',
        identityScore: 0,
        financialScore: 0,
        operationalScore: 0,
        trackRecordScore: 0,
        complianceScore: 0,
      },
    });

    await prisma.director.create({ data: { companyId: company.id, name: 'A Director', email: 'dir@example.com' } });
    await prisma.companyLink.create({ data: { companyId: company.id, url: 'https://linkedin.com/company/test' } });
    const doc = await prisma.document.create({
      data: { companyId: company.id, type: 'GST', status: 'UPLOADED', imageBase64: 'ZmFrZQ==' },
    });
    await prisma.portfolioLink.create({ data: { companyId: company.id, label: 'Case study', url: 'https://example.com/case' } });
    await prisma.trustScoreEvent.create({
      data: { companyId: company.id, pillar: 'Track record', event: 'Test event', scoreDelta: 2.4 },
    });

    const found = await prisma.company.findUnique({
      where: { id: company.id },
      include: { directors: true, companyLinks: true, documents: true, portfolioLinks: true, trustScoreEvents: true },
    });

    expect(found?.legalName).toBe('Test Textiles Pvt. Ltd.');
    expect(found?.isExporter).toBe(true);
    expect(found?.secondaryCategories).toEqual(['Fabrics & Textiles', 'Trims, Notions & Job Work']);
    expect(found?.verificationStatus).toBe('PENDING');
    expect(found?.directors).toHaveLength(1);
    expect(found?.companyLinks).toHaveLength(1);
    expect(found?.documents).toHaveLength(1);
    expect(found?.documents[0]?.type).toBe('GST');
    expect(found?.portfolioLinks).toHaveLength(1);
    expect(found?.trustScoreEvents).toHaveLength(1);
    expect(doc.status).toBe('UPLOADED');
  });

  it('allows a Document of type PORTFOLIO_PHOTO', async () => {
    const owner = await prisma.user.create({ data: { email: 'schema-test-portfolio-photo@example.com', passwordHash: 'x' } });
    const company = await prisma.company.create({ data: { ownerUserId: owner.id, legalName: 'Portfolio Photo Co.' } });
    const doc = await prisma.document.create({
      data: { companyId: company.id, type: 'PORTFOLIO_PHOTO', status: 'UPLOADED', imageBase64: 'ZmFrZQ==' },
    });
    expect(doc.type).toBe('PORTFOLIO_PHOTO');
  });
});
