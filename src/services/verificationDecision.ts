import { prisma } from '../db/prisma';
import { computeIdentityScore, computeFinancialScore, computeOperationalScore } from './trustScorePillars';

const REJECTABLE_TYPES = ['GST', 'PAN', 'MCA', 'EPFO', 'FINANCIAL_STATEMENT', 'GST_RETURNS'];
const REJECTION_REASON: Record<string, string> = {
  GST: 'Document unreadable — please recapture in better lighting',
  PAN: 'Document unreadable — please recapture in better lighting',
  MCA: 'Document unreadable — please recapture in better lighting',
  EPFO: 'Document unreadable — please recapture in better lighting',
  FINANCIAL_STATEMENT: 'Figures do not match the declared annual revenue',
  GST_RETURNS: 'Filing period does not match the current financial year',
};

type Decision =
  | { approved: true }
  | { approved: false; rejectedDocumentType: string; reason: string };

export function decideVerification(rng: () => number = Math.random): Decision {
  if (rng() < 0.85) return { approved: true };
  // Clamp defensively: an rng() that returns exactly 1 (out of contract, but not
  // impossible for a test double) would otherwise index one past the end.
  const index = Math.min(Math.floor(rng() * REJECTABLE_TYPES.length), REJECTABLE_TYPES.length - 1);
  const type = REJECTABLE_TYPES[index] ?? 'GST';
  return { approved: false, rejectedDocumentType: type, reason: REJECTION_REASON[type] ?? '' };
}

// Exported so consumers displaying the weight breakdown (e.g. GET /company/trust-score)
// derive it from this single source of truth rather than duplicating the percentages.
export const PILLAR_WEIGHTS = { identity: 0.25, financial: 0.20, operational: 0.20, trackRecord: 0.25, compliance: 0.10 };

export async function applyVerificationDecision(companyId: string, rng: () => number = Math.random): Promise<void> {
  const company = await prisma.company.findUnique({ where: { id: companyId }, include: { documents: true, directors: true, companyLinks: true, portfolioLinks: true } });
  if (!company) return;

  // Cheap pre-check: bail out early on an already-decided company so we don't do
  // the score work for nothing. This is NOT the idempotency guard — the real
  // guard is the conditional updateMany below, which claims the company only if
  // it is still PENDING at write time. Two scheduled calls racing on the same
  // company (client retry, double-tap on submit, or a re-upload-after-rejection
  // racing the original decision) would otherwise both pass a read-then-write
  // check and double-write TrustScoreEvent rows.
  if (company.verificationStatus !== 'PENDING') return;

  const decision = decideVerification(rng);

  if (!decision.approved) {
    // Claim first, inside the transaction: if another call already decided this
    // company the claim matches 0 rows and we leave without flagging a document,
    // so a lost race can never mark a document REJECTED on a VERIFIED company.
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.company.updateMany({
        where: { id: companyId, verificationStatus: 'PENDING' },
        data: { verificationStatus: 'REJECTED' },
      });
      if (claimed.count === 0) return;

      await tx.document.updateMany({
        where: { companyId, type: decision.rejectedDocumentType as any },
        data: { status: 'REJECTED', rejectionReason: decision.reason },
      });
    });
    return;
  }

  const identityScore = computeIdentityScore({ mandatoryDocsApproved: true });
  const financialScore = computeFinancialScore({
    bankVerified: !!company.bankVerifiedAt,
    financialDocsUploaded: company.documents.filter((d) => ['FINANCIAL_STATEMENT', 'GST_RETURNS'].includes(d.type) && d.status === 'UPLOADED').length,
  });
  const operationalScore = computeOperationalScore({
    hasDescription: !!company.description,
    hasWebsiteUrl: !!company.websiteUrl,
    hasProductionCapacity: !!company.productionCapacity,
    hasMoq: !!company.moq,
    directorCount: company.directors.length,
    companyLinkCount: company.companyLinks.length,
    portfolioPhotoCount: company.documents.filter((d) => d.type === 'PORTFOLIO_PHOTO').length,
    portfolioLinkCount: company.portfolioLinks.length,
  });

  // Track Record and Compliance & Risk have no real data source yet (Project
  // Lifecycle is Phase 4, real compliance feeds are Phase 6) — seeded per
  // human decision, same pattern as Phase 1's seeded marketplace vendors.
  const trackRecordScore = 72;
  const complianceScore = 85;

  const trustScore =
    identityScore * PILLAR_WEIGHTS.identity +
    financialScore * PILLAR_WEIGHTS.financial +
    operationalScore * PILLAR_WEIGHTS.operational +
    trackRecordScore * PILLAR_WEIGHTS.trackRecord +
    complianceScore * PILLAR_WEIGHTS.compliance;

  // Atomic claim + event write. The conditional updateMany is the real idempotency
  // guard: only the caller whose update actually matches a still-PENDING row gets
  // to write the score events, so concurrent calls can't duplicate history. Both
  // statements run in one transaction, so we can never end up with a VERIFIED
  // company that has no event history.
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.company.updateMany({
      where: { id: companyId, verificationStatus: 'PENDING' },
      data: { verificationStatus: 'VERIFIED', identityScore, financialScore, operationalScore, trackRecordScore, complianceScore, trustScore },
    });
    if (claimed.count === 0) return;

    await tx.trustScoreEvent.createMany({
      data: [
        { companyId, pillar: 'Identity & regulatory verification', event: 'Identity documents verified (GST, PAN, MCA, EPFO)', scoreDelta: identityScore * PILLAR_WEIGHTS.identity },
        { companyId, pillar: 'Financial health', event: 'Financial documents and bank account verified', scoreDelta: financialScore * PILLAR_WEIGHTS.financial },
        { companyId, pillar: 'Operational capability', event: 'Company profile completeness confirmed', scoreDelta: operationalScore * PILLAR_WEIGHTS.operational },
        { companyId, pillar: 'Track record', event: "Pilot project 'Cotton Shirting — 2,400 units' completed, delivered on time", scoreDelta: 9.0 },
        { companyId, pillar: 'Track record', event: 'On-time delivery streak recognized', scoreDelta: 4.5 },
        { companyId, pillar: 'Compliance & risk', event: 'WRAP certification on file', scoreDelta: 3.0 },
        { companyId, pillar: 'Compliance & risk', event: 'No adverse-media flags found', scoreDelta: 1.0 },
      ],
    });
  });
}

// Recompute just the Operational pillar (and the resulting trust score) after a
// vendor edits a freely-editable profile input. Only VERIFIED companies have a
// meaningful score to refresh — everyone else gets their first score at approval
// time. Deliberately idempotent and side-effect-free beyond this one company's
// scores, so callers can fire-and-forget it without the transactional treatment
// applyVerificationDecision needs: a lost or repeated run just means a briefly
// stale score, never lost data or duplicated history.
export async function recomputeOperationalScore(companyId: string): Promise<void> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { directors: true, companyLinks: true, portfolioLinks: true, documents: true },
  });
  if (!company || company.verificationStatus !== 'VERIFIED') return;

  const operationalScore = computeOperationalScore({
    hasDescription: !!company.description,
    hasWebsiteUrl: !!company.websiteUrl,
    hasProductionCapacity: !!company.productionCapacity,
    hasMoq: !!company.moq,
    directorCount: company.directors.length,
    companyLinkCount: company.companyLinks.length,
    portfolioPhotoCount: company.documents.filter((d) => d.type === 'PORTFOLIO_PHOTO').length,
    portfolioLinkCount: company.portfolioLinks.length,
  });

  const trustScore =
    (company.identityScore ?? 0) * PILLAR_WEIGHTS.identity +
    (company.financialScore ?? 0) * PILLAR_WEIGHTS.financial +
    operationalScore * PILLAR_WEIGHTS.operational +
    (company.trackRecordScore ?? 0) * PILLAR_WEIGHTS.trackRecord +
    (company.complianceScore ?? 0) * PILLAR_WEIGHTS.compliance;

  await prisma.company.update({ where: { id: companyId }, data: { operationalScore, trustScore } });
}

export async function scheduleVerificationDecision(companyId: string): Promise<void> {
  const delayMs = Number(process.env.VERIFICATION_DECISION_DELAY_MS ?? 45000);
  setTimeout(() => {
    applyVerificationDecision(companyId).catch((err) => {
      console.error(`[verificationDecision] failed for company ${companyId}:`, err);
    });
  }, delayMs);
}
