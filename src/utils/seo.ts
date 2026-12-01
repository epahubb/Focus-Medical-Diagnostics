export interface PageSeoConfig {
  title: string;
  description: string;
  canonicalPath?: string;
  robots?: string;
  keywords?: string;
  ogType?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertDynamicJsonLd(payload?: Record<string, unknown> | Record<string, unknown>[]): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('teapcare-dynamic-jsonld');
  if (!payload) {
    if (existing) existing.remove();
    return;
  }
  const script = existing || document.createElement('script');
  script.id = 'teapcare-dynamic-jsonld';
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify(payload);
  if (!existing) {
    document.head.appendChild(script);
  }
}

export function applyPageSeo(config: PageSeoConfig): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  document.title = config.title;

  const origin = window.location.origin;
  const canonicalUrl = config.canonicalPath
    ? `${origin}${config.canonicalPath.startsWith('/') ? config.canonicalPath : `/${config.canonicalPath}`}`
    : `${origin}${window.location.pathname}`;
  const ogImageUrl = `${origin}/og-focus-medical.svg`;

  upsertMetaTag('name', 'description', config.description);
  upsertMetaTag(
    'name',
    'robots',
    config.robots || 'index, follow, max-image-preview:large, max-snippet:-1'
  );
  if (config.keywords) {
    upsertMetaTag('name', 'keywords', config.keywords);
  }

  upsertCanonicalLink(canonicalUrl);

  upsertMetaTag('property', 'og:type', config.ogType || 'website');
  upsertMetaTag('property', 'og:title', config.title);
  upsertMetaTag('property', 'og:description', config.description);
  upsertMetaTag('property', 'og:url', canonicalUrl);
  upsertMetaTag('property', 'og:image', ogImageUrl);

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', config.title);
  upsertMetaTag('name', 'twitter:description', config.description);
  upsertMetaTag('name', 'twitter:image', ogImageUrl);

  upsertDynamicJsonLd(config.jsonLd);
}
