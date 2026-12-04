import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CMS_CONFIG, INITIAL_ROLES, INITIAL_THEME_CONFIG } from '../data/initialInventory';
import type { StaffUser } from '../types';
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
import {
  authenticateStaffLogin,
  claimSuperAdminPassword,
  createInitialEcosystemState,
  createStaffMemberInState,
  deleteStaffMemberInState,
  publishThemeInState,
  restoreThemeVersionInState,
  toggleStaffActiveInState,
  updateSystemSettingsInState,
} from './residencyStore';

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

  it('sanitizes portal slugs and blocks public or reserved route names', () => {
    assert.deepEqual(sanitizePortalSlug('per-staff-console-2026'), {
      ok: true,
      slug: '/per-staff-console-2026',
    });
    assert.equal(sanitizePortalSlug('/about').ok, false);
    assert.equal(sanitizePortalSlug('/desktop').ok, false);
    assert.equal(sanitizePortalSlug('/portal').ok, false);
    assert.equal(sanitizePortalSlug('bad slug!').ok, false);
  });

  it('blocks open redirects and redirect loops in SEO redirect rules', () => {
    assert.equal(sanitizeRedirectPath('/old-rooms', '/rooms').ok, true);
    assert.equal(sanitizeRedirectPath('/old', 'https://evil.example').ok, false);
    assert.equal(sanitizeRedirectPath('/old', '//evil.example').ok, false);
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

  it('computes theme CSS custom properties and dynamic sitemap XML', () => {
    const vars = computeThemeCssVars(INITIAL_THEME_CONFIG);
    assert.equal(vars['--per-accent'], '#B6862C');
    assert.equal(vars['--per-body-size'], '15px');
    const xml = buildSitemapXml(INITIAL_CMS_CONFIG);
    assert.ok(xml.includes('<urlset'));
    assert.ok(xml.includes('https://primeexecutiveresidency.com/about'));
  });

  it('enforces end-to-end multi-staff auth, RBAC rejection, theme publish/rollback, and portal slug updates', async () => {
    let state = createInitialEcosystemState();
    const claim = await claimSuperAdminPassword(state, 'immrmujeeb@gmail.com', 'PerSuperAdmin#2026');
    assert.equal(claim.ok, true);
    if (!claim.ok) return;
    state = claim.nextState;

    // Cannot delete or deactivate the sole active Super Admin
    assert.equal(deleteStaffMemberInState(state, 'immrmujeeb@gmail.com', 1).ok, false);
    assert.equal(toggleStaffActiveInState(state, 'immrmujeeb@gmail.com', 1).ok, false);

    // Create restricted CMS publisher staff account
    const created = await createStaffMemberInState(state, 'immrmujeeb@gmail.com', {
      fullName: 'Sara Khan',
      email: 'sara@primeexecutiveresidency.com',
      password: 'SaraStaffPass#2026',
      roles: ['cms_publisher'],
      directPermissions: [],
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    state = created.nextState;

    // Staff member can sign in with own credentials
    const staffLogin = await authenticateStaffLogin(state, 'sara@primeexecutiveresidency.com', 'SaraStaffPass#2026');
    assert.equal(staffLogin.ok, true);
    if (!staffLogin.ok) return;
    state = staffLogin.nextState;

    // Restricted staff CANNOT modify portal settings or manage users
    const deniedSettings = updateSystemSettingsInState(state, 'sara@primeexecutiveresidency.com', {
      ...state.systemSettings,
      portalRouteSlug: '/hijacked-portal',
    });
    assert.equal(deniedSettings.ok, false);

    // Restricted staff CAN publish theme changes and Super Admin can roll back
    const customTheme = { ...state.draftTheme, accentColor: '#1E40AF' };
    const pubTheme = publishThemeInState(state, 'sara@primeexecutiveresidency.com', customTheme, 'Royal Blue');
    assert.equal(pubTheme.ok, true);
    if (!pubTheme.ok) return;
    state = pubTheme.nextState;
    assert.equal(state.publishedTheme.accentColor, '#1E40AF');

    const restored = restoreThemeVersionInState(state, 'immrmujeeb@gmail.com', 'theme-v1.0.0');
    assert.equal(restored.ok, true);
    if (!restored.ok) return;
    assert.equal(restored.nextState.publishedTheme.accentColor, '#B6862C');
  });
});
