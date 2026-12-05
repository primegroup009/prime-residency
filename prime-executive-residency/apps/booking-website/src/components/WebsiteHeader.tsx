import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { CmsSiteConfig, CmsThemeConfig } from '../../../../shared/types';
import { filterPublicNavLinks } from '../../../../shared/services/rbacEnforcement';

export type PublicRoutePath =
  | '/'
  | '/about-us'
  | '/apartments'
  | '/rooms'
  | '/special-offers'
  | '/gallery'
  | '/online-booking'
  | '/booking-confirmation'
  | '/contact-us'
  | '/terms-of-service'
  | `/properties/${string}`;

interface WebsiteHeaderProps {
  cmsConfig: CmsSiteConfig;
  theme: CmsThemeConfig;
  portalRouteSlug: string;
  activePath: string;
  onNavigate: (path: string) => void;
}

export const WebsiteHeader: React.FC<WebsiteHeaderProps> = ({
  cmsConfig,
  theme,
  portalRouteSlug,
  activePath,
  onNavigate,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navLinks = filterPublicNavLinks(cmsConfig.headerNav, portalRouteSlug).filter(
    (item) => item.visible
  );

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <header
      style={{
        backgroundColor: theme.headerBgColor,
        color: theme.headerTextColor,
      }}
      className="sticky top-0 z-40 border-b border-black/10 backdrop-blur-sm"
    >
      <div
        className={`mx-auto flex max-w-7xl px-3 py-2.5 sm:px-6 ${
          theme.headerLayout === 'centered'
            ? 'flex-col items-center gap-3 md:flex-row md:justify-between'
            : 'items-center justify-between gap-2 sm:gap-3 xl:gap-6'
        }`}
      >
        {/* Official PER Logo + Brand Name + Tagline directly beneath */}
        <a
          href="/"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              handleNav('/');
            }
          }}
          className="flex min-w-0 items-center gap-2 sm:gap-3 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-white p-0.5">
            <img
              src={cmsConfig.officialLogoPath}
              alt="Prime Executive Residency Official Logo"
              className="h-9 sm:h-12 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span
              className="whitespace-nowrap text-[11px] sm:text-base font-bold tracking-tight sm:tracking-wide"
              style={{
                fontFamily: 'var(--per-font-display)',
                color: theme.headerTextColor,
              }}
            >
              {cmsConfig.siteName}
            </span>
            <span
              className="whitespace-nowrap text-[10px] sm:text-xs font-medium"
              style={{ color: theme.accentColor }}
            >
              {cmsConfig.tagline}
            </span>
          </span>
        </a>

        {/* Public-Only CMS Navigation */}
        <nav aria-label="Primary" className="hidden xl:flex items-center gap-5">
          {navLinks.map((item) => {
            const isActive = activePath === item.path;
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNav(item.path);
                  }
                }}
                style={{
                  borderBottomColor: isActive ? theme.accentColor : 'transparent',
                  color: isActive ? theme.headerTextColor : theme.mutedTextColor,
                }}
                className="whitespace-nowrap shrink-0 text-[13px] font-medium transition-colors pb-0.5 border-b-2 hover:opacity-100"
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('/online-booking')}
            style={{
              backgroundColor:
                theme.buttonStyle === 'outline' ? 'transparent' : theme.buttonBgColor,
              color:
                theme.buttonStyle === 'outline' ? theme.headerTextColor : theme.buttonTextColor,
              border:
                theme.buttonStyle === 'outline' ? `1px solid ${theme.buttonBgColor}` : 'none',
              borderRadius: 'var(--per-radius)',
            }}
            className="whitespace-nowrap shrink-0 px-2.5 py-2 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium transition-opacity hover:opacity-90"
          >
            Book Now
          </button>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-black/15 xl:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          style={{ backgroundColor: theme.headerBgColor, color: theme.headerTextColor }}
          className="border-t border-black/10 px-6 py-4 xl:hidden"
        >
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {navLinks.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNav(item.path);
                  }
                }}
                className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium hover:bg-black/5"
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
};
