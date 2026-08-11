const BAND_COLOR = {
  platinum: { bg: 'rgba(22,163,74,.15)', fg: '#16a34a' },
  gold: { bg: 'rgba(59,130,246,.15)', fg: '#3b82f6' },
  silver: { bg: 'rgba(2,132,199,.15)', fg: '#0284c7' },
  bronze: { bg: 'rgba(217,119,6,.15)', fg: '#d97706' },
  unrated: { bg: 'rgba(100,116,139,.15)', fg: '#64748b' },
} as const;

const BAND_LABELS = {
  platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', unrated: 'Unrated/New',
} as const;

export type Band = keyof typeof BAND_COLOR;

export function bandForCompany(input: { verificationStatus: string; trustScore: number | null }) {
  let band: Band = 'unrated';
  if (input.verificationStatus === 'VERIFIED' && input.trustScore !== null) {
    if (input.trustScore >= 90) band = 'platinum';
    else if (input.trustScore >= 70) band = 'gold';
    else if (input.trustScore >= 50) band = 'silver';
    else band = 'bronze';
  }
  return { band, label: BAND_LABELS[band], ...BAND_COLOR[band] };
}

export const BAND_COLOR_FG: Record<Band, string> = {
  platinum: BAND_COLOR.platinum.fg, gold: BAND_COLOR.gold.fg, silver: BAND_COLOR.silver.fg,
  bronze: BAND_COLOR.bronze.fg, unrated: BAND_COLOR.unrated.fg,
};
