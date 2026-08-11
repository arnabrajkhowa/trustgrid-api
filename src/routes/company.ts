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

  const { documents, ...rest } = company;
  res.status(200).json({
    ...rest,
    documents: documents.map(({ imageBase64, ...doc }) => doc),
  });
});
