# TeapCare SEO Implementation

## 1. Objectives

- Make genuine public marketing and educational pages discoverable in Ghana and internationally.
- Never index authenticated portals, clinical workspaces, verification pages or APIs.
- Publish only accurate claims. No fabricated ratings, testimonials, awards, certifications, partnerships or pricing.

## 2. Public URLs

| URL | Purpose |
|---|---|
| `/` | Home / product overview |
| `/about` | Company and product background |
| `/features` | Feature overview |
| `/laboratory-information-system` | LIS landing page |
| `/radiology-information-system` | RIS landing page |
| `/pacs-dicom-viewer` | PACS/DICOM integration |
| `/pharmacy-management-software` | Pharmacy management |
| `/pharmacy-pos` | Pharmacy POS |
| `/facility-management` | Multi-branch facility administration |
| `/pricing` | Plan overview and quotation CTA |
| `/contact` | Enquiry |
| `/faq` | Frequently asked questions |
| `/security` | Security and data-protection overview |
| `/resources` | Implementation guidance |
| `/privacy` | Privacy notice summary |
| `/terms` | Terms summary |

The client maps legacy `/?page=…` links to these paths; `robots.txt` disallows query-parameter duplicates and canonicals point to the clean URL.

## 3. Rendering strategy

The authenticated application remains a client-rendered SPA. Public pages are made crawler-friendly by the Express server:

1. Reads the built `index.html`.
2. Removes generic title/description/robots/JSON-LD.
3. Injects route-specific `<title>`, description, keywords, canonical, Open Graph, X/Twitter and JSON-LD.
4. Injects a prerendered `<main>` with the page H1, introduction, H2 sections, paragraphs and CTA inside `#seo-prerender`. React mounts into `#root`; crawlers and no-JS users still receive meaningful content.

This avoids converting the clinical application to server rendering while ensuring public content is accessible.

## 4. Private routes

Private paths (`/login`, `/register`, `/patient`, `/physician`, `/reception`, `/laboratory/`, `/radiology/`, `/pharmacy/`, `/finance`, `/admin`, `/superadmin`, `/verify`, `/portal`, `/account`, `/api`) receive:

- `X-Robots-Tag: noindex, nofollow, noarchive`
- `noindex` meta in the served HTML
- `robots.txt` disallow rules

These are **not** security controls; authentication and authorisation protect the data.

## 5. Structured data

Valid JSON-LD is generated per page:

- `Organization` (Epahubb Consult)
- `WebSite`
- `SoftwareApplication` on the homepage with an accurate feature list
- `BreadcrumbList`
- `FAQPage` on `/faq` only

No aggregate ratings, reviews, awards, certifications or medical approvals are emitted.

## 6. Content rules

- One clear H1 per page, descriptive H2s.
- Unique title and meta description.
- Original explanations of actual functionality.
- Avoid “lossless”, “certified”, “approved” or “clinically validated” claims unless independently substantiated.
- State that clinical validation, PACS deployment and regulatory review remain facility responsibilities.

## 7. Performance

- Portals and marketing site are lazy-loaded; initial JS is ~294 kB minified (~84 kB gzip).
- Vite emits hashed assets with immutable caching for one year; HTML is `no-store`.
- Fonts use `display=swap` and preconnect.
- Remaining work: convert large marketing JPEGs (700–800 KB) to responsive WebP/AVIF, add explicit dimensions and lazy-loading below the fold, then measure LCP/INP/CLS in the deployed environment. Do not claim “Core Web Vitals passed” without field data.

## 8. Validation checklist

- [ ] `APP_URL` set to the canonical HTTPS origin
- [ ] `/robots.txt` references the production sitemap
- [ ] `/sitemap.xml` lists only public pages
- [ ] Each public page has a unique title/description/canonical
- [ ] Private pages send `X-Robots-Tag: noindex`
- [ ] JSON-LD validates in Google Rich Results Test / Schema.org validator
- [ ] No broken internal links
- [ ] Mobile rendering checked
- [ ] Core Web Vitals measured with production data
