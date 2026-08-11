import { Request, Router } from 'express';
import { Company } from '@prisma/client';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/requireAuth';

export const companyRouter = Router();

// Single source of truth for the company scalar fields exposed to clients.
// Both GET /me and PATCH /profile must go through this so the allow-list
// only ever needs to be maintained in one place.
function serializeCompany(company: Company) {
  return {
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
  };
}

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
    ...serializeCompany(company),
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

  res.status(200).json(serializeCompany(updated));
});

async function getOwnCompanyId(userId: string): Promise<string | null> {
  const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
  return company?.id ?? null;
}

companyRouter.post('/directors', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const director = await prisma.director.create({
    data: { companyId, name: req.body.name, email: req.body.email },
  });
  res.status(201).json(director);
});

companyRouter.delete('/directors/:id', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  const director = await prisma.director.findFirst({ where: { id: req.params.id, companyId: companyId ?? '' } });
  if (!director) return res.status(404).json({ error: 'not_found' });

  await prisma.director.delete({ where: { id: director.id } });
  res.status(204).send();
});

companyRouter.post('/links', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const link = await prisma.companyLink.create({ data: { companyId, url: req.body.url } });
  res.status(201).json(link);
});

companyRouter.delete('/links/:id', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  const link = await prisma.companyLink.findFirst({ where: { id: req.params.id, companyId: companyId ?? '' } });
  if (!link) return res.status(404).json({ error: 'not_found' });

  await prisma.companyLink.delete({ where: { id: link.id } });
  res.status(204).send();
});

companyRouter.post('/portfolio-links', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const link = await prisma.portfolioLink.create({
    data: { companyId, label: req.body.label ?? null, url: req.body.url },
  });
  res.status(201).json(link);
});

companyRouter.delete('/portfolio-links/:id', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  const link = await prisma.portfolioLink.findFirst({ where: { id: req.params.id, companyId: companyId ?? '' } });
  if (!link) return res.status(404).json({ error: 'not_found' });

  await prisma.portfolioLink.delete({ where: { id: link.id } });
  res.status(204).send();
});
