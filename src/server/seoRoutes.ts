import type { Request } from 'express';

/**
 * Public marketing content and technical-SEO rendering.
 *
 * Only genuinely public pages are indexable. Portals, verification pages and
 * API routes are excluded via robots.txt AND an X-Robots-Tag response header;
 * neither is treated as an access control, the application still authenticates
 * and authorises every request.
 */

export interface SeoSection {
  heading: string;
  body: string[];
}

export interface PublicPage {
  path: string;
  page: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  sections: SeoSection[];
  cta?: { label: string; href: string };
  keywords: string[];
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority: string;
  jsonLd?: Record<string, unknown>;
}

const ORG = {
  '@type': 'Organization',
  name: 'Epahubb Consult',
  url: 'https://focusmedicaldiagnostics.com',
  description:
    'Epahubb Consult builds Focus Medical Diagnostics, healthcare and diagnostic facility management software for laboratories, imaging centres and pharmacies.'
};

export const PUBLIC_PAGES: PublicPage[] = [
  {
    path: '/',
    page: 'home',
    title: 'Focus Medical Diagnostics | Healthcare & Diagnostic Facility Management Software',
    description:
      'Focus Medical Diagnostics is multi-tenant software for diagnostic centres in Ghana: laboratory information management, radiology workflow, PACS integration, pharmacy POS, billing and patient portals.',
    h1: 'Healthcare and diagnostic facility management software',
    intro:
      'Focus Medical Diagnostics brings laboratory, radiology, pharmacy, billing and patient administration into one facility-scoped platform. It is built by Epahubb Consult for diagnostic centres, laboratories, imaging facilities and pharmacies, with the workflows and payment methods used in Ghana.',
    sections: [
      {
        heading: 'One platform for the diagnostic workflow',
        body: [
          'Reception registers patients and raises service requests. Laboratory and imaging teams work from shared order queues, record results against the correct patient, and route reports for verification. Pharmacy staff dispense against prescriptions and manage stock. Finance staff issue invoices, record payments and reconcile receipts.',
          'Each facility operates in its own isolated workspace. Staff accounts, patient records, orders, invoices and audit history are scoped to the facility that owns them.'
        ]
      },
      {
        heading: 'Built around clinical traceability',
        body: [
          'Verified laboratory and radiology reports are signed on the server. The platform stores a cryptographic integrity hash, the verifying clinician and the verification time, and keeps a version history when a signed report is amended.',
          'Public report verification recalculates the document hash before confirming authenticity. A status label alone is never treated as proof.'
        ]
      },
      {
        heading: 'Modules you can adopt in stages',
        body: [
          'Facilities can subscribe to laboratory, radiology and pharmacy modules independently. Billing, patient portals, referring-physician referrals and audit logging are available across modules.',
          'Implementation and configuration requirements are agreed per facility. Clinical use of the imaging viewer depends on validated DICOM ingestion and facility acceptance testing.'
        ]
      }
    ],
    cta: { label: 'Discuss an implementation', href: '/contact' },
    keywords: [
      'healthcare management software Ghana',
      'diagnostic centre management software',
      'laboratory information system Ghana',
      'radiology information system',
      'pharmacy POS software Ghana'
    ],
    changeFrequency: 'weekly',
    priority: '1.0'
  },
  {
    path: '/about',
    page: 'about',
    title: 'About Focus Medical Diagnostics | Built by Epahubb Consult in Ghana',
    description:
      'Learn about Focus Medical Diagnostics, the diagnostic facility management platform from Epahubb Consult, and the design principles behind its laboratory, imaging, pharmacy and billing workflows.',
    h1: 'About Focus Medical Diagnostics',
    intro:
      'Focus Medical Diagnostics is developed by Epahubb Consult to help Ghanaian healthcare facilities run diagnostic operations with clearer records, controlled access and auditable workflows.',
    sections: [
      {
        heading: 'Why we built it',
        body: [
          'Diagnostic facilities often run laboratory, imaging, pharmacy and finance work in separate systems or paper processes. That makes it difficult to trace who verified a result, whether an invoice was settled, or which facility owns a patient record.',
          'Focus Medical Diagnostics consolidates those workflows while keeping each facility\'s data isolated and every sensitive action attributable to a named user.'
        ]
      },
      {
        heading: 'How we work',
        body: [
          'We deploy with facility-specific configuration, staff training and acceptance testing. We do not describe the platform as clinically certified or regulator-approved unless a facility has completed the relevant validation and approval process.',
          'Security and privacy questions can be directed to our team through the contact page.'
        ]
      }
    ],
    cta: { label: 'Contact Epahubb Consult', href: '/contact' },
    keywords: ['Epahubb Consult', 'Focus Medical Diagnostics', 'Ghana health technology company'],
    changeFrequency: 'monthly',
    priority: '0.7'
  },
  {
    path: '/features',
    page: 'home',
    title: 'Focus Medical Diagnostics Features | LIS, RIS, PACS Integration, Pharmacy and Billing',
    description:
      'Explore Focus Medical Diagnostics features: laboratory order and result workflow, radiology reporting, PACS integration, pharmacy dispensing and stock control, invoicing, payments, portals and audit trails.',
    h1: 'Platform features',
    intro:
      'Focus Medical Diagnostics is organised into operational modules that share one patient and billing record. Facilities enable the modules they need and grant staff only the permissions required for their role.',
    sections: [
      {
        heading: 'Patient administration',
        body: [
          'Registration captures demographic and contact information without inventing clinical values. Unknown blood group, genotype or date of birth are recorded as unknown and can be completed later by authorised staff.',
          'Patient records are facility-scoped, with identity verification required before a portal account is linked to an existing record.'
        ]
      },
      {
        heading: 'Clinical modules',
        body: [
          'The laboratory module covers order intake, specimen collection, result entry, quality-control records and verification. The radiology module covers scheduling, study assignment, reporting and report verification. The pharmacy module covers prescriptions, dispensing, batch and expiry tracking, stock adjustments and point of sale.'
        ]
      },
      {
        heading: 'Finance and administration',
        body: [
          'Invoices are calculated on the server. Payment records are appended to an auditable ledger, Paystack transactions are verified against the provider, and refunds or write-offs require an authorised user with an audit entry.',
          'Administrators can manage staff, branches, facility settings and integrations. Platform support access is separately permissioned.'
        ]
      }
    ],
    cta: { label: 'See module details', href: '/laboratory-information-system' },
    keywords: ['Focus Medical Diagnostics features', 'diagnostic software features', 'healthcare SaaS Ghana'],
    changeFrequency: 'monthly',
    priority: '0.9'
  },
  {
    path: '/laboratory-information-system',
    page: 'laboratory',
    title: 'Laboratory Information System in Ghana | Focus Medical Diagnostics LIS',
    description:
      'Focus Medical Diagnostics LIS manages laboratory orders, specimen collection, result entry, quality control, verification and verified report delivery for diagnostic laboratories in Ghana.',
    h1: 'Laboratory information system for diagnostic laboratories',
    intro:
      'Focus Medical Diagnostics\'s laboratory module follows the specimen from request to verified report. It is designed for hospital laboratories, standalone diagnostic laboratories and multi-branch laboratory networks.',
    sections: [
      {
        heading: 'From request to verified result',
        body: [
          'Reception or a referring clinician raises an order against a registered patient. Collection staff record specimen type, barcode and collection details. Scientists enter results and attach quality-control information where applicable. Verification is restricted to authorised roles and recorded with the verifying user, licence details and timestamp.',
          'Once verified, the report is locked. Any amendment requires an explicit reason and creates a new traceable version while the original remains available.'
        ]
      },
      {
        heading: 'Quality and audit controls',
        body: [
          'Quality-control records, reagent and inventory tracking, and audit logs help laboratories investigate discrepancies. Report integrity hashes allow a report to be checked against the signed record held by the issuing facility.',
          'Focus Medical Diagnostics does not claim automatic regulatory accreditation. Laboratories remain responsible for method validation, external quality assessment and applicable Ghanaian licensing requirements.'
        ]
      },
      {
        heading: 'Patient and clinician access',
        body: [
          'Patients can view their own released results through the patient portal after identity verification. Referring physicians can view results for patients they referred, subject to facility approval.'
        ]
      }
    ],
    cta: { label: 'Request a laboratory demo', href: '/contact' },
    keywords: [
      'laboratory information system Ghana',
      'LIS Ghana',
      'diagnostic laboratory software',
      'medical laboratory software'
    ],
    changeFrequency: 'monthly',
    priority: '0.9'
  },
  {
    path: '/radiology-information-system',
    page: 'radiology',
    title: 'Radiology Information System and Imaging Workflow | Focus Medical Diagnostics RIS',
    description:
      'Focus Medical Diagnostics RIS supports imaging orders, modality worklists, study assignment, structured reporting, verification and PACS integration for diagnostic imaging centres.',
    h1: 'Radiology information system for imaging centres',
    intro:
      'Focus Medical Diagnostics coordinates imaging requests, scheduling, study assignment and reporting. It integrates with a DICOM PACS node rather than pretending to provide imaging storage without one.',
    sections: [
      {
        heading: 'Imaging workflow',
        body: [
          'Requests arrive from reception or referring clinicians with clinical history and priority. Studies are assigned to a radiologist or sonographer. Reports are drafted, verified and locked, with amendments tracked as new versions.',
          'Role permissions control who may acquire, assign, report, verify or export studies.'
        ]
      },
      {
        heading: 'PACS integration',
        body: [
          'When a facility connects an Orthanc PACS node, Focus Medical Diagnostics can query studies, upload DICOM instances, retrieve study archives and monitor node connectivity. Without a configured node, PACS operations are reported as unconfigured instead of being simulated.',
          'Original diagnostic images are retained separately from any preview render. Lossy previews are never substituted for the diagnostic original.'
        ]
      },
      {
        heading: 'Clinical validation remains essential',
        body: [
          'Software testing does not establish diagnostic accuracy. Each facility must validate modality connectivity, display calibration, reporting templates and viewer behaviour with qualified imaging professionals before clinical use.'
        ]
      }
    ],
    cta: { label: 'Discuss imaging integration', href: '/contact' },
    keywords: [
      'radiology information system Ghana',
      'RIS PACS software',
      'diagnostic imaging software',
      'teleradiology workflow'
    ],
    changeFrequency: 'monthly',
    priority: '0.9'
  },
  {
    path: '/pacs-dicom-viewer',
    page: 'radiology',
    title: 'PACS and DICOM Viewer Integration | Focus Medical Diagnostics',
    description:
      'Focus Medical Diagnostics connects to Orthanc-based PACS infrastructure for DICOM study storage, retrieval and web access, with clear separation between diagnostic originals and previews.',
    h1: 'PACS and DICOM viewer integration',
    intro:
      'Focus Medical Diagnostics is designed to sit alongside a standards-based PACS rather than replace mature DICOM networking with a custom implementation. Integration is performed through Orthanc and DICOMweb interfaces.',
    sections: [
      {
        heading: 'What the integration covers',
        body: [
          'Facility-specific PACS configuration, authenticated study queries, DICOM instance upload, study archive retrieval, connectivity checks and storage statistics. Transfer results are recorded only after the PACS node confirms them.',
          'Each facility can operate a local node for on-site access while a cloud archive supports resilience, subject to the facility\'s network and data-residency arrangements.'
        ]
      },
      {
        heading: 'Image integrity',
        body: [
          'The original DICOM object is retained. Where compression is configured, only lossless transfer syntaxes are offered for diagnostic storage. Previews are generated separately and labelled as non-diagnostic.',
          'Checksums are recorded for stored objects so integrity can be re-verified.'
        ]
      },
      {
        heading: 'Viewer capabilities',
        body: [
          'Web viewing depends on the deployed PACS and viewer components. Focus Medical Diagnostics does not label any rendering mode as diagnostic until the facility has validated it with representative studies and qualified reviewers.'
        ]
      }
    ],
    cta: { label: 'Plan a PACS deployment', href: '/contact' },
    keywords: ['PACS software Ghana', 'DICOM viewer', 'Orthanc PACS integration', 'medical imaging management'],
    changeFrequency: 'monthly',
    priority: '0.8'
  },
  {
    path: '/pharmacy-management-software',
    page: 'pharmacy',
    title: 'Pharmacy Management Software in Ghana | Focus Medical Diagnostics',
    description:
      'Manage prescriptions, dispensing, batch and expiry tracking, stock adjustments, procurement and pharmacy reporting with Focus Medical Diagnostics pharmacy management software.',
    h1: 'Pharmacy management software',
    intro:
      'Focus Medical Diagnostics helps hospital and community pharmacies control dispensing, stock and pricing while keeping a complete audit trail of who changed what.',
    sections: [
      {
        heading: 'Dispensing and prescriptions',
        body: [
          'Prescriptions are verified by an authorised pharmacist, dispensed against available batches, and recorded against the patient and prescriber. Controlled and prescription-only medicines follow restricted workflows.',
          'Inventory uses batch and expiry data so near-expiry stock can be identified and dispensed first where clinically appropriate.'
        ]
      },
      {
        heading: 'Stock and procurement',
        body: [
          'Stock adjustments require a permissioned user and a reason. Purchase orders, goods received notes and supplier records support reconciliation. Price changes are audited.',
          'Expired or damaged stock can be quarantined rather than silently written off.'
        ]
      },
      {
        heading: 'Reconciliation and reporting',
        body: [
          'Sales, receipts and stock movements are linked so finance and pharmacy teams can reconcile daily activity. Reports can be exported by authorised users.'
        ]
      }
    ],
    cta: { label: 'Request a pharmacy demo', href: '/contact' },
    keywords: [
      'pharmacy management software Ghana',
      'pharmacy inventory software',
      'dispensing software',
      'hospital pharmacy system'
    ],
    changeFrequency: 'monthly',
    priority: '0.8'
  },
  {
    path: '/pharmacy-pos',
    page: 'pharmacy',
    title: 'Pharmacy POS Software with Stock and Prescription Control | Focus Medical Diagnostics',
    description:
      'Focus Medical Diagnostics pharmacy point of sale supports counter sales, prescription dispensing, multiple payment methods, receipts and stock synchronisation.',
    h1: 'Pharmacy point of sale',
    intro:
      'The Focus Medical Diagnostics POS handles over-the-counter and prescription sales, records payment method and receipt details, and updates stock in the same transaction.',
    sections: [
      {
        heading: 'Counter workflow',
        body: [
          'Staff search by product, scan a barcode where configured, confirm batch and quantity, and take payment. Receipts carry a verification reference so a customer or auditor can check authenticity.',
          'Prescription-only items require a verified prescription before dispensing.'
        ]
      },
      {
        heading: 'Payments and reconciliation',
        body: [
          'Cash, mobile money, card and Paystack transactions are recorded separately. Provider payments are verified server-side before an invoice balance changes. Duplicate provider references are rejected.',
          'End-of-day totals can be reconciled against receipts and stock movements.'
        ]
      }
    ],
    cta: { label: 'See POS in a demo', href: '/contact' },
    keywords: ['pharmacy POS software', 'pharmacy point of sale Ghana', 'medical retail software'],
    changeFrequency: 'monthly',
    priority: '0.8'
  },
  {
    path: '/facility-management',
    page: 'home',
    title: 'Multi-Branch Healthcare Facility Management | Focus Medical Diagnostics',
    description:
      'Manage multiple branches, staff roles, permissions, subscriptions and facility settings from a single healthcare facility management platform.',
    h1: 'Healthcare facility management',
    intro:
      'Focus Medical Diagnostics supports single-site clinics as well as multi-branch diagnostic networks. Each branch operates with its own staff, services and reporting scope.',
    sections: [
      {
        heading: 'Tenant and branch isolation',
        body: [
          'Every patient, order, report, invoice and uploaded document belongs to a facility. Requests are authorised against the signed-in user\'s facility before any record is read or changed. Staff cannot access another facility by guessing an identifier.',
          'Branch-level restrictions limit staff to the locations they are assigned to.'
        ]
      },
      {
        heading: 'Staff and permissions',
        body: [
          'Administrators assign roles such as receptionist, laboratory scientist, radiologist, pharmacist, cashier or finance officer. Sensitive actions require granular permissions, and privileged accounts are required to enrol multi-factor authentication.'
        ]
      },
      {
        heading: 'Subscriptions and governance',
        body: [
          'Platform administrators manage facility onboarding, module subscriptions and service plans. Facility registration is reviewed before activation, and activation decisions are audited.'
        ]
      }
    ],
    cta: { label: 'Talk to our team', href: '/contact' },
    keywords: ['healthcare facility management software', 'multi branch clinic software', 'hospital management Ghana'],
    changeFrequency: 'monthly',
    priority: '0.8'
  },
  {
    path: '/pricing',
    page: 'register',
    title: 'Focus Medical Diagnostics Pricing and Subscription Plans',
    description:
      'Review Focus Medical Diagnostics subscription plans for laboratories, imaging centres and pharmacies. Plan prices and included modules are confirmed during onboarding.',
    h1: 'Subscription plans',
    intro:
      'Focus Medical Diagnostics is licensed per facility with module-based subscriptions. Plans differ by user seats, storage, branch allowance and support level.',
    sections: [
      {
        heading: 'How pricing works',
        body: [
          'Plan pricing is displayed in Ghana cedis and confirmed in a written quotation before activation. Implementation, data migration, PACS deployment, training and hardware are quoted separately where required.',
          'The plan catalogue shown in the application is configured by the platform administrator; facilities should request a current quotation rather than relying on an outdated page.'
        ]
      },
      {
        heading: 'What is included',
        body: [
          'Each plan lists its included modules, user seats, storage allowance and support tier. Additional modules and branches can be added with a revised subscription.'
        ]
      }
    ],
    cta: { label: 'Request a quotation', href: '/contact' },
    keywords: ['Focus Medical Diagnostics pricing', 'laboratory software price Ghana', 'clinic software subscription'],
    changeFrequency: 'weekly',
    priority: '0.7'
  },
  {
    path: '/contact',
    page: 'contact',
    title: 'Contact Focus Medical Diagnostics | Epahubb Consult Ghana',
    description:
      'Contact Epahubb Consult to discuss Focus Medical Diagnostics implementation, laboratory and imaging workflows, PACS integration, pharmacy software or security questions.',
    h1: 'Contact Focus Medical Diagnostics',
    intro:
      'Tell us about your facility, the modules you need and your current systems. We will respond with implementation options and a quotation.',
    sections: [
      {
        heading: 'Contact Epahubb Consult',
        body: [
          'Website: epahubb.com',
          'Phone: +233570364383'
        ]
      },
      {
        heading: 'Implementation enquiries',
        body: [
          'Include your facility type, location, number of branches, expected user count and whether you need PACS integration or data migration from an existing system.'
        ]
      },
      {
        heading: 'Security and data protection',
        body: [
          'For security disclosures or data protection requests, identify the facility and the record concerned. We will follow our incident-response and data-subject request procedures.'
        ]
      }
    ],
    keywords: ['contact Focus Medical Diagnostics', 'Epahubb Consult contact', 'healthcare software Ghana'],
    changeFrequency: 'monthly',
    priority: '0.7'
  },
  {
    path: '/faq',
    page: 'resources',
    title: 'Focus Medical Diagnostics Frequently Asked Questions',
    description:
      'Answers about Focus Medical Diagnostics deployment, laboratory and radiology modules, PACS integration, data ownership, security, pricing and support.',
    h1: 'Frequently asked questions',
    intro: 'Common questions from facilities evaluating Focus Medical Diagnostics.',
    sections: [
      {
        heading: 'Is Focus Medical Diagnostics clinically certified?',
        body: [
          'No certification or regulatory approval is claimed by this website. Clinical use depends on facility validation, local regulatory requirements and professional review. We support facilities through configuration and acceptance testing but do not substitute for their clinical governance.'
        ]
      },
      {
        heading: 'Where is data stored?',
        body: [
          'Deployment architecture is agreed per facility. Data can be hosted in a managed PostgreSQL environment with encrypted backups, and imaging can use a local PACS node with a cloud archive. Cross-border transfer arrangements must be reviewed against Ghana\'s Data Protection Act, 2012 (Act 843).'
        ]
      },
      {
        heading: 'Does Focus Medical Diagnostics replace our PACS?',
        body: [
          'Focus Medical Diagnostics integrates with an Orthanc-based PACS. It does not claim to replace a validated diagnostic viewer without facility acceptance testing.'
        ]
      },
      {
        heading: 'How are report signatures protected?',
        body: [
          'Report integrity hashes are generated and verified on the server with a dedicated signing key. Public verification recalculates the hash and only returns minimal authenticity information.'
        ]
      }
    ],
    keywords: ['Focus Medical Diagnostics FAQ', 'healthcare software questions Ghana'],
    changeFrequency: 'monthly',
    priority: '0.6'
  },
  {
    path: '/security',
    page: 'security',
    title: 'Focus Medical Diagnostics Security and Data Protection',
    description:
      'How Focus Medical Diagnostics approaches authentication, multi-factor authentication, role permissions, facility isolation, audit logging, encryption and report integrity.',
    h1: 'Security and data protection',
    intro:
      'Focus Medical Diagnostics is designed around least privilege, facility isolation and traceability. This page describes implemented controls and the responsibilities that remain with each facility.',
    sections: [
      {
        heading: 'Access control',
        body: [
          'Passwords are stored with a memory-hard key derivation function. Sessions use HTTP-only cookies with idle and absolute expiry, rotate periodically, and are revoked when a password changes. Privileged accounts enrol TOTP multi-factor authentication, enforced by the server.',
          'Every sensitive API operation checks granular permissions and the user\'s facility scope. Cross-facility identifiers are rejected.'
        ]
      },
      {
        heading: 'Clinical and financial integrity',
        body: [
          'Verified reports are signed on the server and retain a version history. Payment amounts and status are verified with the provider before invoice balances change. Financial events are append-only and audited.'
        ]
      },
      {
        heading: 'What facilities must still do',
        body: [
          'Facilities remain responsible for staff training, device security, network controls, clinical validation, retention decisions and any regulatory registration. Focus Medical Diagnostics does not claim legal compliance on a facility\'s behalf. Arrangements should be reviewed with qualified Ghanaian legal and data-protection advisers.'
        ]
      }
    ],
    cta: { label: 'Report a security concern', href: '/contact' },
    keywords: ['healthcare software security Ghana', 'patient data protection', 'ISO 27001 not claimed'],
    changeFrequency: 'monthly',
    priority: '0.7'
  },
  {
    path: '/resources',
    page: 'resources',
    title: 'Focus Medical Diagnostics Resources and Implementation Guides',
    description:
      'Practical guidance for implementing laboratory, radiology, pharmacy and billing workflows, including data migration, staff training and validation checklists.',
    h1: 'Resources',
    intro:
      'Implementation notes for facilities preparing to adopt Focus Medical Diagnostics.',
    sections: [
      {
        heading: 'Before go-live',
        body: [
          'Agree the patient identifier strategy, service catalogue and price list, staff roles, report templates and verification rules. Confirm network connectivity for any local PACS node and test modality transfers with representative studies.',
          'Plan data migration and reconciliation. Historical records should be imported with clear provenance rather than re-created approximately.'
        ]
      },
      {
        heading: 'Validation and training',
        body: [
          'Run parallel processing for a defined period, review discrepancies, and record acceptance sign-off. Train staff on their specific permissions and on reporting suspected security incidents.'
        ]
      }
    ],
    keywords: ['Focus Medical Diagnostics implementation guide', 'LIS deployment checklist', 'PACS validation checklist'],
    changeFrequency: 'monthly',
    priority: '0.6'
  },
  {
    path: '/privacy',
    page: 'legal',
    title: 'Privacy Notice | Focus Medical Diagnostics',
    description:
      'How Focus Medical Diagnostics processes personal and health data, the lawful bases relied on, retention, data-subject requests and cross-border transfer considerations under Ghana\'s Data Protection Act.',
    h1: 'Privacy notice',
    intro:
      'This notice explains how Focus Medical Diagnostics handles personal and health information. It is a technical summary, not legal advice. Facilities must review their own notices and processing agreements with qualified advisers.',
    sections: [
      {
        heading: 'Roles and lawful basis',
        body: [
          'A facility using Focus Medical Diagnostics is generally the data controller for its patient records; Epahubb Consult acts as a processor providing the platform. Processing relies on the facility\'s lawful basis, which may include consent, provision of healthcare, legal obligation or contract.',
          'Consent records and withdrawals are stored against the patient record where the facility uses consent as its basis.'
        ]
      },
      {
        heading: 'Your rights',
        body: [
          'Patients may request access, correction, or restriction of their records through their facility. Requests are logged and handled within the facility\'s published timeframe. Some records must be retained to meet clinical and legal obligations.'
        ]
      },
      {
        heading: 'Cookies, tracking and IP addresses',
        body: [
          'Only a strictly necessary session cookie is used to keep users signed in and protect requests. We do not use advertising cookies, cross-site trackers, analytics, heatmaps or session-replay software.',
          'Raw client and physician IP addresses are not retained in routine logs. Session records store a one-way hash, diagnostic logs use a truncated network address, and abuse controls keep addresses in memory only.'
        ]
      },
      {
        heading: 'Age and guardian details',
        body: [
          'Every signup request requires a date of birth or age. Physician, administrator and staff accounts require the holder to be 18 or older. A patient under 18 must supply a parent or guardian name and phone number when self-registering.'
        ]
      },
      {
        heading: 'Retention, security and transfers',
        body: [
          'Retention periods are configured per facility and record type. Access is logged. Data may be processed outside Ghana depending on hosting arrangements; such transfers require appropriate safeguards and review under Act 843.'
        ]
      }
    ],
    keywords: ['Focus Medical Diagnostics privacy', 'Ghana Data Protection Act 843', 'health data privacy Ghana'],
    changeFrequency: 'yearly',
    priority: '0.4'
  },
  {
    path: '/terms',
    page: 'legal',
    title: 'Terms of Service | Focus Medical Diagnostics',
    description:
      'Terms governing use of the Focus Medical Diagnostics platform, including account responsibilities, acceptable use, availability, data ownership and limitation of liability.',
    h1: 'Terms of service',
    intro:
      'These terms describe platform use. A signed service agreement takes precedence where it differs.',
    sections: [
      {
        heading: 'Accounts and acceptable use',
        body: [
          'Facilities are responsible for their users, credentials and device security. Accounts must not be shared. Attempting to access another facility\'s data, bypass permissions or interfere with the service is prohibited.'
        ]
      },
      {
        heading: 'Clinical responsibility',
        body: [
          'Focus Medical Diagnostics is a workflow and record-keeping platform. Clinical decisions, result interpretation, imaging interpretation and regulatory compliance remain the responsibility of the licensed facility and its professionals.'
        ]
      },
      {
        heading: 'Availability and data',
        body: [
          'Service levels, support and data-return arrangements are set out in the service agreement. Facilities retain ownership of their data.'
        ]
      }
    ],
    keywords: ['Focus Medical Diagnostics terms', 'healthcare SaaS terms Ghana'],
    changeFrequency: 'yearly',
    priority: '0.4'
  }
];

export const PAGE_BY_PATH = new Map(PUBLIC_PAGES.map((p) => [p.path, p]));

/** Paths used by the client router to select a marketing page. */
export const PATH_TO_CLIENT_PAGE: Record<string, string> = Object.fromEntries(
  PUBLIC_PAGES.map((p) => [p.path, p.page])
);

const PRIVATE_PATH_PREFIXES = [
  '/api',
  '/login',
  '/register',
  '/patient',
  '/physician',
  '/reception',
  '/laboratory',
  '/radiology',
  '/pharmacy',
  '/finance',
  '/admin',
  '/superadmin',
  '/verify',
  '/portal',
  '/dashboard',
  '/account'
];

export function isPrivatePath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  if (lower.startsWith('/laboratory-information-system') || lower.startsWith('/radiology-information-system')) {
    return false;
  }
  if (lower.startsWith('/pharmacy-management-software') || lower.startsWith('/pharmacy-pos')) {
    return false;
  }
  return PRIVATE_PATH_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`));
}

export function resolveOrigin(req: Request): string {
  if (process.env.APP_URL?.trim()) return process.env.APP_URL.trim().replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || 'focusmedicaldiagnostics.com';
  return `${proto}://${host}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildJsonLd(page: PublicPage, origin: string): Record<string, unknown>[] {
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'Focus Medical Diagnostics',
      url: `${origin}/`,
      publisher: { '@id': `${origin}/#organization` }
    },
    {
      ...ORG,
      '@id': `${origin}/#organization`,
      url: origin,
      logo: `${origin}/favicon.svg`
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        ...(page.path === '/'
          ? []
          : [{ '@type': 'ListItem', position: 2, name: page.h1, item: `${origin}${page.path}` }])
      ]
    }
  ];

  if (page.path === '/') {
    graph.push({
      '@type': 'SoftwareApplication',
      name: 'Focus Medical Diagnostics',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Healthcare facility management',
      operatingSystem: 'Web',
      url: `${origin}/`,
      description: page.description,
      publisher: { '@id': `${origin}/#organization` },
      featureList: [
        'Laboratory information management',
        'Radiology workflow and reporting',
        'Orthanc PACS integration',
        'Pharmacy management and point of sale',
        'Invoicing, payments and audit trails',
        'Patient and referring-physician portals'
      ]
      // Deliberately no aggregateRating, review, award or certification claims.
    });
  }

  if (page.path === '/faq') {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: page.sections.map((section) => ({
        '@type': 'Question',
        name: section.heading,
        acceptedAnswer: { '@type': 'Answer', text: section.body.join(' ') }
      }))
    });
  }

  if (page.jsonLd) graph.push(page.jsonLd);
  return graph;
}

export function renderHeadTags(page: PublicPage, origin: string): string {
  const canonical = `${origin}${page.path === '/' ? '/' : page.path}`;
  const image = `${origin}/og-focus-medical.svg`;
  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': buildJsonLd(page, origin) });
  return [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<meta name="keywords" content="${escapeHtml(page.keywords.join(', '))}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Focus Medical Diagnostics" />`,
    `<meta property="og:locale" content="en_GH" />`,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:alt" content="Focus Medical Diagnostics diagnostic facility management platform" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`
  ].join('\n    ');
}

export function renderPrerenderedContent(page: PublicPage): string {
  const sections = page.sections
    .map(
      (s) =>
        `<section><h2>${escapeHtml(s.heading)}</h2>${s.body
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join('')}</section>`
    )
    .join('');
  const cta = page.cta
    ? `<p><a href="${escapeHtml(page.cta.href)}">${escapeHtml(page.cta.label)}</a></p>`
    : '';
  return `<div id="seo-prerender"><main><h1>${escapeHtml(page.h1)}</h1><p>${escapeHtml(
    page.intro
  )}</p>${sections}${cta}</main></div>`;
}

export function buildSitemap(origin: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...PUBLIC_PAGES.map(
      (p) =>
        `  <url><loc>${escapeHtml(`${origin}${p.path}`)}</loc><lastmod>${today}</lastmod><changefreq>${p.changeFrequency}</changefreq><priority>${p.priority}</priority></url>`
    ),
    '</urlset>'
  ].join('\n');
}

export function buildRobots(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /patient',
    'Disallow: /physician',
    'Disallow: /reception',
    'Disallow: /laboratory/',
    'Disallow: /radiology/',
    'Disallow: /pharmacy/',
    'Disallow: /finance',
    'Disallow: /admin',
    'Disallow: /superadmin',
    'Disallow: /verify',
    'Disallow: /portal',
    'Disallow: /account',
    'Disallow: /*?page=',
    'Disallow: /*?verify=',
    'Disallow: /*?invite=',
    '',
    `Sitemap: ${origin}/sitemap.xml`
  ].join('\n');
}
