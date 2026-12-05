import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CMS_CONFIG, INITIAL_ROLES, INITIAL_THEME_CONFIG } from '../data/initialInventory';
import type { StaffUser } from '../types';
import { validateEmail, validatePasswordStrength } from '../validation/validators';
import {
  assertNotLastSuperAdminRemoval,
  buildSitemapXml,
  computeThemeCssVars,
  filterPublicNavLinks,
  getActorEffectivePermissions,
  sanitizePortalSlug,
  sanitizeRedirectPath,
  userHasPermission,
} from './rbacEnforcement';

const baseUsers: StaffUser[] = [
  {
    id: 1,
    email: 'immrmujeeb@gmail.com',
    fullName: 'Primary Super Admin',
    isSuperAdmin: true,
    isActive: true,
    mustChangePassword: false,
    passwordInitialized: true,
    roles: ['super_admin'],
    directPermissions: [],
    effectivePermissions: INITIAL_ROLES[0].permissions,
    lastLoginAt: null,
  },
  {
    id: 2,
    email: 'cms.editor@primeexecutiveresidency.com',
    fullName: 'CMS Staff Editor',
    isSuperAdmin: false,
    isActive: true,
    mustChangePassword: false,
    passwordInitialized: true,
    roles: ['cms_publisher'],
    directPermissions: ['audit.view'],
    effectivePermissions: [],
    lastLoginAt: null,
  },
];

describe('RBAC and Portal Security Enforcement', () => {
  it('blocks deleting, deactivating, or demoting the last active Super Admin', () => {
    const delCheck = assertNotLastSuperAdminRemoval(baseUsers, 1, 'delete');
    assert.equal(delCheck.ok, false);

    const deactCheck = assertNotLastSuperAdminRemoval(baseUsers, 1, 'deactivate');
    assert.equal(deactCheck.ok, false);

    const demoteCheck = assertNotLastSuperAdminRemoval(baseUsers, 1, 'remove_super_admin');
    assert.equal(demoteCheck.ok, false);

    const twoSupers: StaffUser[] = [
      ...baseUsers,
      {
        ...baseUsers[0],
        id: 3,
        email: 'backup.super@primeexecutiveresidency.com',
      },
    ];
    assert.equal(assertNotLastSuperAdminRemoval(twoSupers, 1, 'delete').ok, true);
  });

  it('computes role + direct permissions accurately and blocks restricted staff from finance/users', () => {
    const cmsStaff = baseUsers[1];
    const perms = getActorEffectivePermissions(cmsStaff, INITIAL_ROLES);
    assert.ok(perms.includes('cms.edit'));
    assert.ok(perms.includes('theme.manage'));
    assert.ok(perms.includes('audit.view'));
    assert.equal(userHasPermission(cmsStaff, INITIAL_ROLES, 'finance.approve_refunds'), false);
    assert.equal(userHasPermission(cmsStaff, INITIAL_ROLES, 'users.manage'), false);
    assert.equal(userHasPermission(cmsStaff, INITIAL_ROLES, 'settings.manage'), false);
  });

  it('grants all permissions to active Super Admin and denies all to inactive staff', () => {
    const superPerms = getActorEffectivePermissions(baseUsers[0], INITIAL_ROLES);
    assert.ok(superPerms.includes('users.manage'));
    assert.ok(superPerms.includes('finance.approve_refunds'));
    assert.ok(superPerms.includes('settings.manage'));

    const inactiveStaff: StaffUser = { ...baseUsers[1], isActive: false };
    assert.deepEqual(getActorEffectivePermissions(inactiveStaff, INITIAL_ROLES), []);
    assert.equal(userHasPermission(inactiveStaff, INITIAL_ROLES, 'cms.edit'), false);
  });

  it('sanitizes portal slugs and blocks public or reserved route names', () => {
    assert.deepEqual(sanitizePortalSlug('per-staff-console-2026'), {
      ok: true,
      slug: '/per-staff-console-2026',
    });
    assert.equal(sanitizePortalSlug('/about-us').ok, false);
    assert.equal(sanitizePortalSlug('/online-booking').ok, false);
    assert.equal(sanitizePortalSlug('/desktop').ok, false);
    assert.equal(sanitizePortalSlug('/portal').ok, false);
    assert.equal(sanitizePortalSlug('bad slug!').ok, false);
  });

  it('blocks open redirects and redirect loops in SEO redirect rules', () => {
    assert.equal(sanitizeRedirectPath('/old-rooms', '/rooms').ok, true);
    assert.equal(sanitizeRedirectPath('/old', 'https://evil.example').ok, false);
    assert.equal(sanitizeRedirectPath('/old', '//evil.example').ok, false);
    assert.equal(sanitizeRedirectPath('/old', 'javascript:alert(1)').ok, false);
    assert.equal(sanitizeRedirectPath('/rooms', '/rooms').ok, false);
    assert.equal(sanitizeRedirectPath('/', '/rooms').ok, false);
  });

  it('strips any management/portal/desktop/facilities links from public navigation', () => {
    const cleaned = filterPublicNavLinks(
      [
        { label: 'Rooms', path: '/rooms' },
        { label: 'Portal', path: '/portal' },
        { label: 'Desktop', path: '/desktop' },
        { label: 'Staff Access', path: '/per-management-access' },
        { label: 'Facilities', path: '/facilities' },
      ],
      '/per-management-access'
    );
    assert.deepEqual(cleaned, [{ label: 'Rooms', path: '/rooms' }]);
  });

  it('computes theme CSS custom properties and dynamic sitemap XML including property slugs', () => {
    const vars = computeThemeCssVars(INITIAL_THEME_CONFIG);
    assert.equal(vars['--per-accent'], '#B6862C');
    assert.equal(vars['--per-body-size'], '15px');
    const xml = buildSitemapXml(INITIAL_CMS_CONFIG, 'https://primeexecutiveresidency.com', [
      'apartment-1',
      'room-101',
    ]);
    assert.ok(xml.includes('<urlset'));
    assert.ok(xml.includes('https://primeexecutiveresidency.com/about-us'));
    assert.ok(xml.includes('https://primeexecutiveresidency.com/properties/apartment-1'));
    assert.ok(xml.includes('https://primeexecutiveresidency.com/properties/room-101'));
  });

  it('enforces email format and strong password complexity policy', () => {
    assert.equal(validateEmail('immrmujeeb@gmail.com'), true);
    assert.equal(validateEmail('not-an-email'), false);
    assert.equal(validatePasswordStrength('short1A!').valid, false);
    assert.equal(validatePasswordStrength('lowercaseonly1!').valid, false);
    assert.equal(validatePasswordStrength('MissingDigitsPassword').valid, false);
    assert.equal(validatePasswordStrength('StrongPass#2026').valid, true);
  });
});
