import { Request, Router } from 'express';
import { Company, DocumentType } from '@prisma/client';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/requireAuth';
import { scheduleVerificationDecision, recomputeOperationalScore, PILLAR_WEIGHTS } from '../services/verificationDecision';
import { bandForCompany } from '../services/trustScoreBands';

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
    include: {
      directors: true,
      companyLinks: true,
      portfolioLinks: true,
      // Selected explicitly (rather than `documents: true` + stripping in JS) so the
      // multi-megabyte base64 images are never read out of Postgres for this route.
      documents: {
        select: { id: true, companyId: true, type: true, name: true, status: true, rejectionReason: true, createdAt: true },
      },
    },
  });

  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  res.status(200).json({
    ...serializeCompany(company),
    directors: company.directors,
    companyLinks: company.companyLinks,
    documents: company.documents,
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

  // secondaryCategories maps to a Postgres String[] — a non-array here is a
  // client bug that would otherwise surface as an opaque Prisma 500.
  if ('secondaryCategories' in req.body && !Array.isArray(req.body.secondaryCategories)) {
    return res.status(400).json({ error: 'secondary_categories_must_be_array' });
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

  // Editing the profile can change Operational-pillar inputs; refresh the score
  // without blocking the response (no-op unless the company is already VERIFIED).
  recomputeOperationalScore(company.id).catch(console.error);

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

  const { name, email } = req.body as { name?: string; email?: string };
  if (!name || !email) {
    return res.status(400).json({ error: 'name_and_email_required' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const director = await prisma.director.create({
    data: { companyId, name, email },
  });
  recomputeOperationalScore(companyId).catch(console.error);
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
  if (companyId) recomputeOperationalScore(companyId).catch(console.error);
  res.status(204).send();
});

companyRouter.post('/links', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const { url } = req.body as { url?: string };
  if (!url) {
    return res.status(400).json({ error: 'url_required' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const link = await prisma.companyLink.create({ data: { companyId, url } });
  recomputeOperationalScore(companyId).catch(console.error);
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
  if (companyId) recomputeOperationalScore(companyId).catch(console.error);
  res.status(204).send();
});

companyRouter.post('/portfolio-links', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const { url, label } = req.body as { url?: string; label?: string };
  if (!url) {
    return res.status(400).json({ error: 'url_required' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  if (!companyId) return res.status(404).json({ error: 'company_not_found' });

  const link = await prisma.portfolioLink.create({
    data: { companyId, label: label ?? null, url },
  });
  recomputeOperationalScore(companyId).catch(console.error);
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
  if (companyId) recomputeOperationalScore(companyId).catch(console.error);
  res.status(204).send();
});

const MAX_IMAGE_BASE64_LENGTH = 8_000_000;

companyRouter.post('/documents', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const company = await prisma.company.findFirst({ where: { ownerUserId: req.userId } });
  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  const { type, name, imageBase64 } = req.body as { type: string; name?: string; imageBase64?: string };

  if (!Object.values(DocumentType).includes(type as DocumentType)) {
    return res.status(400).json({ error: 'invalid_document_type' });
  }
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'image_required' });
  }
  // Explicit per-image cap, sized to sit inside the 10mb JSON body limit. A real
  // phone photo is 270KB-2MB base64; anything past this is a client bug or abuse,
  // and rejecting it here keeps it from ever reaching Postgres.
  if (imageBase64.length > MAX_IMAGE_BASE64_LENGTH) {
    return res.status(400).json({ error: 'image_too_large' });
  }
  const documentType = type as DocumentType;

  let document;
  if (documentType === 'EXTRA' || documentType === 'PORTFOLIO_PHOTO') {
    if (documentType === 'EXTRA' && !name) {
      return res.status(400).json({ error: 'name_required_for_extra' });
    }
    // EXTRA and PORTFOLIO_PHOTO always create a new row — both are multi-instance
    // types (arbitrary extra documents, and a multi-tile portfolio photo grid),
    // unlike the single-slot-per-type replace/re-upload behavior below.
    document = await prisma.document.create({
      data: {
        companyId: company.id,
        type: documentType,
        status: 'UPLOADED',
        imageBase64,
        ...(name !== undefined ? { name } : {}),
      },
    });
  } else {
    const existing = await prisma.document.findFirst({ where: { companyId: company.id, type: documentType } });
    if (existing) {
      // Re-capture (still UPLOADED) or resubmit-after-rejection (REJECTED) both replace the
      // image and clear any rejection — a re-upload only flags the field it touches.
      document = await prisma.document.update({
        where: { id: existing.id },
        data: { imageBase64, status: 'UPLOADED', rejectionReason: null },
      });
    } else {
      document = await prisma.document.create({
        data: { companyId: company.id, type: documentType, status: 'UPLOADED', imageBase64 },
      });
    }
  }

  if (company.verificationStatus === 'REJECTED') {
    const stillRejected = await prisma.document.count({ where: { companyId: company.id, status: 'REJECTED' } });
    if (stillRejected === 0) {
      await prisma.company.update({ where: { id: company.id }, data: { verificationStatus: 'PENDING' } });
      await scheduleVerificationDecision(company.id);
    }
  }

  // PORTFOLIO_PHOTO is an Operational-pillar input; harmless (and cheaper than
  // branching) to refresh unconditionally after any successful upload.
  recomputeOperationalScore(company.id).catch(console.error);

  res.status(201).json(document);
});

companyRouter.delete('/documents/:id', requireAuth, async (req: Request<{ id: string }> & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const companyId = await getOwnCompanyId(req.userId);
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, companyId: companyId ?? '' } });
  if (!doc) return res.status(404).json({ error: 'not_found' });
  if (doc.type !== 'EXTRA') return res.status(400).json({ error: 'cannot_delete_mandatory_document' });

  await prisma.document.delete({ where: { id: doc.id } });
  res.status(204).send();
});

// Real, public Indian IFSC format: 4 letters (bank code), a literal '0', then 6 alphanumeric
// characters (branch code). No real bank penny-drop exists yet — this validates input shape
// only; the actual verification integration is Phase 6.
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_NUMBER_PATTERN = /^\d{6,20}$/;

companyRouter.post('/bank/verify', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const { accountNumber, ifsc } = req.body as { accountNumber?: string; ifsc?: string };

  if (!ifsc || !IFSC_PATTERN.test(ifsc)) {
    return res.status(400).json({ verified: false, error: 'invalid_ifsc' });
  }
  if (!accountNumber || !ACCOUNT_NUMBER_PATTERN.test(accountNumber)) {
    return res.status(400).json({ verified: false, error: 'invalid_account_number' });
  }

  const company = await prisma.company.findFirst({ where: { ownerUserId: req.userId } });
  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  const masked = '•'.repeat(accountNumber.length - 4) + accountNumber.slice(-4);
  await prisma.company.update({
    where: { id: company.id },
    data: { bankVerifiedAt: new Date(), bankAccountMasked: masked },
  });

  res.status(200).json({ verified: true, bankAccountMasked: masked });
});

// Mandatory for every company: identity + financial-history documents (Step 2/3 of the
// design wizard). IEC is mandatory only for exporters. Portfolio (Step 4) is optional and
// intentionally excluded. This is a server-side backstop — the wizard UI already blocks
// reaching this action before all prior steps are complete.
const MANDATORY_DOCUMENT_TYPES: DocumentType[] = [
  'GST',
  'PAN',
  'MCA',
  'EPFO',
  'FINANCIAL_STATEMENT',
  'GST_RETURNS',
];

companyRouter.post('/documents/submit', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const company = await prisma.company.findFirst({
    where: { ownerUserId: req.userId },
    include: { documents: true },
  });
  if (!company) {
    return res.status(404).json({ error: 'company_not_found' });
  }

  const mandatoryTypes: DocumentType[] = [...MANDATORY_DOCUMENT_TYPES];
  if (company.isExporter) mandatoryTypes.push('IEC');

  const uploadedTypes = new Set(
    company.documents.filter((d) => d.status === 'UPLOADED').map((d) => d.type),
  );

  const missing: string[] = mandatoryTypes.filter((type) => !uploadedTypes.has(type));
  if (!company.bankVerifiedAt) missing.push('BANK_VERIFICATION');

  if (missing.length > 0) {
    return res.status(400).json({ error: 'incomplete_submission', missing });
  }

  await prisma.company.update({ where: { id: company.id }, data: { verificationStatus: 'PENDING' } });
  await scheduleVerificationDecision(company.id);

  res.status(200).json({ verificationStatus: 'PENDING' });
});

function pillarNote(name: string, value: number | null): string {
  const v = value ?? 0;
  if (name === 'Identity & regulatory verification') {
    return v >= 100 ? 'All identity documents verified.' : 'Upload and verify GST, PAN, MCA, and EPFO documents to raise this score.';
  }
  if (name === 'Financial health') {
    return v >= 100 ? 'Bank account and financial documents verified.' : 'Verify your bank account and upload financial statements to raise this score.';
  }
  if (name === 'Operational capability') {
    return v >= 100 ? 'Company profile is fully complete.' : 'Complete your company profile (description, links, directors, portfolio) to raise this score.';
  }
  if (name === 'Track record') {
    return 'Reflects completed projects and on-time delivery — updates automatically as you complete work.';
  }
  return 'Reflects certification and compliance monitoring status.';
}

companyRouter.get('/trust-score', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const company = await prisma.company.findFirst({ where: { ownerUserId: req.userId } });
  if (!company) return res.status(404).json({ error: 'company_not_found' });

  const { band, label, bg, fg } = bandForCompany({ verificationStatus: company.verificationStatus, trustScore: company.trustScore });

  const pillarDefs = [
    { name: 'Identity & regulatory verification', weight: PILLAR_WEIGHTS.identity, value: company.identityScore },
    { name: 'Financial health', weight: PILLAR_WEIGHTS.financial, value: company.financialScore },
    { name: 'Operational capability', weight: PILLAR_WEIGHTS.operational, value: company.operationalScore },
    { name: 'Track record', weight: PILLAR_WEIGHTS.trackRecord, value: company.trackRecordScore },
    { name: 'Compliance & risk', weight: PILLAR_WEIGHTS.compliance, value: company.complianceScore },
  ];

  res.status(200).json({
    mainScore: company.trustScore,
    mainBand: band,
    mainBandLabel: label,
    mainBandBg: bg,
    mainBandFg: fg,
    pillars: pillarDefs.map((p) => ({
      name: p.name,
      weight: `${Math.round(p.weight * 100)}%`,
      pct: `${Math.round(p.value ?? 0)}%`,
      value: `${Math.round(p.value ?? 0)}`,
      note: pillarNote(p.name, p.value),
    })),
  });
});

companyRouter.get('/trust-score/events', requireAuth, async (req: Request & { userId?: string }, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const company = await prisma.company.findFirst({ where: { ownerUserId: req.userId } });
  if (!company) return res.status(404).json({ error: 'company_not_found' });

  const events = await prisma.trustScoreEvent.findMany({
    where: { companyId: company.id },
    orderBy: { createdAt: 'desc' },
  });

  const { label, fg } = bandForCompany({ verificationStatus: company.verificationStatus, trustScore: company.trustScore });
  const netChange = events.reduce((sum, e) => sum + e.scoreDelta, 0);

  res.status(200).json({
    historyStats: [
      { label: 'Total events', value: `${events.length}`, color: '#0f172a' },
      { label: 'Net change', value: `${netChange >= 0 ? '+' : ''}${netChange.toFixed(1)}`, color: netChange >= 0 ? '#16a34a' : '#dc2626' },
      { label: 'Current band', value: label, color: fg },
    ],
    trustHistory: events.map((e) => ({
      date: e.createdAt.toISOString().slice(0, 10),
      pillar: e.pillar,
      event: e.event,
      delta: `${e.scoreDelta >= 0 ? '+' : ''}${e.scoreDelta.toFixed(1)}`,
      color: e.scoreDelta >= 0 ? '#16a34a' : '#dc2626',
    })),
  });
});
