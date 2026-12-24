/**
 * Hubtel Send-to-Bank expects the GhIPSS bank code in the URL path.
 * Do not pass a bank display name (e.g. "GCB") there.
 */
export const GHIPSS_BANK_CODES: Array<{ code: string; name: string; aliases: RegExp }> = [
  { code: '300302', name: 'Standard Chartered Bank', aliases: /STANDARD\s*CHARTERED|STANCHART|SCB/i },
  { code: '300303', name: 'Absa Bank Ghana Limited', aliases: /\bABSA\b/i },
  { code: '300304', name: 'GCB Bank Limited', aliases: /\bGCB\b|GHANA\s+COMMERCIAL\s+BANK/i },
  { code: '300305', name: 'National Investment Bank', aliases: /NATIONAL\s+INVESTMENT\s+BANK|\bNIB\b/i },
  { code: '300306', name: 'ARB Apex Bank Limited', aliases: /\bARB\b|\bAPEX\s+BANK\b/i },
  { code: '300307', name: 'Agricultural Development Bank', aliases: /AGRICULTURAL\s+DEVELOPMENT\s+BANK|\bADB\b/i },
  { code: '300309', name: 'Universal Merchant Bank', aliases: /UNIVERSAL\s+MERCHANT|\bUMB\b/i },
  { code: '300310', name: 'Republic Bank Limited', aliases: /\bREPUBLIC\s+BANK\b/i },
  { code: '300311', name: 'Zenith Bank Ghana Ltd', aliases: /\bZENITH\s+BANK\b/i },
  { code: '300312', name: 'Ecobank Ghana Ltd', aliases: /\bECOBANK\b/i },
  { code: '300313', name: 'Cal Bank Limited', aliases: /\bCAL\s*BANK\b/i },
  { code: '300316', name: 'First Atlantic Bank', aliases: /FIRST\s+ATLANTIC/i },
  { code: '300317', name: 'Prudential Bank Ltd', aliases: /\bPRUDENTIAL\b/i },
  { code: '300318', name: 'Stanbic Bank', aliases: /\bSTANBIC\b/i },
  { code: '300319', name: 'First Bank of Nigeria', aliases: /FIRST\s+BANK\s+OF\s+NIGERIA|FIRST\s+BANK\b/i },
  { code: '300320', name: 'Bank of Africa', aliases: /BANK\s+OF\s+AFRICA|\bBOA\b/i },
  { code: '300322', name: 'Guaranty Trust Bank', aliases: /GUARANTY\s+TRUST|\bGTBANK\b|\bGTB\b/i },
  { code: '300323', name: 'Fidelity Bank Limited', aliases: /\bFIDELITY\s+BANK\b|\bFIDELITY\b/i },
  { code: '300324', name: 'Sahel - Sahara Bank (BSIC)', aliases: /\bSAHEL\b|\bSAHARA\b|\bBSIC\b/i },
  { code: '300325', name: 'United Bank of Africa', aliases: /UNITED\s+BANK\s+OF\s+AFRICA|\bUBA\b/i },
  { code: '300329', name: 'Access Bank Ltd', aliases: /\bACCESS\s+BANK\b/i },
  { code: '300331', name: 'Consolidated Bank Ghana', aliases: /CONSOLIDATED\s+BANK|\bCBG\b/i },
  { code: '300334', name: 'First National Bank', aliases: /FIRST\s+NATIONAL\s+BANK|\bFNB\b/i },
  { code: '300362', name: 'GHL Bank', aliases: /\bGHL\s+BANK\b|\bGHL\b/i }
];

const VALID_GHIPSS_CODES = new Set(GHIPSS_BANK_CODES.map((entry) => entry.code));

export function resolveGhIpsBankCode(network: string | null | undefined): string {
  const raw = String(network || '').trim();
  if (!raw) return '';
  if (/^\d{6}$/.test(raw)) {
    return VALID_GHIPSS_CODES.has(raw) ? raw : '';
  }
  const match = GHIPSS_BANK_CODES.find((entry) => entry.aliases.test(raw));
  return match?.code || '';
}

export function ghipssBankName(network: string | null | undefined): string {
  const raw = String(network || '').trim();
  const code = resolveGhIpsBankCode(raw);
  return GHIPSS_BANK_CODES.find((entry) => entry.code === code)?.name || raw;
}
