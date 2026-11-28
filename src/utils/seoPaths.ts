/**
 * Public URL <-> marketing page mapping shared by the client router.
 * Keep in sync with src/server/seoRoutes.ts.
 */
export const PATH_BY_PAGE: Record<string, string> = {
  home: '/',
  about: '/about',
  laboratory: '/laboratory-information-system',
  radiology: '/radiology-information-system',
  pharmacy: '/pharmacy-management-software',
  security: '/security',
  resources: '/resources',
  contact: '/contact',
  register: '/pricing',
  physician: '/facility-management',
  legal: '/privacy',
  terms: '/terms'
};

export const PAGE_BY_PATH: Record<string, string> = {
  '/': 'home',
  '/about': 'about',
  '/features': 'home',
  '/laboratory-information-system': 'laboratory',
  '/radiology-information-system': 'radiology',
  '/pacs-dicom-viewer': 'radiology',
  '/pharmacy-management-software': 'pharmacy',
  '/pharmacy-pos': 'pharmacy',
  '/facility-management': 'home',
  '/pricing': 'register',
  '/contact': 'contact',
  '/faq': 'resources',
  '/security': 'security',
  '/resources': 'resources',
  '/privacy': 'legal',
  '/terms': 'legal'
};

export function resolveWebsitePage(pathname: string, search: string): string | null {
  if (pathname && PAGE_BY_PATH[pathname]) return PAGE_BY_PATH[pathname];
  const pageParam = new URLSearchParams(search).get('page');
  return pageParam;
}

export function pathForPage(page: string): string {
  return PATH_BY_PAGE[page] || '/';
}
