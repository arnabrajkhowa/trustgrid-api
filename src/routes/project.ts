import { Request, Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/requireAuth';

export const projectRouter = Router();

const COMPANY_SELECT = { id: true, legalName: true, legalNameDraft: true } as const;

async function getOwnCompanyId(userId: string): Promise<string | null> {
  const company = await prisma.company.findFirst({ where: { ownerUserId: userId } });
  return company?.id ?? null;
}

projectRouter.post('/', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const { vendorCompanyId, category, quantity, budgetRange, timeline, notes } = req.body as {
    vendorCompanyId?: string; category?: string; quantity?: string; budgetRange?: string; timeline?: string; notes?: string;
  };

  if (!category || !quantity || !budgetRange || !timeline) {
    return res.status(400).json({ error: 'missing_required_fields' });
  }

  const buyerCompanyId = await getOwnCompanyId(req.userId);
  if (!buyerCompanyId) return res.status(404).json({ error: 'company_not_found' });

  if (vendorCompanyId === buyerCompanyId) {
    return res.status(400).json({ error: 'cannot_target_own_company' });
  }

  if (vendorCompanyId) {
    const vendor = await prisma.company.findUnique({ where: { id: vendorCompanyId } });
    if (!vendor) return res.status(404).json({ error: 'vendor_not_found' });
  }

  const project = await prisma.project.create({
    data: {
      buyerCompanyId,
      vendorCompanyId: vendorCompanyId ?? null,
      origin: vendorCompanyId ? 'TARGETED' : 'OPEN_POST',
      stage: 'REQUESTED',
      category,
      quantity,
      budgetRange,
      timeline,
      notes: notes ?? null,
    },
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
  });

  res.status(201).json(project);
});

projectRouter.get('/', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const { as, view } = req.query as { as?: string; view?: string };

  const where =
    as === 'vendor'
      ? { vendorCompanyId: companyId }
      : view === 'received'
        ? { buyerCompanyId: companyId, origin: 'OPEN_POST' as const, vendorCompanyId: { not: null } }
        : {
            buyerCompanyId: companyId,
            OR: [{ origin: 'TARGETED' as const }, { origin: 'OPEN_POST' as const, vendorCompanyId: null }],
          };

  const projects = await prisma.project.findMany({
    where,
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
    orderBy: { updatedAt: 'desc' },
  });

  res.status(200).json({ projects });
});

projectRouter.get('/:id', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const project = await prisma.project.findFirst({
    where: { id: req.params.id, OR: [{ buyerCompanyId: companyId }, { vendorCompanyId: companyId }] },
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
  });

  if (!project) return res.status(404).json({ error: 'not_found' });

  res.status(200).json(project);
});

async function findOwnVendorProject(userId: string, projectId: string) {
  const companyId = await getOwnCompanyId(userId);
  if (!companyId) return null;
  return prisma.project.findFirst({ where: { id: projectId, vendorCompanyId: companyId } });
}

projectRouter.post('/:id/accept', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const project = await findOwnVendorProject(req.userId, req.params.id);
  if (!project) return res.status(404).json({ error: 'not_found' });
  if (project.stage !== 'REQUESTED') return res.status(400).json({ error: 'invalid_stage' });

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { stage: 'NEGOTIATING' },
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
  });

  res.status(200).json(updated);
});

async function findOwnProject(userId: string, projectId: string) {
  const companyId = await getOwnCompanyId(userId);
  if (!companyId) return null;
  return prisma.project.findFirst({
    where: { id: projectId, OR: [{ buyerCompanyId: companyId }, { vendorCompanyId: companyId }] },
  });
}

projectRouter.get('/:id/messages', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const project = await findOwnProject(req.userId, req.params.id);
  if (!project) return res.status(404).json({ error: 'not_found' });

  const messages = await prisma.projectMessage.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'asc' },
  });

  res.status(200).json({ messages });
});

projectRouter.post('/:id/messages', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const { body, amount } = req.body as { body?: string; amount?: string };
  if (!body) return res.status(400).json({ error: 'body_required' });

  const companyId = await getOwnCompanyId(req.userId);
  const project = await findOwnProject(req.userId, req.params.id);
  if (!project || !companyId) return res.status(404).json({ error: 'not_found' });
  if (project.stage !== 'NEGOTIATING') return res.status(400).json({ error: 'invalid_stage' });

  const message = await prisma.projectMessage.create({
    data: { projectId: project.id, senderCompanyId: companyId, body, isOffer: !!amount, amount: amount ?? null },
  });

  res.status(201).json(message);
});

projectRouter.post('/:id/contract', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const { agreedAmount } = req.body as { agreedAmount?: string };
  if (!agreedAmount) return res.status(400).json({ error: 'agreed_amount_required' });

  const project = await findOwnProject(req.userId, req.params.id);
  if (!project) return res.status(404).json({ error: 'not_found' });
  if (project.stage !== 'NEGOTIATING') return res.status(400).json({ error: 'invalid_stage' });

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { stage: 'CONTRACT', agreedAmount },
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
  });

  res.status(200).json(updated);
});

projectRouter.post('/:id/decline', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) return res.status(401).json({ error: 'unauthorized' });

  const { reason } = req.body as { reason?: string };
  if (!reason) return res.status(400).json({ error: 'reason_required' });

  const project = await findOwnVendorProject(req.userId, req.params.id);
  if (!project) return res.status(404).json({ error: 'not_found' });
  if (project.stage !== 'REQUESTED') return res.status(400).json({ error: 'invalid_stage' });

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { stage: 'DECLINED', declineReason: reason },
    include: { buyerCompany: { select: COMPANY_SELECT }, vendorCompany: { select: COMPANY_SELECT } },
  });

  res.status(200).json(updated);
});
