import { Router, Request } from 'express';
import { prisma } from '../db/prisma';
import { bandForCompany } from '../services/trustScoreBands';
import { requireAuth } from '../middleware/requireAuth';

export const marketplaceRouter = Router();

const BAND_SCORE_RANGES: Record<string, [number, number]> = {
  bronze: [0, 49],
  silver: [50, 69],
  gold: [70, 89],
  platinum: [90, 100],
};

marketplaceRouter.get('/', async (req, res) => {
  const { query, category, location, band } = req.query as {
    query?: string; category?: string; location?: string; band?: string;
  };

  const bandRange = band ? BAND_SCORE_RANGES[band] : undefined;

  const results = await prisma.company.findMany({
    where: {
      OR: [{ isSeedListing: true }, { verificationStatus: 'VERIFIED' }],
      ...(category ? { primaryCategory: category } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(query ? { legalNameDraft: { contains: query, mode: 'insensitive' } } : {}),
      ...(bandRange ? { verificationStatus: 'VERIFIED', trustScore: { gte: bandRange[0], lte: bandRange[1] } } : {}),
    },
  });

  res.status(200).json({
    results: results.map((c) => {
      const b = bandForCompany({ verificationStatus: c.verificationStatus, trustScore: c.trustScore });
      return {
        id: c.id,
        legalNameDraft: c.legalNameDraft,
        primaryCategory: c.primaryCategory,
        location: c.location,
        moq: c.moq,
        trustScore: c.trustScore,
        verifiedBadge: c.trustScore !== null && c.trustScore >= 70,
        band: b.band,
        bandLabel: b.label,
        bandBg: b.bg,
        bandFg: b.fg,
      };
    }),
  });
});

marketplaceRouter.get('/:id', async (req, res) => {
  const company = await prisma.company.findFirst({
    where: { id: req.params.id, OR: [{ isSeedListing: true }, { verificationStatus: 'VERIFIED' }] },
  });

  if (!company) {
    return res.status(404).json({ error: 'not_found' });
  }

  const b = bandForCompany({ verificationStatus: company.verificationStatus, trustScore: company.trustScore });
  res.status(200).json({
    id: company.id,
    legalNameDraft: company.legalNameDraft,
    primaryCategory: company.primaryCategory,
    location: company.location,
    moq: company.moq,
    trustScore: company.trustScore,
    verifiedBadge: company.trustScore !== null && company.trustScore >= 70,
    band: b.band,
    bandLabel: b.label,
    bandBg: b.bg,
    bandFg: b.fg,
    description: company.description,
  });
});

async function getOwnCompanyId(userId: string): Promise<string | null> {
  const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
  return company?.id ?? null;
}

marketplaceRouter.post('/:id/save', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const buyerCompanyId = await getOwnCompanyId(req.userId);
  if (!buyerCompanyId) return res.status(404).json({ error: 'company_not_found' });

  const vendor = await prisma.company.findFirst({
    where: { id: req.params.id, OR: [{ isSeedListing: true }, { verificationStatus: 'VERIFIED' }] },
  });
  if (!vendor) return res.status(404).json({ error: 'not_found' });

  await prisma.savedVendor.upsert({
    where: { buyerCompanyId_vendorCompanyId: { buyerCompanyId, vendorCompanyId: req.params.id } },
    create: { buyerCompanyId, vendorCompanyId: req.params.id },
    update: {},
  });

  res.status(200).json({ saved: true });
});

marketplaceRouter.delete('/:id/save', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const buyerCompanyId = await getOwnCompanyId(req.userId);
  if (buyerCompanyId) {
    await prisma.savedVendor.deleteMany({ where: { buyerCompanyId, vendorCompanyId: req.params.id } });
  }

  res.status(204).send();
});
