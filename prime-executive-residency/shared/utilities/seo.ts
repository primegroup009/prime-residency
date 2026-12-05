import type {
  CmsSiteConfig,
  GuestReviewRecord,
  PropertyRecord,
  CmsRedirectRule,
  SeasonalOfferRecord,
} from '../types';

export const CANONICAL_SITE_ORIGIN = 'https://primeexecutiveresidency.com';

export const LEGACY_ROUTE_REDIRECTS: Record<string, string> = {
  '/facilities': '/about-us',
  '/about': '/about-us',
  '/offers': '/special-offers',
  '/contact': '/contact-us',
  '/terms': '/terms-of-service',
  '/booking': '/online-booking',
};

export type PublicRouteMatch =
  | { kind: 'home' }
  | { kind: 'about' }
  | { kind: 'apartments' }
  | { kind: 'rooms' }
  | { kind: 'gallery' }
  | { kind: 'offers' }
  | { kind: 'contact' }
  | { kind: 'terms' }
  | { kind: 'booking' }
  | { kind: 'booking_confirmation' }
  | { kind: 'property_detail'; property: PropertyRecord }
  | { kind: 'not_found' };

export function normalizePathname(raw: string): string {
  const withoutHash = raw.replace(/^#/, '');
  const pathOnly = withoutHash.split('?')[0] ?? '/';
  if (!pathOnly || pathOnly === '/') return '/';
  const normalized = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
  return normalized.length > 1 ? normalized.replace(/\/+$/, '') : '/';
}

export function resolveLegacyRedirect(
  rawPath: string,
  dynamicRedirects: CmsRedirectRule[] = []
): { redirectTo: string | null; cleanPath: string } {
  const cleanPath = normalizePathname(rawPath);

  if (/^\/property\/[a-z0-9-]+$/i.test(cleanPath)) {
    const slug = cleanPath.replace(/^\/property\//i, '').toLowerCase();
    return { redirectTo: `/properties/${slug}`, cleanPath };
  }

  if (LEGACY_ROUTE_REDIRECTS[cleanPath]) {
    return { redirectTo: LEGACY_ROUTE_REDIRECTS[cleanPath], cleanPath };
  }

  const matchedDynamic = dynamicRedirects.find(
    (r) => normalizePathname(r.fromPath) === cleanPath
  );
  if (matchedDynamic) {
    const target = normalizePathname(matchedDynamic.toPath);
    if (target !== cleanPath) {
      return { redirectTo: target, cleanPath };
    }
  }

  return { redirectTo: null, cleanPath };
}

export function classifyPublicRoute(
  rawPath: string,
  properties: PropertyRecord[]
): PublicRouteMatch {
  const cleanPath = normalizePathname(rawPath);

  switch (cleanPath) {
    case '/':
      return { kind: 'home' };
    case '/about-us':
      return { kind: 'about' };
    case '/apartments':
      return { kind: 'apartments' };
    case '/rooms':
      return { kind: 'rooms' };
    case '/gallery':
      return { kind: 'gallery' };
    case '/special-offers':
      return { kind: 'offers' };
    case '/contact-us':
      return { kind: 'contact' };
    case '/terms-of-service':
      return { kind: 'terms' };
    case '/online-booking':
      return { kind: 'booking' };
    case '/booking-confirmation':
      return { kind: 'booking_confirmation' };
    default: {
      if (cleanPath.startsWith('/properties/')) {
        const slug = cleanPath.slice('/properties/'.length).toLowerCase();
        const property = properties.find((p) => p.slug === slug && p.isActive);
        if (property) {
          return { kind: 'property_detail', property };
        }
      }
      return { kind: 'not_found' };
    }
  }
}

export interface PageSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  robots: string;
  statusCode: 200 | 404;
  breadcrumbs: Array<{ name: string; path: string }>;
}

function toAbsoluteUrl(origin: string, pathOrUrl: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${cleanOrigin}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function buildPageSeoMetadata(params: {
  routeMatch: PublicRouteMatch;
  cleanPath: string;
  cmsConfig: CmsSiteConfig;
  isPortalView?: boolean;
  origin?: string;
}): PageSeoMetadata {
  const {
    routeMatch,
    cleanPath,
    cmsConfig,
    isPortalView = false,
    origin = CANONICAL_SITE_ORIGIN,
  } = params;

  const base = origin.replace(/\/+$/, '');
  const defaultOgImage = toAbsoluteUrl(base, cmsConfig.heroBannerImage || '/assets/images/hero-exterior-rawalpindi.jpg');

  if (isPortalView) {
    return {
      title: `Management Portal | ${cmsConfig.siteName}`,
      description: 'Private management portal for authorized Prime Executive Residency staff.',
      canonicalUrl: `${base}${cleanPath}`,
      ogTitle: `Management Portal | ${cmsConfig.siteName}`,
      ogDescription: 'Authorized staff portal.',
      ogImage: defaultOgImage,
      robots: 'noindex, nofollow',
      statusCode: 200,
      breadcrumbs: [],
    };
  }

  if (routeMatch.kind === 'not_found') {
    return {
      title: `Page Not Found (404) | ${cmsConfig.siteName}`,
      description: 'The requested Prime Executive Residency page could not be found.',
      canonicalUrl: `${base}${cleanPath}`,
      ogTitle: `Page Not Found | ${cmsConfig.siteName}`,
      ogDescription: 'Explore apartments, private rooms, and online booking in Rawalpindi.',
      ogImage: defaultOgImage,
      robots: 'noindex, nofollow',
      statusCode: 404,
      breadcrumbs: [{ name: 'Home', path: '/' }],
    };
  }

  if (routeMatch.kind === 'property_detail') {
    const p = routeMatch.property;
    const categoryPath = p.category === 'single_room' ? '/rooms' : '/apartments';
    const categoryLabel = p.category === 'single_room' ? 'Rooms' : 'Apartments';
    return {
      title: p.seoTitle?.trim() || `${p.name} — ${p.floorLabel} | ${cmsConfig.siteName} Rawalpindi`,
      description: p.seoDescription?.trim() || p.summary,
      canonicalUrl: `${base}/properties/${p.slug}`,
      ogTitle: `${p.name} | ${cmsConfig.siteName}`,
      ogDescription: p.summary,
      ogImage: toAbsoluteUrl(base, p.heroImage),
      robots: cmsConfig.seo.globalNoIndex ? 'noindex, nofollow' : 'index, follow',
      statusCode: 200,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: categoryLabel, path: categoryPath },
        { name: p.name, path: `/properties/${p.slug}` },
      ],
    };
  }

  if (routeMatch.kind === 'booking_confirmation') {
    return {
      title: `Booking Confirmation | ${cmsConfig.siteName}`,
      description: 'Your Prime Executive Residency booking reference and check-in summary.',
      canonicalUrl: `${base}/booking-confirmation`,
      ogTitle: `Booking Confirmation | ${cmsConfig.siteName}`,
      ogDescription: 'Booking reference and payment instructions.',
      ogImage: defaultOgImage,
      robots: 'noindex, nofollow',
      statusCode: 200,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Online Booking', path: '/online-booking' },
      ],
    };
  }

  const configuredPage = cmsConfig.seo.pages.find(
    (p) => normalizePathname(p.routePath) === cleanPath
  );

  const defaults: Record<Exclude<PublicRouteMatch['kind'], 'property_detail' | 'not_found' | 'booking_confirmation'>, { title: string; desc: string; label: string }> = {
    home: {
      title: 'Prime Executive Residency — Executive Apartments & Rooms in Rawalpindi',
      desc: 'Executive furnished apartments, segregated male & female residency suites, and private single rooms at Commercial Market Satellite Town, Rawalpindi.',
      label: 'Home',
    },
    about: {
      title: 'About Us & Facilities | Prime Executive Residency Rawalpindi',
      desc: 'Learn about Prime Executive Residency in Satellite Town, Rawalpindi: 24/7 backup power, fiber Wi-Fi, wing security, and hospitality standards.',
      label: 'About Us',
    },
    apartments: {
      title: 'Furnished & Shared Apartments in Rawalpindi | Prime Executive Residency',
      desc: 'Browse furnished executive apartments (daily, weekly, monthly) and managed female/male residency apartments in Satellite Town, Rawalpindi.',
      label: 'Apartments',
    },
    rooms: {
      title: 'Private Single Executive Rooms | Prime Executive Residency Rawalpindi',
      desc: 'Quiet private single rooms (Room 804 & Room 999) with attached bathrooms, executive work desks, and flexible daily, weekly, or monthly rates.',
      label: 'Rooms',
    },
    gallery: {
      title: 'Property Photo Gallery | Prime Executive Residency',
      desc: 'Explore photos of furnished apartments, shared residency wings, private attached-bath rooms, and executive lounges in Rawalpindi.',
      label: 'Gallery',
    },
    offers: {
      title: 'Seasonal & Special Offers | Prime Executive Residency',
      desc: 'View verified active seasonal promotions and discounted executive stay packages at Prime Executive Residency.',
      label: 'Special Offers',
    },
    contact: {
      title: 'Contact Reservations Desk | Prime Executive Residency Rawalpindi',
      desc: 'Call or WhatsApp 03077861687, email info@primeexecutiveresidency.com, or visit Commercial Market Satellite Town, Rawalpindi.',
      label: 'Contact Us',
    },
    terms: {
      title: 'Terms of Service & Residency Policies | Prime Executive Residency',
      desc: 'Review booking approval rules, CNIC verification, wing guidelines, and security deposit refund policy at Prime Executive Residency.',
      label: 'Terms of Service',
    },
    booking: {
      title: 'Online Booking & Live Availability | Prime Executive Residency',
      desc: 'Check real-time property availability and submit your reservation online with transparent PKR pricing and zero guest account friction.',
      label: 'Online Booking',
    },
  };

  const fallback = defaults[routeMatch.kind];
  const title = configuredPage?.title?.trim() || fallback.title;
  const description = configuredPage?.metaDescription?.trim() || fallback.desc;
  const noIndex = Boolean(cmsConfig.seo.globalNoIndex || configuredPage?.noIndex);

  return {
    title,
    description,
    canonicalUrl: `${base}${cleanPath === '/' ? '/' : cleanPath}`,
    ogTitle: configuredPage?.ogTitle?.trim() || title,
    ogDescription: configuredPage?.ogDescription?.trim() || description,
    ogImage: configuredPage?.ogImage ? toAbsoluteUrl(base, configuredPage.ogImage) : defaultOgImage,
    robots: noIndex ? 'noindex, nofollow' : 'index, follow',
    statusCode: 200,
    breadcrumbs:
      cleanPath === '/'
        ? [{ name: 'Home', path: '/' }]
        : [
            { name: 'Home', path: '/' },
            { name: fallback.label, path: cleanPath },
          ],
  };
}

export function buildStructuredDataGraph(params: {
  cmsConfig: CmsSiteConfig;
  meta: PageSeoMetadata;
  routeMatch: PublicRouteMatch;
  publishedReviews: GuestReviewRecord[];
  activeOffers: SeasonalOfferRecord[];
  origin?: string;
}): Record<string, unknown> {
  const {
    cmsConfig,
    meta,
    routeMatch,
    publishedReviews,
    activeOffers,
    origin = CANONICAL_SITE_ORIGIN,
  } = params;

  const base = origin.replace(/\/+$/, '');
  const graph: Array<Record<string, unknown>> = [];

  const lodgingBusiness: Record<string, unknown> = {
    '@type': 'LodgingBusiness',
    '@id': `${base}/#lodging`,
    name: cmsConfig.siteName,
    slogan: cmsConfig.tagline,
    url: base,
    logo: toAbsoluteUrl(base, cmsConfig.officialLogoPath),
    image: toAbsoluteUrl(base, cmsConfig.heroBannerImage),
    telephone: cmsConfig.contactPhone,
    email: cmsConfig.contactEmail,
    priceRange: 'PKR 4,000 - PKR 115,000',
    address: {
      '@type': 'PostalAddress',
      streetAddress: cmsConfig.addressLine,
      addressLocality: 'Rawalpindi',
      addressRegion: 'Punjab',
      addressCountry: 'PK',
    },
  };

  if (publishedReviews.length > 0) {
    const avg =
      publishedReviews.reduce((sum, r) => sum + r.rating, 0) / publishedReviews.length;
    lodgingBusiness.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(avg.toFixed(2)),
      reviewCount: publishedReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
    lodgingBusiness.review = publishedReviews.slice(0, 6).map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.guestName },
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      reviewBody: r.reviewText,
      datePublished: r.reviewDate,
    }));
  }

  graph.push(lodgingBusiness);
  graph.push({
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: cmsConfig.siteName,
    url: base,
    publisher: { '@id': `${base}/#lodging` },
  });

  if (meta.breadcrumbs.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: meta.breadcrumbs.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.name,
        item: `${base}${b.path === '/' ? '/' : b.path}`,
      })),
    });
  }

  if (routeMatch.kind === 'offers' && activeOffers.length > 0) {
    for (const offer of activeOffers) {
      graph.push({
        '@type': 'Offer',
        name: offer.title,
        description: offer.description,
        validFrom: offer.startDate,
        validThrough: offer.expiryDate,
        priceCurrency: 'PKR',
        ...(offer.promoPricePkr ? { price: offer.promoPricePkr } : {}),
        offeredBy: { '@id': `${base}/#lodging` },
      });
    }
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function setOrCreateMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applyClientSeoHead(
  meta: PageSeoMetadata,
  structuredData: Record<string, unknown>
): void {
  if (typeof document === 'undefined') return;
  document.title = meta.title;
  setOrCreateMeta('name', 'description', meta.description);
  setOrCreateMeta('name', 'robots', meta.robots);
  setOrCreateMeta('property', 'og:title', meta.ogTitle);
  setOrCreateMeta('property', 'og:description', meta.ogDescription);
  setOrCreateMeta('property', 'og:url', meta.canonicalUrl);
  setOrCreateMeta('property', 'og:image', meta.ogImage);
  setOrCreateMeta('name', 'twitter:title', meta.ogTitle);
  setOrCreateMeta('name', 'twitter:description', meta.ogDescription);
  setOrCreateMeta('name', 'twitter:image', meta.ogImage);

  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', meta.canonicalUrl);

  let ld = document.getElementById('per-structured-data');
  if (!ld) {
    ld = document.createElement('script');
    ld.setAttribute('type', 'application/ld+json');
    ld.id = 'per-structured-data';
    document.head.appendChild(ld);
  }
  ld.textContent = JSON.stringify(structuredData);
}
