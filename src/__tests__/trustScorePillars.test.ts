import { computeIdentityScore, computeFinancialScore, computeOperationalScore } from '../services/trustScorePillars';

describe('trust score pillar computation', () => {
  it('identity score is 100 when mandatory docs are approved, 0 otherwise', () => {
    expect(computeIdentityScore({ mandatoryDocsApproved: true })).toBe(100);
    expect(computeIdentityScore({ mandatoryDocsApproved: false })).toBe(0);
  });

  it('financial score combines bank verification and financial docs, capped at 100', () => {
    expect(computeFinancialScore({ bankVerified: false, financialDocsUploaded: 0 })).toBe(0);
    expect(computeFinancialScore({ bankVerified: true, financialDocsUploaded: 0 })).toBe(40);
    expect(computeFinancialScore({ bankVerified: true, financialDocsUploaded: 1 })).toBe(70);
    expect(computeFinancialScore({ bankVerified: true, financialDocsUploaded: 2 })).toBe(100);
    expect(computeFinancialScore({ bankVerified: false, financialDocsUploaded: -5 })).toBe(0);
  });

  it('operational score reflects profile completeness across 8 equally-weighted signals', () => {
    expect(computeOperationalScore({
      hasDescription: false, hasWebsiteUrl: false, hasProductionCapacity: false, hasMoq: false,
      directorCount: 0, companyLinkCount: 0, portfolioPhotoCount: 0, portfolioLinkCount: 0,
    })).toBe(0);

    expect(computeOperationalScore({
      hasDescription: true, hasWebsiteUrl: true, hasProductionCapacity: true, hasMoq: true,
      directorCount: 1, companyLinkCount: 1, portfolioPhotoCount: 1, portfolioLinkCount: 1,
    })).toBe(100);

    expect(computeOperationalScore({
      hasDescription: true, hasWebsiteUrl: false, hasProductionCapacity: false, hasMoq: false,
      directorCount: 0, companyLinkCount: 0, portfolioPhotoCount: 0, portfolioLinkCount: 0,
    })).toBe(12.5);
  });
});
