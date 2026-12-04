/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { BookingWebsiteApp } from '../prime-executive-residency/apps/booking-website/src/BookingWebsiteApp';
import { ManagementPortalApp } from '../prime-executive-residency/apps/management-portal/src/ManagementPortalApp';
import type { PublicBookingRequestPayload } from '../prime-executive-residency/shared/types';
import {
  authenticateStaffLogin,
  claimSuperAdminPassword,
  isSessionActiveForActor,
  loadEcosystemState,
  logoutSessionInState,
  saveEcosystemState,
  submitPublicBookingInState,
  type ResidencyEcosystemState,
} from '../prime-executive-residency/shared/services/residencyStore';

function readHashRoute(): string {
  if (typeof window === 'undefined') return '/';
  const raw = window.location.hash.replace(/^#/, '').split('?')[0];
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return normalized.length > 1 ? normalized.replace(/\/+$/, '') : '/';
}

function setMetaContent(selector: string, content: string): void {
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el && content) {
    el.content = content;
  }
}

export default function App() {
  const [ecosystemState, setEcosystemState] = useState<ResidencyEcosystemState>(() =>
    loadEcosystemState()
  );
  const [route, setRoute] = useState<string>(() => readHashRoute());

  // Session authentication kept strictly in React JS memory (never localStorage/sessionStorage)
  const [authenticatedEmail, setAuthenticatedEmail] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  useEffect(() => {
    saveEcosystemState(ecosystemState);
  }, [ecosystemState]);

  useEffect(() => {
    const onHashChange = () => setRoute(readHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const portalSlug = ecosystemState.systemSettings.portalRouteSlug.toLowerCase();
  const isPortalRoute = route.toLowerCase() === portalSlug;

  // Apply CMS-configured internal redirects on public website routes
  useEffect(() => {
    if (isPortalRoute) return;
    const match = ecosystemState.cmsConfig.seo.redirects.find(
      (r) => r.fromPath.toLowerCase() === route.toLowerCase()
    );
    if (match && match.toPath !== route) {
      window.location.hash = `#${match.toPath}`;
      setRoute(match.toPath);
    }
  }, [route, isPortalRoute, ecosystemState.cmsConfig.seo.redirects]);

  // Verify active session expiry & revocation
  const sessionValid = isSessionActiveForActor(
    ecosystemState,
    authenticatedEmail,
    activeSessionId
  );

  // Sync dynamic document title, SEO meta tags, favicon, robots, and Schema.org JSON-LD
  useEffect(() => {
    if (isPortalRoute) {
      document.title = `Management Portal — ${ecosystemState.cmsConfig.siteName}`;
      setMetaContent('meta[name="robots"]', 'noindex, nofollow');
      return;
    }

    const seo = ecosystemState.cmsConfig.seo;
    const pageMeta =
      seo.pages.find((p) => p.routePath === route) ??
      seo.pages.find((p) => p.routePath === '/');

    const title = pageMeta?.title || `${ecosystemState.cmsConfig.siteName} — ${ecosystemState.cmsConfig.tagline}`;
    const desc = pageMeta?.metaDescription || ecosystemState.cmsConfig.heroSubtitle;
    const robots = seo.globalNoIndex || pageMeta?.noIndex ? 'noindex, nofollow' : 'index, follow';

    document.title = title;
    setMetaContent('meta[name="description"]', desc);
    setMetaContent('meta[name="robots"]', robots);
    setMetaContent('meta[property="og:title"]', pageMeta?.ogTitle || title);
    setMetaContent('meta[property="og:description"]', pageMeta?.ogDescription || desc);
    if (pageMeta?.ogImage) {
      setMetaContent('meta[property="og:image"]', pageMeta.ogImage);
    }

    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink && ecosystemState.cmsConfig.faviconPath) {
      iconLink.href = ecosystemState.cmsConfig.faviconPath;
    }

    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical && pageMeta?.canonicalUrl) {
      canonical.href = `${window.location.origin}/#${pageMeta.canonicalUrl}`;
    }

    const ldEl = document.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
    if (ldEl) {
      ldEl.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'LodgingBusiness',
        name: ecosystemState.cmsConfig.siteName,
        slogan: ecosystemState.cmsConfig.tagline,
        telephone: ecosystemState.cmsConfig.contactPhone,
        email: ecosystemState.cmsConfig.contactEmail,
        address: {
          '@type': 'PostalAddress',
          streetAddress: ecosystemState.cmsConfig.addressLine,
          addressLocality: 'Rawalpindi',
          addressCountry: 'PK',
        },
      });
    }
  }, [route, isPortalRoute, ecosystemState.cmsConfig]);

  const navigate = (nextPath: string) => {
    const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    window.location.hash = `#${normalized}`;
    setRoute(normalized);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateBooking = (payload: PublicBookingRequestPayload) => {
    const res = submitPublicBookingInState(ecosystemState, payload);
    if (res.ok) {
      setEcosystemState(res.nextState);
      return { ok: true as const, booking: res.booking };
    }
    return { ok: false as const, errors: res.errors };
  };

  const handleClaimSuperAdmin = async (email: string, password: string) => {
    const res = await claimSuperAdminPassword(ecosystemState, email, password);
    if (res.ok) {
      setEcosystemState(res.nextState);
      setAuthenticatedEmail(email.trim().toLowerCase());
      setActiveSessionId(res.sessionId);
      return { ok: true as const };
    }
    return { ok: false as const, message: res.message };
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await authenticateStaffLogin(ecosystemState, email, password);
    setEcosystemState(res.nextState);
    if (res.ok) {
      setAuthenticatedEmail(email.trim().toLowerCase());
      setActiveSessionId(res.sessionId);
      return { ok: true as const };
    }
    return { ok: false as const, message: res.message };
  };

  const handleLogout = () => {
    if (authenticatedEmail) {
      setEcosystemState((prev) => logoutSessionInState(prev, authenticatedEmail, activeSessionId));
    }
    setAuthenticatedEmail(null);
    setActiveSessionId(null);
  };

  if (isPortalRoute) {
    return (
      <ManagementPortalApp
        ecosystemState={ecosystemState}
        isAuthenticated={sessionValid}
        authenticatedEmail={sessionValid ? authenticatedEmail : null}
        onClaimSuperAdmin={handleClaimSuperAdmin}
        onLogin={handleLogin}
        onLogout={handleLogout}
        onUpdateState={(updater) => setEcosystemState((prev) => updater(prev))}
        onNavigate={navigate}
      />
    );
  }

  return (
    <BookingWebsiteApp
      ecosystemState={ecosystemState}
      activePath={route}
      onNavigate={navigate}
      onCreateBooking={handleCreateBooking}
    />
  );
}
