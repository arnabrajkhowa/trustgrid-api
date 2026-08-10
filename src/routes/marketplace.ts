import { Router } from 'express';
import { prisma } from '../db/prisma';

export const marketplaceRouter = Router();

marketplaceRouter.get('/', async (req, res) => {
  const { query, category, location } = req.query as {
    query?: string; category?: string; location?: string;
  };

  const results = await prisma.company.findMany({
    where: {
      isSeedListing: true,
      ...(category ? { primaryCategory: category } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(query
        ? { legalNameDraft: { contains: query, mode: 'insensitive' } }
        : {}),
    },
  });

  res.status(200).json({
    results: results.map((c) => ({
      id: c.id,
      legalNameDraft: c.legalNameDraft,
      primaryCategory: c.primaryCategory,
      location: c.location,
      trustScore: c.trustScore,
      verifiedBadge: c.trustScore !== null && c.trustScore >= 70,
    })),
  });
});

marketplaceRouter.get('/:id', async (req, res) => {
  const company = await prisma.company.findFirst({
    where: { id: req.params.id, isSeedListing: true },
  });

  if (!company) {
    return res.status(404).json({ error: 'not_found' });
  }

  res.status(200).json({
    id: company.id,
    legalNameDraft: company.legalNameDraft,
    primaryCategory: company.primaryCategory,
    location: company.location,
    trustScore: company.trustScore,
    verifiedBadge: company.trustScore !== null && company.trustScore >= 70,
    description: company.description,
  });
});
