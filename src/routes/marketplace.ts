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
