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
    secondaryCategories: company.secondaryCategories,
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

const EDITABLE_FIELDS = [
  'legalNameDraft', 'description', 'websiteUrl', 'productionCapacity', 'moq',
  'location', 'primaryCategory', 'secondaryCategories', 'isExporter', 'size', 'annualRevenue',
] as const;

companyRouter.patch('/profile', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  if ('legalName' in req.body) {
    return res.status(400).json({ error: 'legal_name_is_locked' });
  }

  const company = await prisma.company.findFirst({ where: { ownerUserId: req.userId } });
  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  const updates: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (field in req.body) {
      updates[field] = req.body[field];
    }
  }

  const updated = await prisma.company.update({ where: { id: company.id }, data: updates });

  res.status(200).json({
    id: updated.id,
    legalName: updated.legalName,
    legalNameDraft: updated.legalNameDraft,
    isExporter: updated.isExporter,
    description: updated.description,
    size: updated.size,
    websiteUrl: updated.websiteUrl,
    productionCapacity: updated.productionCapacity,
    moq: updated.moq,
    location: updated.location,
    primaryCategory: updated.primaryCategory,
    secondaryCategories: updated.secondaryCategories,
    role: updated.role,
    annualRevenue: updated.annualRevenue,
    bankAccountMasked: updated.bankAccountMasked,
    bankVerifiedAt: updated.bankVerifiedAt,
    verificationStatus: updated.verificationStatus,
    trustScore: updated.trustScore,
    identityScore: updated.identityScore,
    financialScore: updated.financialScore,
    operationalScore: updated.operationalScore,
    trackRecordScore: updated.trackRecordScore,
    complianceScore: updated.complianceScore,
  });
});
