/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookingWebsiteApp } from '../prime-executive-residency/apps/booking-website/src/BookingWebsiteApp';
import { ManagementPortalApp } from '../prime-executive-residency/apps/management-portal/src/ManagementPortalApp';
import {
  DEFAULT_PORTAL_ROUTE_SLUG,
  INITIAL_CMS_CONFIG,
  INITIAL_PROPERTIES,
  INITIAL_THEME_CONFIG,
} from '../prime-executive-residency/shared/data/initialInventory';
import {
  ApiClientError,
  apiClient,
  type AuthenticatedStaffSession,
} from '../prime-executive-residency/shared/services/apiClient';
import type {
  CmsMediaItem,
  CmsRedirectRule,
  CmsSiteConfig,
  CmsThemeConfig,
  GuestReviewRecord,
  PropertyRecord,
  SeasonalOfferRecord,
} from '../prime-executive-residency/shared/types';
import { isOfferCurrentlyActive } from '../prime-executive-residency/shared/utilities/offers';
import {
  applyClientSeoHead,
  buildPageSeoMetadata,
  buildStructuredDataGraph,
  classifyPublicRoute,
  normalizePathname,
  resolveLegacyRedirect,
} from '../prime-executive-residency/shared/utilities/seo';

function readInitialPathname(): string {
  if (typeof window === 'undefined') return '/';
  if (window.location.hash && window.location.hash.startsWith('#/')) {
    const cleanFromHash = normalizePathname(window.location.hash);
    window.history.replaceState(null, '', cleanFromHash);
    return cleanFromHash;
  }
  return normalizePathname(window.location.pathname);
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => readInitialPathname());
  const [portalRouteSlug, setPortalRouteSlug] = useState<string>(DEFAULT_PORTAL_ROUTE_SLUG);
  const [isBackendPortalMatch, setIsBackendPortalMatch] = useState<boolean>(false);
  const [setupPending, setSetupPending] = useState<boolean>(false);
  const [backendOffline, setBackendOffline] = useState<boolean>(false);

  const [cmsConfig, setCmsConfig] = useState<CmsSiteConfig>(INITIAL_CMS_CONFIG);
  const [theme, setTheme] = useState<CmsThemeConfig>(INITIAL_THEME_CONFIG);
  const [properties, setProperties] = useState<PropertyRecord[]>(INITIAL_PROPERTIES);
  const [reviews, setReviews] = useState<GuestReviewRecord[]>([]);
  const [seasonalOffers, setSeasonalOffers] = useState<SeasonalOfferRecord[]>([]);
  const [dynamicRedirects, setDynamicRedirects] = useState<CmsRedirectRule[]>([]);

  const [staffSession, setStaffSession] = useState<AuthenticatedStaffSession | null>(null);
  const [sessionCheckedForRoute, setSessionCheckedForRoute] = useState<boolean>(false);

  const loadPublicData = useCallback(async () => {
    const [siteRes, propsRes, revsRes, offersRes] = await Promise.allSettled([
      apiClient.getPublicSite(),
      apiClient.getPublicProperties(),
      apiClient.getPublicReviews(),
      apiClient.getPublicOffers(),
    ]);

    let offlineDetected = false;

    if (siteRes.status === 'fulfilled') {
      const siteData = siteRes.value;
      if (siteData.siteConfig) {
        const mergedMedia: CmsMediaItem[] =
          siteData.media.length > 0 ? siteData.media : siteData.siteConfig.mediaLibrary ?? INITIAL_CMS_CONFIG.mediaLibrary;
        setCmsConfig({
          ...INITIAL_CMS_CONFIG,
          ...siteData.siteConfig,
          mediaLibrary: mergedMedia,
          seo: {
            ...INITIAL_CMS_CONFIG.seo,
            ...(siteData.siteConfig.seo ?? {}),
            redirects: siteData.redirects.length > 0 ? siteData.redirects : siteData.siteConfig.seo?.redirects ?? INITIAL_CMS_CONFIG.seo.redirects,
          },
        });
      } else if (siteData.media.length > 0 || siteData.redirects.length > 0) {
        setCmsConfig((prev) => ({
          ...prev,
          mediaLibrary: siteData.media.length > 0 ? siteData.media : prev.mediaLibrary,
          seo: {
            ...prev.seo,
            redirects: siteData.redirects.length > 0 ? siteData.redirects : prev.seo.redirects,
          },
        }));
      }
      if (siteData.theme) {
        setTheme(siteData.theme);
      }
      if (siteData.redirects.length > 0) {
        setDynamicRedirects(siteData.redirects);
      }
    } else if (siteRes.reason instanceof ApiClientError && siteRes.reason.isNetworkError) {
      offlineDetected = true;
    }

    if (propsRes.status === 'fulfilled' && propsRes.value.length > 0) {
      setProperties(propsRes.value);
    } else if (propsRes.status === 'rejected' && propsRes.reason instanceof ApiClientError && propsRes.reason.isNetworkError) {
      offlineDetected = true;
    }

    if (revsRes.status === 'fulfilled') {
      setReviews(revsRes.value);
    }

    if (offersRes.status === 'fulfilled') {
      setSeasonalOffers(offersRes.value);
    }

    setBackendOffline(offlineDetected);
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Verify whether the current URL is the hidden Management Portal route
  useEffect(() => {
    let cancelled = false;
    const clean = normalizePathname(pathname);

    (async () => {
      try {
        const entry = await apiClient.checkPortalEntry(clean);
        if (cancelled) return;
        setIsBackendPortalMatch(entry.isPortalRoute);
        setSetupPending(entry.setupPending);
        setBackendOffline(false);
        if (entry.isPortalRoute) {
          setPortalRouteSlug(clean);
        }
      } catch (err) {
        if (cancelled) return;
        const offline = err instanceof ApiClientError && err.isNetworkError;
        if (offline) {
          setBackendOffline(true);
        }
        setIsBackendPortalMatch(clean.toLowerCase() === portalRouteSlug.toLowerCase());
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, portalRouteSlug]);

  const isPortalView =
    isBackendPortalMatch ||
    normalizePathname(pathname).toLowerCase() === portalRouteSlug.toLowerCase();

  // Apply legacy and CMS-configured internal redirects on public website routes
  const legacyResolution = useMemo(
    () => (isPortalView ? { redirectTo: null, cleanPath: normalizePathname(pathname) } : resolveLegacyRedirect(pathname, dynamicRedirects)),
    [isPortalView, pathname, dynamicRedirects]
  );

  useEffect(() => {
    if (!isPortalView && legacyResolution.redirectTo && legacyResolution.redirectTo !== pathname) {
      window.history.replaceState(null, '', legacyResolution.redirectTo);
      setPathname(legacyResolution.redirectTo);
    }
  }, [isPortalView, legacyResolution.redirectTo, pathname]);

  // Restore existing authenticated PHP session cookie when visiting the portal route
  useEffect(() => {
    if (!isPortalView) {
      setSessionCheckedForRoute(false);
      return;
    }
    if (staffSession || sessionCheckedForRoute) return;

    let cancelled = false;
    (async () => {
      try {
        const me = await apiClient.getMe();
        if (cancelled) return;
        setStaffSession(me);
        if (me.securityPolicy?.portalRouteSlug) {
          setPortalRouteSlug(me.securityPolicy.portalRouteSlug);
        }
      } catch {
        // Unauthenticated or PHP backend offline in static Vite preview
      } finally {
        if (!cancelled) setSessionCheckedForRoute(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isPortalView, staffSession, sessionCheckedForRoute]);

  const activeCleanPath = legacyResolution.redirectTo ?? legacyResolution.cleanPath;

  const routeMatch = useMemo(
    () => classifyPublicRoute(activeCleanPath, properties),
    [activeCleanPath, properties]
  );

  const publishedReviews = useMemo(
    () => reviews.filter((r) => r.isApproved && r.isPublished),
    [reviews]
  );

  const activeOffers = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return seasonalOffers.filter((o) => isOfferCurrentlyActive(o, todayIso));
  }, [seasonalOffers]);

  // Sync dynamic SEO meta tags, canonical link, robots directive, favicon, and JSON-LD
  useEffect(() => {
    const origin =
      typeof window !== 'undefined' && window.location.hostname !== 'localhost'
        ? window.location.origin
        : undefined;

    const meta = buildPageSeoMetadata({
      routeMatch,
      cleanPath: activeCleanPath,
      cmsConfig,
      isPortalView,
      origin,
    });
    const structured = buildStructuredDataGraph({
      cmsConfig,
      meta,
      routeMatch,
      publishedReviews,
      activeOffers,
      origin,
    });
    applyClientSeoHead(meta, structured);

    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink && cmsConfig.faviconPath) {
      iconLink.href = cmsConfig.faviconPath;
    }
  }, [routeMatch, activeCleanPath, cmsConfig, isPortalView, publishedReviews, activeOffers]);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePathname(nextPath);
    if (typeof window !== 'undefined' && window.location.pathname !== normalized) {
      window.history.pushState(null, '', normalized);
    }
    setPathname(normalized);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await apiClient.logout();
    } catch {
      // Clear client session state even if network dropped
    }
    setStaffSession(null);
  }, []);

  if (isPortalView) {
    return (
      <ManagementPortalApp
        portalRouteSlug={portalRouteSlug}
        setupPending={setupPending}
        backendOffline={backendOffline}
        session={staffSession}
        officialLogoPath={cmsConfig.officialLogoPath}
        onSessionEstablished={(nextSession) => {
          setStaffSession(nextSession);
          setSetupPending(false);
          if (nextSession.securityPolicy?.portalRouteSlug) {
            setPortalRouteSlug(nextSession.securityPolicy.portalRouteSlug);
          }
        }}
        onLogout={handleLogout}
        onNavigate={navigate}
        onPublicDataChanged={loadPublicData}
        onPortalSlugChanged={(nextSlug) => {
          setPortalRouteSlug(nextSlug);
          navigate(nextSlug);
        }}
      />
    );
  }

  return (
    <BookingWebsiteApp
      cmsConfig={cmsConfig}
      theme={theme}
      properties={properties}
      reviews={reviews}
      seasonalOffers={seasonalOffers}
      portalRouteSlug={portalRouteSlug}
      activePath={activeCleanPath}
      routeMatch={routeMatch}
      onNavigate={navigate}
    />
  );
}
