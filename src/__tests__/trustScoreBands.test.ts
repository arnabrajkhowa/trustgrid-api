import { bandForCompany } from '../services/trustScoreBands';

describe('bandForCompany', () => {
  it('returns unrated for any non-VERIFIED status regardless of trustScore', () => {
    expect(bandForCompany({ verificationStatus: 'UNVERIFIED', trustScore: null }).band).toBe('unrated');
    expect(bandForCompany({ verificationStatus: 'PENDING', trustScore: null }).band).toBe('unrated');
    expect(bandForCompany({ verificationStatus: 'REJECTED', trustScore: null }).band).toBe('unrated');
  });

  it('bands a VERIFIED company by score: bronze 0-49, silver 50-69, gold 70-89, platinum 90-100', () => {
    expect(bandForCompany({ verificationStatus: 'VERIFIED', trustScore: 30 }).band).toBe('bronze');
    expect(bandForCompany({ verificationStatus: 'VERIFIED', trustScore: 55 }).band).toBe('silver');
    expect(bandForCompany({ verificationStatus: 'VERIFIED', trustScore: 82 }).band).toBe('gold');
    expect(bandForCompany({ verificationStatus: 'VERIFIED', trustScore: 95 }).band).toBe('platinum');
  });

  it('returns the exact design-file colors for each band', () => {
    expect(bandForCompany({ verificationStatus: 'VERIFIED', trustScore: 95 })).toEqual({
      band: 'platinum', label: 'Platinum', bg: 'rgba(22,163,74,.15)', fg: '#16a34a',
    });
    expect(bandForCompany({ verificationStatus: 'UNVERIFIED', trustScore: null })).toEqual({
      band: 'unrated', label: 'Unrated/New', bg: 'rgba(100,116,139,.15)', fg: '#64748b',
    });
  });
});
