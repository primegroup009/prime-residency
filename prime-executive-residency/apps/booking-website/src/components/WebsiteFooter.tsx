import React from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import type { CmsSiteConfig, CmsThemeConfig } from '../../../../shared/types';
import { filterPublicNavLinks } from '../../../../shared/services/rbacEnforcement';

interface WebsiteFooterProps {
  cmsConfig: CmsSiteConfig;
  theme: CmsThemeConfig;
  portalRouteSlug: string;
  onNavigate: (path: string) => void;
}

export const WebsiteFooter: React.FC<WebsiteFooterProps> = ({
  cmsConfig,
  theme,
  portalRouteSlug,
  onNavigate,
}) => {
  const handleLink = (e: React.MouseEvent, path: string) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  const publicLinks = filterPublicNavLinks(cmsConfig.footerLinks, portalRouteSlug).filter(
    (item) => item.visible
  );
  const splitIndex = Math.ceil(publicLinks.length / 2);
  const colOneLinks = publicLinks.slice(0, splitIndex);
  const colTwoLinks = publicLinks.slice(splitIndex);

  return (
    <footer
      style={{
        backgroundColor: theme.footerBgColor,
        color: theme.footerTextColor,
      }}
      className="border-t border-black/10"
    >
      <div className="mx-auto max-w-7xl px-6 py-14">
        <div
          className={`grid grid-cols-1 gap-10 ${
            theme.footerLayout === 'minimal' ? 'md:grid-cols-2' : 'md:grid-cols-12'
          }`}
        >
          <div className={theme.footerLayout === 'minimal' ? 'space-y-4' : 'md:col-span-5 space-y-4'}>
            <div className="inline-flex items-center gap-4 rounded-lg bg-white p-1.5">
              <img
                src={cmsConfig.officialLogoPath}
                alt="Prime Executive Residency Official Logo"
                className="h-14 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
              <div>
                <p
                  className="text-base font-bold tracking-wide text-[#14171F]"
                  style={{ fontFamily: 'var(--per-font-display)' }}
                >
                  {cmsConfig.siteName}
                </p>
                <p className="text-xs font-medium text-[#7C5A18]">{cmsConfig.tagline}</p>
              </div>
            </div>

            <div className="space-y-2 text-sm tabular-nums">
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: theme.accentColor }} />
                <span>
                  {cmsConfig.addressLine}, {cmsConfig.cityCountry}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0" style={{ color: theme.accentColor }} />
                <a
                  href={`tel:${cmsConfig.contactPhone}`}
                  className="font-medium hover:underline"
                  style={{ color: theme.primaryColor }}
                >
                  {cmsConfig.contactPhone}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0" style={{ color: theme.accentColor }} />
                <a
                  href={`mailto:${cmsConfig.contactEmail}`}
                  className="hover:underline"
                  style={{ color: theme.primaryColor }}
                >
                  {cmsConfig.contactEmail}
                </a>
              </p>
            </div>
          </div>

          {theme.footerLayout === 'minimal' ? (
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm items-start">
              {publicLinks.map((link) => (
                <a
                  key={link.path}
                  href={link.path}
                  onClick={(e) => handleLink(e, link.path)}
                  className="hover:underline"
                >
                  {link.label}
                </a>
              ))}
            </div>
          ) : (
            <>
              <div className="md:col-span-3 space-y-3">
                <h3 className="text-sm font-semibold" style={{ color: theme.primaryColor }}>
                  Residences &amp; Offers
                </h3>
                <ul className="space-y-2 text-sm">
                  {colOneLinks.map((link) => (
                    <li key={link.path}>
                      <a
                        href={link.path}
                        onClick={(e) => handleLink(e, link.path)}
                        className="hover:underline"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="md:col-span-4 space-y-3">
                <h3 className="text-sm font-semibold" style={{ color: theme.primaryColor }}>
                  Guest Information &amp; Booking
                </h3>
                <ul className="space-y-2 text-sm">
                  {colTwoLinks.map((link) => (
                    <li key={link.path}>
                      <a
                        href={link.path}
                        onClick={(e) => handleLink(e, link.path)}
                        className="hover:underline"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-black/10 pt-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 {cmsConfig.siteName}. All rights reserved.</p>
          <div className="flex items-center gap-5">
            {cmsConfig.socialLinks.map((soc) => (
              <a
                key={soc.platform}
                href={soc.url}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                {soc.platform}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};
