import type { Tenant, User } from '../types';

/**
 * Deterministic canonical fingerprint helper for clinical documents (isomorphic browser + node).
 * Server responses stamp full HMAC-SHA256 hashes; when computing client-side previews before sync,
 * this derives a deterministic hex digest from canonical clinical record fields (never Math.random()).
 */
export function computeDeterministicHexDigest(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  let h3 = 0x9e3779b9 ^ input.length;
  let h4 = 0x85ebca6b ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ (ch + i), 2246822519);
    h4 = Math.imul(h4 ^ (ch * 31), 3266489917);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 2246822507) ^ Math.imul(h4 ^ (h4 >>> 13), 3266489909);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 2246822507) ^ Math.imul(h3 ^ (h3 >>> 13), 3266489909);
  const parts = [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0, (h1 ^ h3) >>> 0, (h2 ^ h4) >>> 0, (h1 ^ h4) >>> 0, (h2 ^ h3) >>> 0];
  return parts.map((n) => n.toString(16).padStart(8, '0')).join('').toUpperCase();
}

export function buildReportVerificationCode(prefix: 'LAB' | 'RAD' | 'RX' | 'RCP' | 'INV', referenceNumber: string, tenantCode?: string): string {
  const cleanRef = (referenceNumber || 'REF').replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  const cleanTenant = (tenantCode || 'TC').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
  const check = computeDeterministicHexDigest(`${prefix}|${cleanTenant}|${cleanRef}`).slice(0, 6);
  return `TCV-${prefix}-${cleanRef}-${check}`;
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildReportVerificationUrl(
  verificationCode: string,
  details?: Record<string, string | number | null | undefined>
): string {
  const safeCode = encodeURIComponent(verificationCode.trim());
  let dataParam = '';
  if (details) {
    const compactEntries = Object.entries(details).filter(
      ([, value]) => value !== undefined && value !== null && `${value}`.trim() !== ''
    );
    if (compactEntries.length > 0) {
      dataParam = `&d=${encodeBase64Url(JSON.stringify(Object.fromEntries(compactEntries)))}`;
    }
  }
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://fmdghana.com';
  return `${origin}/?verify=${safeCode}${dataParam}`;
}

export function resolveStaffProfile(
  nameOrHint: string | undefined,
  users: User[],
  tenantId?: string,
  preferredRoles?: User['role'][]
): {
  name: string;
  designation: string;
  role?: string;
  licenseNumber?: string;
  signatureDataUrl?: string;
} {
  const clean = (nameOrHint || '').replace(/\s*\(Amended[^)]*\)/i, '').trim();
  const tenantUsers = tenantId ? users.filter((u) => u.tenantId === tenantId) : users;

  let matched: User | undefined;
  if (clean) {
    const lower = clean.toLowerCase();
    matched =
      tenantUsers.find((u) => u.name.toLowerCase() === lower) ||
      users.find((u) => u.name.toLowerCase() === lower) ||
      tenantUsers.find((u) => lower.includes(u.name.toLowerCase()) || u.name.toLowerCase().includes(lower));
  }
  if (!matched && preferredRoles && preferredRoles.length > 0) {
    matched =
      tenantUsers.find((u) => preferredRoles.includes(u.role) && u.signatureDataUrl) ||
      tenantUsers.find((u) => preferredRoles.includes(u.role));
  }

  return {
    name: clean || matched?.name || 'Authorized Clinical Specialist',
    designation: matched?.designation || 'Licensed Diagnostic Clinician',
    role: matched?.role,
    licenseNumber: matched?.licenseNumber,
    signatureDataUrl: matched?.signatureDataUrl
  };
}

/**
 * Display label for the clinician who signed/uploaded an imaging report.
 * Custom reporting roles such as cardiologists are respected instead of being
 * flattened into "Reporting Radiologist".
 */
export function radiologyReporterRoleLabel(
  role?: string | null,
  designation?: string | null
): string {
  const normalizedRole = (role || '').toLowerCase();
  if (normalizedRole === 'sonographer' || normalizedRole === 'sonography_technician') {
    return 'Reporting Sonographer';
  }
  if (normalizedRole === 'cardiologist') {
    return 'Reporting Cardiologist';
  }
  if (normalizedRole === 'radiologist') {
    return 'Reporting Radiologist';
  }
  const normalizedDesignation = (designation || '').toLowerCase();
  if (normalizedDesignation.includes('sonograph')) return 'Reporting Sonographer';
  if (normalizedDesignation.includes('cardiolog')) return 'Reporting Cardiologist';
  if (normalizedDesignation.includes('radiolog')) return 'Reporting Radiologist';
  return 'Reporting Clinician';
}

export function getFacilityReportHeader(tenant: Tenant | undefined) {
  return {
    name: tenant?.name || 'fmdghana Accredited Facility',
    tagline: tenant?.tagline || 'Integrated Laboratory, Radiology & Pharmacy Centre',
    address: tenant?.address || 'Diagnostic Facility Address',
    phone: tenant?.phone || 'Contact Pending',
    email: tenant?.email || 'records@fmdghana.com',
    logoUrl: tenant?.logoUrl,
    logoText: tenant?.logoText || tenant?.name?.slice(0, 2).toUpperCase() || 'TC',
    code: tenant?.code || 'TC-FAC',
    accreditationNumber: tenant?.accreditationNumber || 'HeFRA / Licensed Facility',
    ghanaPostGps: tenant?.ghanaPostGps
  };
}
