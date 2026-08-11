import { Request, Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/requireAuth';

export const companyRouter = Router();

companyRouter.get('/me', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const company = await prisma.company.findFirst({
    where: { ownerUserId: req.userId },
    include: { directors: true, companyLinks: true, documents: true, portfolioLinks: true },
  });

  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  res.status(200).json({
    id: company.id,
    legalName: company.legalName,
    legalNameDraft: company.legalNameDraft,
    isExporter: company.isExporter,
    description: company.description,
    size: company.size,
    websiteUrl: company.websiteUrl,
    productionCapacity: company.productionCapacity,
    moq: company.moq,
    location: company.location,
    primaryCategory: company.primaryCategory,
    role: company.role,
    annualRevenue: company.annualRevenue,
    bankAccountMasked: company.bankAccountMasked,
    bankVerifiedAt: company.bankVerifiedAt,
    verificationStatus: company.verificationStatus,
    trustScore: company.trustScore,
    identityScore: company.identityScore,
    financialScore: company.financialScore,
    operationalScore: company.operationalScore,
    trackRecordScore: company.trackRecordScore,
    complianceScore: company.complianceScore,
    directors: company.directors,
    companyLinks: company.companyLinks,
    documents: company.documents.map(({ imageBase64, ...doc }) => doc),
    portfolioLinks: company.portfolioLinks,
  });
});
