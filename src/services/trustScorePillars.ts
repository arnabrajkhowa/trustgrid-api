export function computeIdentityScore(input: { mandatoryDocsApproved: boolean }): number {
  return input.mandatoryDocsApproved ? 100 : 0;
}

export function computeFinancialScore(input: { bankVerified: boolean; financialDocsUploaded: number }): number {
  const bankPoints = input.bankVerified ? 40 : 0;
  const docPoints = Math.min(input.financialDocsUploaded, 2) * 30;
  return Math.max(0, Math.min(bankPoints + docPoints, 100));
}

export function computeOperationalScore(input: {
  hasDescription: boolean;
  hasWebsiteUrl: boolean;
  hasProductionCapacity: boolean;
  hasMoq: boolean;
  directorCount: number;
  companyLinkCount: number;
  portfolioPhotoCount: number;
  portfolioLinkCount: number;
}): number {
  const signals = [
    input.hasDescription,
    input.hasWebsiteUrl,
    input.hasProductionCapacity,
    input.hasMoq,
    input.directorCount > 0,
    input.companyLinkCount > 0,
    input.portfolioPhotoCount > 0,
    input.portfolioLinkCount > 0,
  ];
  const trueCount = signals.filter(Boolean).length;
  return (trueCount / signals.length) * 100;
}
