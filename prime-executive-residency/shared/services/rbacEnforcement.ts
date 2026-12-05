import type {
  CmsSiteConfig,
  CmsThemeConfig,
  PermissionKey,
  RoleDefinition,
  StaffUser,
} from '../types';

const RESERVED_PUBLIC_SLUGS = new Set([
  '/',
  '/about',
  '/about-us',
  '/apartments',
  '/rooms',
  '/offers',
  '/special-offers',
  '/gallery',
  '/booking',
  '/online-booking',
  '/booking-confirmation',
  '/contact',
  '/contact-us',
  '/terms',
  '/terms-of-service',
  '/facilities',
  '/properties',
  '/property',
  '/desktop',
  '/portal',
]);

export function getActorEffectivePermissions(
  user: StaffUser | undefined,
  roles: RoleDefinition[]
): PermissionKey[] {
  if (!user || !user.isActive) {
    return [];
  }

  if (user.isSuperAdmin || user.roles.includes('super_admin')) {
    const all = new Set<PermissionKey>();
    for (const r of roles) {
      for (const p of r.permissions) {
        all.add(p);
      }
    }
    return Array.from(all);
  }

  const perms = new Set<PermissionKey>();
  for (const roleSlug of user.roles) {
    const def = roles.find((r) => r.slug === roleSlug);
    if (def) {
      for (const p of def.permissions) {
        perms.add(p);
      }
    }
  }
  for (const direct of user.directPermissions) {
    perms.add(direct);
  }
  return Array.from(perms);
}

export function userHasPermission(
  user: StaffUser | undefined,
  roles: RoleDefinition[],
  permission: PermissionKey
): boolean {
  if (!user || !user.isActive) return false;
  return getActorEffectivePermissions(user, roles).includes(permission);
}

export function countActiveSuperAdmins(users: StaffUser[]): number {
  return users.filter(
    (u) => u.isActive && (u.isSuperAdmin || u.roles.includes('super_admin'))
  ).length;
}

export function assertNotLastSuperAdminRemoval(
  users: StaffUser[],
  targetUserId: number,
  action: 'delete' | 'deactivate' | 'remove_super_admin'
): { ok: true } | { ok: false; message: string } {
  const target = users.find((u) => u.id === targetUserId);
  if (!target) {
    return { ok: false, message: 'Staff account not found.' };
  }

  const targetIsActiveSuper =
    target.isActive && (target.isSuperAdmin || target.roles.includes('super_admin'));

  if (!targetIsActiveSuper) {
    return { ok: true };
  }

  const activeSuperCount = countActiveSuperAdmins(users);
  if (activeSuperCount <= 1) {
    if (action === 'delete') {
      return {
        ok: false,
        message: 'Cannot delete the last active Super Administrator account.',
      };
    }
    if (action === 'deactivate') {
      return {
        ok: false,
        message: 'Cannot deactivate the last active Super Administrator account.',
      };
    }
    return {
      ok: false,
      message: 'Cannot remove Super Administrator privileges from the last active Super Admin.',
    };
  }

  return { ok: true };
}

export function sanitizePortalSlug(rawSlug: string): {
  ok: true;
  slug: string;
} | {
  ok: false;
  message: string;
} {
  const cleaned = rawSlug
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');

  if (!cleaned || cleaned.length < 6 || cleaned.length > 60) {
    return {
      ok: false,
      message: 'Portal URL slug must be between 6 and 60 characters.',
    };
  }

  if (!/^[a-z0-9-]+$/.test(cleaned)) {
    return {
      ok: false,
      message: 'Portal URL slug may only contain lowercase letters, numbers, and hyphens.',
    };
  }

  const normalized = `/${cleaned}`;
  if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
    return {
      ok: false,
      message: 'Portal URL slug cannot use a public website or reserved route.',
    };
  }

  return { ok: true, slug: normalized };
}

export function sanitizeRedirectPath(
  fromPath: string,
  toPath: string
): { ok: true; fromPath: string; toPath: string } | { ok: false; message: string } {
  const cleanFrom = (fromPath.trim().startsWith('/') ? fromPath.trim() : `/${fromPath.trim()}`).replace(/\/+$/, '') || '/';
  const cleanTo = (toPath.trim().startsWith('/') ? toPath.trim() : `/${toPath.trim()}`).replace(/\/+$/, '') || '/';

  if (
    fromPath.includes('://') ||
    toPath.includes('://') ||
    cleanFrom.startsWith('//') ||
    cleanTo.startsWith('//') ||
    /javascript:|data:/i.test(fromPath + toPath)
  ) {
    return {
      ok: false,
      message: 'Redirects must only reference internal website paths starting with /.',
    };
  }

  if (cleanFrom === '/' || cleanFrom === cleanTo) {
    return {
      ok: false,
      message: 'Source path cannot be root (/) or identical to destination path.',
    };
  }

  return { ok: true, fromPath: cleanFrom, toPath: cleanTo };
}

export function filterPublicNavLinks<T extends { path: string }>(
  items: T[],
  portalRouteSlug: string
): T[] {
  const normalizedPortal = portalRouteSlug.trim().toLowerCase();
  return items.filter((item) => {
    const p = item.path.trim().toLowerCase();
    return (
      p !== '/facilities' &&
      p !== '/portal' &&
      p !== '/desktop' &&
      p !== normalizedPortal &&
      !p.includes('management')
    );
  });
}

export function isValidMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:video/')
  );
}

export function computeThemeCssVars(theme: CmsThemeConfig): Record<string, string> {
  const radiusMap: Record<CmsThemeConfig['borderRadius'], string> = {
    none: '0px',
    sm: '4px',
    md: '8px',
    lg: '14px',
    xl: '22px',
  };

  const spacingMap: Record<CmsThemeConfig['sectionSpacing'], string> = {
    compact: '2.5rem',
    comfortable: '4rem',
    spacious: '5.5rem',
  };

  const scaleFactorMap: Record<CmsThemeConfig['headingScale'], string> = {
    compact: '0.9',
    standard: '1',
    editorial: '1.14',
  };

  return {
    '--per-primary': theme.primaryColor,
    '--per-secondary': theme.secondaryColor,
    '--per-accent': theme.accentColor,
    '--per-bg': theme.backgroundColor,
    '--per-surface': theme.surfaceColor,
    '--per-text': theme.textColor,
    '--per-muted': theme.mutedTextColor,
    '--per-btn-bg': theme.buttonBgColor,
    '--per-btn-text': theme.buttonTextColor,
    '--per-header-bg': theme.headerBgColor,
    '--per-header-text': theme.headerTextColor,
    '--per-footer-bg': theme.footerBgColor,
    '--per-footer-text': theme.footerTextColor,
    '--per-font-display': `"${theme.headingFont}", Georgia, serif`,
    '--per-font-body': `"${theme.bodyFont}", system-ui, sans-serif`,
    '--per-heading-weight': theme.headingWeight,
    '--per-heading-scale': scaleFactorMap[theme.headingScale],
    '--per-body-size': `${theme.bodySizePx}px`,
    '--per-radius': radiusMap[theme.borderRadius],
    '--per-section-py': spacingMap[theme.sectionSpacing],
  };
}

export function buildSitemapXml(
  cmsConfig: CmsSiteConfig,
  origin = 'https://primeexecutiveresidency.com',
  propertySlugs: string[] = []
): string {
  const baseUrl = origin.replace(/\/+$/, '');
  const visiblePages = cmsConfig.seo.pages.filter((p) => !p.noIndex && !cmsConfig.seo.globalNoIndex);
  const pageEntries = visiblePages.map(
    (page) =>
      `  <url>\n    <loc>${baseUrl}${page.routePath === '/' ? '' : page.routePath}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`
  );
  const propEntries = cmsConfig.seo.globalNoIndex
    ? []
    : propertySlugs.map(
        (slug) =>
          `  <url>\n    <loc>${baseUrl}/properties/${slug}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`
      );

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...pageEntries, ...propEntries].join('\n')}\n</urlset>`;
}
