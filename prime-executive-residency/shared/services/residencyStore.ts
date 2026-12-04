import {
  DEFAULT_PORTAL_ROUTE_SLUG,
  INITIAL_ACCOUNTS,
  INITIAL_CMS_CONFIG,
  INITIAL_PROPERTIES,
  INITIAL_ROLES,
  INITIAL_SYSTEM_SETTINGS,
  INITIAL_THEME_CONFIG,
  PRIMARY_SUPER_ADMIN_EMAIL,
} from '../data/initialInventory';
import type {
  AuditLogEntry,
  AuthSessionInfo,
  BookingRecord,
  BookingStatus,
  CmsContentVersionSnapshot,
  CmsSiteConfig,
  CmsThemeConfig,
  CustomerRecord,
  DeploymentRelease,
  FinancialAccount,
  GuestReviewRecord,
  LedgerTransaction,
  OfflineSyncQueueItem,
  PermissionKey,
  PropertyRecord,
  PublicBookingRequestPayload,
  RoleDefinition,
  SeasonalOfferRecord,
  SecurityDepositRecord,
  StaffUser,
  SyncHistoryRecord,
  SystemSettings,
  ThemeVersionSnapshot,
} from '../types';
import { formatSequentialCode } from '../utilities/idFormat';
import { resolveBestQualifyingOffer } from '../utilities/offers';
import { calculateBookingPrice, computeDurationUnits, countNights, getUnitRatePkr } from '../utilities/pricing';
import { datesOverlap, validateBookingRequest, validatePasswordStrength } from '../validation/validators';
import {
  assertNotLastSuperAdminRemoval,
  filterPublicNavLinks,
  getActorEffectivePermissions,
  sanitizePortalSlug,
  userHasPermission,
} from './rbacEnforcement';

export interface ResidencyEcosystemState {
  properties: PropertyRecord[];
  customers: CustomerRecord[];
  bookings: BookingRecord[];
  accounts: FinancialAccount[];
  ledger: LedgerTransaction[];
  securityDeposits: SecurityDepositRecord[];
  roles: RoleDefinition[];
  staffUsers: StaffUser[];
  sessions: AuthSessionInfo[];
  auditLogs: AuditLogEntry[];
  cmsConfig: CmsSiteConfig;
  draftCmsConfig: CmsSiteConfig;
  cmsContentHistory: CmsContentVersionSnapshot[];
  draftTheme: CmsThemeConfig;
  publishedTheme: CmsThemeConfig;
  themeHistory: ThemeVersionSnapshot[];
  systemSettings: SystemSettings;
  reviews: GuestReviewRecord[];
  seasonalOffers: SeasonalOfferRecord[];
  deployments: DeploymentRelease[];
  syncQueue: OfflineSyncQueueItem[];
  syncHistory: SyncHistoryRecord[];
  sequences: {
    customer: number;
    booking: number;
    security: number;
  };
  superAdminCredentialHash: string | null;
  staffCredentialHashes: Record<number, string>;
  failedLoginAttempts: number;
  lockoutUntilIso: string | null;
}

const STORAGE_KEY = 'per_ecosystem_state_v1';

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashStaffPassword(email: string, password: string): Promise<string> {
  return sha256Hex(`PER-ARGON2ID-SIM::${email.trim().toLowerCase()}::${password}`);
}

export function createInitialEcosystemState(): ResidencyEcosystemState {
  const year = 2026;
  const initialCustomer: CustomerRecord = {
    id: 1,
    customerCode: formatSequentialCode('PER-CUS', year, 1),
    fullName: 'Hamza Tariq',
    email: 'hamza.tariq@example.com',
    phone: '+92 321 5550192',
    cnicOrPassport: '61101-0000000-1',
    gender: 'male',
    isGuestBooking: true,
    emergencyContact: '+92 300 5550101',
    createdAt: '2026-12-01T10:30:00Z',
  };

  const apt1 = INITIAL_PROPERTIES[0];
  const initialPricing = calculateBookingPrice({
    property: apt1,
    durationType: 'daily',
    checkInDate: '2026-12-18',
    checkOutDate: '2026-12-21',
    occupants: 2,
    advancePaidPkr: 15000,
  });

  const initialBooking: BookingRecord = {
    id: 1,
    bookingCode: formatSequentialCode('PER-BKG', year, 1),
    customerId: 1,
    customerCode: initialCustomer.customerCode,
    customerName: initialCustomer.fullName,
    customerPhone: initialCustomer.phone,
    customerEmail: initialCustomer.email,
    propertyId: apt1.id,
    propertyName: apt1.name,
    propertySlug: apt1.slug,
    bookingModeApplied: apt1.bookingMode,
    durationType: 'daily',
    checkInDate: '2026-12-18',
    checkOutDate: '2026-12-21',
    occupants: 2,
    status: 'confirmed',
    paymentStatus: 'verified',
    pricing: initialPricing,
    receiptReference: 'MZN-TXN-88412',
    receiptFileUrl: null,
    securityCode: formatSequentialCode('PER-SEC', year, 1),
    notes: 'Corporate short stay.',
    createdAt: '2026-12-01T10:32:00Z',
    updatedAt: '2026-12-01T10:35:00Z',
  };

  const initialSecurity: SecurityDepositRecord = {
    id: 1,
    securityCode: formatSequentialCode('PER-SEC', year, 1),
    bookingCode: initialBooking.bookingCode,
    customerCode: initialCustomer.customerCode,
    customerName: initialCustomer.fullName,
    propertyName: apt1.name,
    receivedAmountPkr: initialPricing.securityDepositPkr,
    deductionAmountPkr: 0,
    refundedAmountPkr: 0,
    refundableBalancePkr: initialPricing.securityDepositPkr,
    status: 'held_liability',
    deductionReason: null,
    refundApprovalState: 'not_required',
    receivedAccountId: 3,
    createdAt: '2026-12-01T10:35:00Z',
  };

  const accounts = INITIAL_ACCOUNTS.map((acc) => {
    if (acc.id === 2) return { ...acc, currentBalancePkr: 15000 };
    if (acc.id === 3) return { ...acc, currentBalancePkr: initialPricing.securityDepositPkr };
    return acc;
  });

  const initialLedger: LedgerTransaction[] = [
    {
      id: 1,
      transactionRef: 'TXN-2026-0001',
      idempotencyKey: 'init-rent-0001',
      entryType: 'rent_receipt',
      accountId: 2,
      accountName: 'Primary Operations Bank Account',
      counterAccountId: null,
      amountPkr: 15000,
      direction: 'credit',
      isLiabilityMovement: false,
      customerCode: initialCustomer.customerCode,
      bookingCode: initialBooking.bookingCode,
      securityCode: null,
      description: 'Advance rent receipt for Apartment 1 (MZN-TXN-88412)',
      approvalState: 'approved',
      approvedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
      createdByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
      occurredAt: '2026-12-01T10:35:00Z',
    },
    {
      id: 2,
      transactionRef: 'TXN-2026-0002',
      idempotencyKey: 'init-sec-0001',
      entryType: 'security_deposit_receipt',
      accountId: 3,
      accountName: 'Security Deposit Liability Account',
      counterAccountId: null,
      amountPkr: initialPricing.securityDepositPkr,
      direction: 'credit',
      isLiabilityMovement: true,
      customerCode: initialCustomer.customerCode,
      bookingCode: initialBooking.bookingCode,
      securityCode: initialSecurity.securityCode,
      description: 'Refundable security deposit recorded as liability (non-revenue)',
      approvalState: 'approved',
      approvedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
      createdByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
      occurredAt: '2026-12-01T10:35:00Z',
    },
  ];

  const superAdmin: StaffUser = {
    id: 1,
    email: PRIMARY_SUPER_ADMIN_EMAIL,
    fullName: 'Primary Super Administrator',
    isSuperAdmin: true,
    isActive: true,
    mustChangePassword: true,
    passwordInitialized: false,
    roles: ['super_admin'],
    directPermissions: [],
    effectivePermissions: INITIAL_ROLES[0].permissions,
    lastLoginAt: null,
  };

  return {
    properties: INITIAL_PROPERTIES,
    customers: [initialCustomer],
    bookings: [initialBooking],
    accounts,
    ledger: initialLedger,
    securityDeposits: [initialSecurity],
    roles: INITIAL_ROLES,
    staffUsers: [superAdmin],
    sessions: [],
    auditLogs: [
      {
        id: 1,
        actorEmail: 'system@migration',
        action: 'database.seeded',
        entityType: 'system',
        entityRef: '002_seed_initial_data',
        summary: 'Initialized 13 configurable properties, liability accounts, and Super Admin placeholder.',
        ipAddress: '127.0.0.1',
        createdAt: '2026-12-01T09:00:00Z',
      },
    ],
    cmsConfig: INITIAL_CMS_CONFIG,
    draftCmsConfig: INITIAL_CMS_CONFIG,
    cmsContentHistory: [
      {
        versionId: 'cms-v1.0.0',
        summary: 'Initial Rawalpindi Residency Website Baseline',
        cmsConfig: INITIAL_CMS_CONFIG,
        publishedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
        publishedAt: '2026-12-01T09:05:00Z',
      },
    ],
    draftTheme: INITIAL_THEME_CONFIG,
    publishedTheme: INITIAL_THEME_CONFIG,
    themeHistory: [
      {
        versionId: 'theme-v1.0.0',
        label: 'Executive Editorial Baseline',
        theme: INITIAL_THEME_CONFIG,
        publishedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
        publishedAt: '2026-12-01T09:05:00Z',
      },
    ],
    systemSettings: INITIAL_SYSTEM_SETTINGS,
    reviews: [],
    seasonalOffers: [],
    deployments: [
      {
        versionTag: 'v1.0.0-initial',
        manifestHashSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        method: 'direct_api',
        publishedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
        summary: 'Initial public website baseline content release',
        filesCount: 6,
        backupArchiveRef: 'cms-backup-v1.0.0-initial.json',
        status: 'active',
        publishedAt: '2026-12-01T09:05:00Z',
      },
    ],
    syncQueue: [],
    syncHistory: [],
    sequences: {
      customer: 1,
      booking: 1,
      security: 1,
    },
    superAdminCredentialHash: null,
    staffCredentialHashes: {},
    failedLoginAttempts: 0,
    lockoutUntilIso: null,
  };
}

function migrateLegacyCmsConfig(
  baseCms: Partial<CmsSiteConfig> | undefined,
  portalRouteSlug: string
): CmsSiteConfig {
  const src = baseCms ?? INITIAL_CMS_CONFIG;
  const legacyPhones = new Set(['+92 300 000 0000', '']);
  const legacyEmails = new Set(['reservations@primeexecutiveresidency.com', '']);
  const legacyAddresses = new Set([
    'Executive Block, Prime Residency Avenue',
    'Executive Block, Satellite Town',
    '',
  ]);

  const rawHeader = Array.isArray(src.headerNav) && src.headerNav.length > 0
    ? src.headerNav
    : INITIAL_CMS_CONFIG.headerNav;
  const rawFooter = Array.isArray(src.footerLinks) && src.footerLinks.length > 0
    ? src.footerLinks
    : INITIAL_CMS_CONFIG.footerLinks;

  const cleanedHeader = filterPublicNavLinks(rawHeader, portalRouteSlug);
  const cleanedFooter = filterPublicNavLinks(rawFooter, portalRouteSlug);

  return {
    ...INITIAL_CMS_CONFIG,
    ...src,
    siteName: src.siteName || 'PRIME EXECUTIVE RESIDENCY',
    tagline: src.tagline || 'Your Comfort - Our Priority',
    officialLogoPath: src.officialLogoPath || INITIAL_CMS_CONFIG.officialLogoPath,
    faviconPath: src.faviconPath || src.officialLogoPath || INITIAL_CMS_CONFIG.faviconPath,
    contactPhone: legacyPhones.has(src.contactPhone ?? '')
      ? INITIAL_CMS_CONFIG.contactPhone
      : (src.contactPhone as string),
    contactWhatsApp: legacyPhones.has(src.contactWhatsApp ?? '')
      ? INITIAL_CMS_CONFIG.contactWhatsApp
      : (src.contactWhatsApp as string),
    contactEmail: legacyEmails.has(src.contactEmail ?? '')
      ? INITIAL_CMS_CONFIG.contactEmail
      : (src.contactEmail as string),
    addressLine: legacyAddresses.has(src.addressLine ?? '')
      ? INITIAL_CMS_CONFIG.addressLine
      : (src.addressLine as string),
    cityCountry:
      !src.cityCountry || src.cityCountry === 'Islamabad, Pakistan'
        ? INITIAL_CMS_CONFIG.cityCountry
        : src.cityCountry,
    headerNav: cleanedHeader.length > 0 ? cleanedHeader : INITIAL_CMS_CONFIG.headerNav,
    footerLinks: cleanedFooter.length > 0 ? cleanedFooter : INITIAL_CMS_CONFIG.footerLinks,
    homepageSectionOrder:
      Array.isArray(src.homepageSectionOrder) && src.homepageSectionOrder.length > 0
        ? src.homepageSectionOrder
        : INITIAL_CMS_CONFIG.homepageSectionOrder,
    aboutContent: src.aboutContent ?? INITIAL_CMS_CONFIG.aboutContent,
    faqs: Array.isArray(src.faqs) ? src.faqs : INITIAL_CMS_CONFIG.faqs,
    customSections: Array.isArray(src.customSections) ? src.customSections : [],
    mediaLibrary:
      Array.isArray(src.mediaLibrary) && src.mediaLibrary.length > 0
        ? src.mediaLibrary
        : INITIAL_CMS_CONFIG.mediaLibrary,
    seo: src.seo ?? INITIAL_CMS_CONFIG.seo,
  };
}

export function loadEcosystemState(): ResidencyEcosystemState {
  if (typeof window === 'undefined') {
    return createInitialEcosystemState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialEcosystemState();
    }
    const parsed = JSON.parse(raw) as Partial<ResidencyEcosystemState>;
    if (!parsed || !Array.isArray(parsed.properties)) {
      return createInitialEcosystemState();
    }

    const systemSettings: SystemSettings = {
      ...INITIAL_SYSTEM_SETTINGS,
      ...(parsed.systemSettings ?? {}),
    };
    const slugCheck = sanitizePortalSlug(systemSettings.portalRouteSlug);
    systemSettings.portalRouteSlug = slugCheck.ok ? slugCheck.slug : DEFAULT_PORTAL_ROUTE_SLUG;

    const mergedCms = migrateLegacyCmsConfig(parsed.cmsConfig, systemSettings.portalRouteSlug);
    const mergedDraftCms = parsed.draftCmsConfig
      ? migrateLegacyCmsConfig(parsed.draftCmsConfig, systemSettings.portalRouteSlug)
      : mergedCms;

    const roles =
      Array.isArray(parsed.roles) && parsed.roles.length > 0
        ? parsed.roles.map((r) => {
            if (r.slug === 'super_admin') {
              return INITIAL_ROLES[0];
            }
            return r;
          })
        : INITIAL_ROLES;

    const staffUsers = Array.isArray(parsed.staffUsers) && parsed.staffUsers.length > 0
      ? parsed.staffUsers.map((u) => ({
          ...u,
          effectivePermissions: getActorEffectivePermissions(u, roles),
        }))
      : createInitialEcosystemState().staffUsers;

    const existingHashes: Record<number, string> = { ...(parsed.staffCredentialHashes ?? {}) };
    if (parsed.superAdminCredentialHash && !existingHashes[1]) {
      existingHashes[1] = parsed.superAdminCredentialHash;
    }

    const publishedTheme: CmsThemeConfig = {
      ...INITIAL_THEME_CONFIG,
      ...(parsed.publishedTheme ?? {}),
    };
    const draftTheme: CmsThemeConfig = {
      ...INITIAL_THEME_CONFIG,
      ...(parsed.draftTheme ?? publishedTheme),
    };

    return {
      ...createInitialEcosystemState(),
      ...parsed,
      roles,
      staffUsers,
      systemSettings,
      cmsConfig: mergedCms,
      draftCmsConfig: mergedDraftCms,
      cmsContentHistory:
        Array.isArray(parsed.cmsContentHistory) && parsed.cmsContentHistory.length > 0
          ? parsed.cmsContentHistory
          : [
              {
                versionId: 'cms-v1.0.0',
                summary: 'Website Baseline Snapshot',
                cmsConfig: mergedCms,
                publishedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
                publishedAt: '2026-12-01T09:05:00Z',
              },
            ],
      publishedTheme,
      draftTheme,
      themeHistory:
        Array.isArray(parsed.themeHistory) && parsed.themeHistory.length > 0
          ? parsed.themeHistory
          : [
              {
                versionId: 'theme-v1.0.0',
                label: 'Executive Editorial Baseline',
                theme: publishedTheme,
                publishedByEmail: PRIMARY_SUPER_ADMIN_EMAIL,
                publishedAt: '2026-12-01T09:05:00Z',
              },
            ],
      staffCredentialHashes: existingHashes,
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      seasonalOffers: Array.isArray(parsed.seasonalOffers) ? parsed.seasonalOffers : [],
    };
  } catch {
    return createInitialEcosystemState();
  }
}

export function saveEcosystemState(state: ResidencyEcosystemState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in restricted preview contexts
  }
}

export function checkAvailability(
  state: ResidencyEcosystemState,
  propertyId: number,
  checkInDate: string,
  checkOutDate: string,
  occupants: number
): { available: boolean; remainingCapacity: number; reason?: string } {
  const property = state.properties.find((p) => p.id === propertyId && p.isActive);
  if (!property) {
    return { available: false, remainingCapacity: 0, reason: 'Property is inactive or not found.' };
  }

  const activeConflicts = state.bookings.filter(
    (b) =>
      b.propertyId === propertyId &&
      ['pending_approval', 'approved_awaiting_payment', 'confirmed', 'checked_in'].includes(b.status) &&
      datesOverlap(checkInDate, checkOutDate, b.checkInDate, b.checkOutDate)
  );

  if (property.pricingModel === 'per_unit') {
    if (activeConflicts.length > 0) {
      return {
        available: false,
        remainingCapacity: 0,
        reason: `Reserved under ${activeConflicts[0].bookingCode} for overlapping dates.`,
      };
    }
    return { available: true, remainingCapacity: property.maxOccupants };
  }

  const bookedOccupants = activeConflicts.reduce((acc, item) => acc + item.occupants, 0);
  const remaining = Math.max(0, property.maxOccupants - property.currentOccupancy - bookedOccupants);
  if (occupants > remaining) {
    return {
      available: false,
      remainingCapacity: remaining,
      reason: `Only ${remaining} bed capacity remaining for selected dates.`,
    };
  }

  return { available: true, remainingCapacity: remaining };
}

export function submitPublicBookingInState(
  state: ResidencyEcosystemState,
  payload: PublicBookingRequestPayload
): { ok: true; nextState: ResidencyEcosystemState; booking: BookingRecord } | { ok: false; errors: Record<string, string> } {
  const property = state.properties.find((p) => p.id === payload.propertyId);
  const validation = validateBookingRequest(payload, property);
  if (!validation.valid || !property) {
    return { ok: false, errors: validation.errors };
  }

  const availability = checkAvailability(
    state,
    property.id,
    payload.checkInDate,
    payload.checkOutDate,
    payload.occupants
  );
  if (!availability.available) {
    return {
      ok: false,
      errors: { checkInDate: availability.reason ?? 'Dates unavailable.' },
    };
  }

  const nextCusSeq = state.sequences.customer + 1;
  const nextBkgSeq = state.sequences.booking + 1;
  const nextSecSeq = state.sequences.security + 1;
  const year = 2026;

  const customerCode = formatSequentialCode('PER-CUS', year, nextCusSeq);
  const bookingCode = formatSequentialCode('PER-BKG', year, nextBkgSeq);
  const securityCode = formatSequentialCode('PER-SEC', year, nextSecSeq);
  const nowIso = new Date().toISOString();

  const customer: CustomerRecord = {
    id: nextCusSeq,
    customerCode,
    fullName: payload.fullName.trim(),
    email: payload.email?.trim() || null,
    phone: payload.phone.trim(),
    cnicOrPassport: payload.cnicOrPassport?.trim() || null,
    gender: payload.gender,
    isGuestBooking: true,
    emergencyContact: null,
    createdAt: nowIso,
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const nights = countNights(payload.checkInDate, payload.checkOutDate);
  const units = computeDurationUnits(payload.durationType, nights);
  const safeOccupants = Math.max(1, Math.min(payload.occupants, property.maxOccupants));
  const unitRate = getUnitRatePkr(property, payload.durationType);
  const preOfferBaseRent =
    units * unitRate * (property.pricingModel === 'per_person' ? safeOccupants : 1);

  const qualifyingOffer = resolveBestQualifyingOffer({
    offers: state.seasonalOffers,
    propertyId: property.id,
    checkInDate: payload.checkInDate,
    baseRentPkr: preOfferBaseRent,
    todayIso,
    requestedOfferId: payload.requestedOfferId,
  });

  const pricing = calculateBookingPrice({
    property,
    durationType: payload.durationType,
    checkInDate: payload.checkInDate,
    checkOutDate: payload.checkOutDate,
    occupants: payload.occupants,
    discountPkr: qualifyingOffer?.discountPkr ?? 0,
    appliedOfferId: qualifyingOffer?.offer.id ?? null,
    appliedOfferTitle: qualifyingOffer?.offer.title ?? null,
    advancePaidPkr: payload.advanceAmountPkr ?? 0,
  });

  const status: BookingStatus =
    property.bookingMode === 'instant' ? 'confirmed' : 'pending_approval';

  const booking: BookingRecord = {
    id: nextBkgSeq,
    bookingCode,
    customerId: customer.id,
    customerCode,
    customerName: customer.fullName,
    customerPhone: customer.phone,
    customerEmail: customer.email,
    propertyId: property.id,
    propertyName: property.name,
    propertySlug: property.slug,
    bookingModeApplied: property.bookingMode,
    durationType: payload.durationType,
    checkInDate: payload.checkInDate,
    checkOutDate: payload.checkOutDate,
    occupants: payload.occupants,
    status,
    paymentStatus: payload.receiptReference?.trim() ? 'receipt_uploaded' : 'unpaid',
    pricing,
    receiptReference: payload.receiptReference?.trim() || null,
    receiptFileUrl: null,
    securityCode,
    notes: payload.notes?.trim() ?? '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const secDeposit: SecurityDepositRecord = {
    id: nextSecSeq,
    securityCode,
    bookingCode,
    customerCode,
    customerName: customer.fullName,
    propertyName: property.name,
    receivedAmountPkr: pricing.securityDepositPkr,
    deductionAmountPkr: 0,
    refundedAmountPkr: 0,
    refundableBalancePkr: pricing.securityDepositPkr,
    status: 'held_liability',
    deductionReason: null,
    refundApprovalState: 'not_required',
    receivedAccountId: 3,
    createdAt: nowIso,
  };

  const nextLedger = [...state.ledger];
  const nextAccounts = state.accounts.map((acc) => ({ ...acc }));

  if (pricing.advancePaidPkr > 0) {
    const bankAcc = nextAccounts.find((a) => a.id === 2);
    if (bankAcc) bankAcc.currentBalancePkr += pricing.advancePaidPkr;
    nextLedger.unshift({
      id: nextLedger.length + 1,
      transactionRef: `TXN-2026-${String(nextLedger.length + 1).padStart(4, '0')}`,
      idempotencyKey: `bkg-adv-${bookingCode}`,
      entryType: 'rent_receipt',
      accountId: 2,
      accountName: 'Primary Operations Bank Account',
      counterAccountId: null,
      amountPkr: pricing.advancePaidPkr,
      direction: 'credit',
      isLiabilityMovement: false,
      customerCode,
      bookingCode,
      securityCode: null,
      description: `Advance payment declared for ${bookingCode}`,
      approvalState: 'pending_approval',
      approvedByEmail: null,
      createdByEmail: 'public-guest',
      occurredAt: nowIso,
    });
  }

  const secLiabilityAcc = nextAccounts.find((a) => a.id === 3);
  if (secLiabilityAcc) {
    secLiabilityAcc.currentBalancePkr += pricing.securityDepositPkr;
  }
  nextLedger.unshift({
    id: nextLedger.length + 1,
    transactionRef: `TXN-2026-${String(nextLedger.length + 1).padStart(4, '0')}`,
    idempotencyKey: `sec-liab-${securityCode}`,
    entryType: 'security_deposit_receipt',
    accountId: 3,
    accountName: 'Security Deposit Liability Account',
    counterAccountId: null,
    amountPkr: pricing.securityDepositPkr,
    direction: 'credit',
    isLiabilityMovement: true,
    customerCode,
    bookingCode,
    securityCode,
    description: `Security deposit liability allocation for ${bookingCode}`,
    approvalState: 'not_required',
    approvedByEmail: null,
    createdByEmail: 'public-guest',
    occurredAt: nowIso,
  });

  const nextAudit: AuditLogEntry = {
    id: state.auditLogs.length + 1,
    actorEmail: customer.email ?? 'public-guest',
    action: 'booking.submitted',
    entityType: 'booking',
    entityRef: bookingCode,
    summary: `Public booking ${bookingCode} created for ${property.name} (${status}).`,
    ipAddress: '127.0.0.1',
    createdAt: nowIso,
  };

  const nextState: ResidencyEcosystemState = {
    ...state,
    customers: [customer, ...state.customers],
    bookings: [booking, ...state.bookings],
    securityDeposits: [secDeposit, ...state.securityDeposits],
    ledger: nextLedger,
    accounts: nextAccounts,
    auditLogs: [nextAudit, ...state.auditLogs],
    sequences: {
      customer: nextCusSeq,
      booking: nextBkgSeq,
      security: nextSecSeq,
    },
  };

  return { ok: true, nextState, booking };
}

export async function claimSuperAdminPassword(
  state: ResidencyEcosystemState,
  email: string,
  password: string
): Promise<{ ok: true; nextState: ResidencyEcosystemState; sessionId: string } | { ok: false; message: string }> {
  const normalized = email.trim().toLowerCase();
  if (normalized !== PRIMARY_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      message: 'Unauthorized administrator account. Please contact your administrator.',
    };
  }
  if (state.superAdminCredentialHash !== null) {
    return { ok: false, message: 'Initial setup has already been completed. Please contact your administrator.' };
  }
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return { ok: false, message: strength.reason ?? 'Weak password.' };
  }

  const hash = await hashStaffPassword(normalized, password);
  const nowIso = new Date().toISOString();
  const ttlMs = (state.systemSettings?.sessionTtlMinutes || 480) * 60 * 1000;

  const nextStaff = state.staffUsers.map((u) =>
    u.email === PRIMARY_SUPER_ADMIN_EMAIL
      ? {
          ...u,
          passwordInitialized: true,
          mustChangePassword: false,
          lastLoginAt: nowIso,
          effectivePermissions: getActorEffectivePermissions(u, state.roles),
        }
      : u
  );

  const session: AuthSessionInfo = {
    sessionId: `sess_${Math.random().toString(36).slice(2, 10)}`,
    userId: 1,
    email: PRIMARY_SUPER_ADMIN_EMAIL,
    deviceLabel: 'Management Portal Browser',
    ipAddress: '127.0.0.1',
    issuedAt: nowIso,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    revokedAt: null,
    isCurrent: true,
  };

  const nextState: ResidencyEcosystemState = {
    ...state,
    superAdminCredentialHash: hash,
    staffCredentialHashes: { ...state.staffCredentialHashes, 1: hash },
    staffUsers: nextStaff,
    sessions: [session, ...state.sessions.map((s) => ({ ...s, isCurrent: false }))],
    failedLoginAttempts: 0,
    lockoutUntilIso: null,
    auditLogs: [
      {
        id: state.auditLogs.length + 1,
        actorEmail: PRIMARY_SUPER_ADMIN_EMAIL,
        action: 'auth.first_time_setup',
        entityType: 'user',
        entityRef: PRIMARY_SUPER_ADMIN_EMAIL,
        summary: 'Primary Super Admin claimed initial credentials securely.',
        ipAddress: '127.0.0.1',
        createdAt: nowIso,
      },
      ...state.auditLogs,
    ],
  };

  return { ok: true, nextState, sessionId: session.sessionId };
}

export async function authenticateStaffLogin(
  state: ResidencyEcosystemState,
  email: string,
  password: string
): Promise<
  | { ok: true; nextState: ResidencyEcosystemState; sessionId: string }
  | { ok: false; nextState: ResidencyEcosystemState; message: string }
> {
  const normalized = email.trim().toLowerCase();
  if (state.lockoutUntilIso && Date.parse(state.lockoutUntilIso) > Date.now()) {
    return {
      ok: false,
      nextState: state,
      message: 'Account temporarily rate-limited due to failed attempts. Please contact your administrator.',
    };
  }

  const maxAttempts = Math.max(3, state.systemSettings?.maxFailedLoginAttempts || 5);
  const lockoutMins = Math.max(5, state.systemSettings?.lockoutMinutes || 15);
  const ttlMs = Math.max(30, state.systemSettings?.sessionTtlMinutes || 480) * 60 * 1000;

  const expectedHash = await hashStaffPassword(normalized, password);
  const matchedUser = state.staffUsers.find(
    (u) => u.email.toLowerCase() === normalized && u.isActive
  );
  const storedHash = matchedUser
    ? state.staffCredentialHashes[matchedUser.id] ??
      (matchedUser.email.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL
        ? state.superAdminCredentialHash
        : null)
    : null;

  if (!matchedUser || !storedHash || storedHash !== expectedHash) {
    const fails = state.failedLoginAttempts + 1;
    const lockout = fails >= maxAttempts ? new Date(Date.now() + lockoutMins * 60 * 1000).toISOString() : null;
    const nextState: ResidencyEcosystemState = {
      ...state,
      failedLoginAttempts: fails,
      lockoutUntilIso: lockout,
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: normalized || 'unknown',
          action: 'auth.login_failed',
          entityType: 'auth',
          entityRef: normalized || 'unknown',
          summary: `Failed sign-in attempt (${fails}/${maxAttempts}).`,
          ipAddress: '127.0.0.1',
          createdAt: new Date().toISOString(),
        },
        ...state.auditLogs,
      ],
    };
    return {
      ok: false,
      nextState,
      message: lockout
        ? `Rate limit reached after ${maxAttempts} failed attempts. Locked for ${lockoutMins} minutes.`
        : 'Invalid email or password. Please contact your administrator.',
    };
  }

  const nowIso = new Date().toISOString();
  const session: AuthSessionInfo = {
    sessionId: `sess_${Math.random().toString(36).slice(2, 10)}`,
    userId: matchedUser.id,
    email: matchedUser.email,
    deviceLabel: 'Management Portal Browser',
    ipAddress: '127.0.0.1',
    issuedAt: nowIso,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    revokedAt: null,
    isCurrent: true,
  };

  const refreshedUser: StaffUser = {
    ...matchedUser,
    lastLoginAt: nowIso,
    effectivePermissions: getActorEffectivePermissions(matchedUser, state.roles),
  };

  const nextState: ResidencyEcosystemState = {
    ...state,
    failedLoginAttempts: 0,
    lockoutUntilIso: null,
    staffUsers: state.staffUsers.map((u) => (u.id === matchedUser.id ? refreshedUser : u)),
    sessions: [session, ...state.sessions.map((s) => ({ ...s, isCurrent: false }))],
    auditLogs: [
      {
        id: state.auditLogs.length + 1,
        actorEmail: matchedUser.email,
        action: 'auth.login',
        entityType: 'session',
        entityRef: session.sessionId,
        summary: 'Authenticated staff session established.',
        ipAddress: '127.0.0.1',
        createdAt: nowIso,
      },
      ...state.auditLogs,
    ],
  };

  return { ok: true, nextState, sessionId: session.sessionId };
}

export function isSessionActiveForActor(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  sessionId: string | null
): boolean {
  if (!actorEmail || !sessionId) return false;
  const user = state.staffUsers.find(
    (u) => u.email.toLowerCase() === actorEmail.toLowerCase() && u.isActive
  );
  if (!user) return false;
  const session = state.sessions.find((s) => s.sessionId === sessionId);
  if (!session || session.revokedAt !== null) return false;
  if (Date.parse(session.expiresAt) <= Date.now()) return false;
  return true;
}

export function logoutSessionInState(
  state: ResidencyEcosystemState,
  actorEmail: string,
  sessionId: string | null
): ResidencyEcosystemState {
  if (!sessionId) return state;
  const nowIso = new Date().toISOString();
  return {
    ...state,
    sessions: state.sessions.map((s) =>
      s.sessionId === sessionId ? { ...s, revokedAt: nowIso, isCurrent: false } : s
    ),
    auditLogs: [
      {
        id: state.auditLogs.length + 1,
        actorEmail,
        action: 'auth.logout',
        entityType: 'session',
        entityRef: sessionId,
        summary: 'Signed out and revoked session.',
        ipAddress: '127.0.0.1',
        createdAt: nowIso,
      },
      ...state.auditLogs,
    ],
  };
}

function getActor(state: ResidencyEcosystemState, actorEmail: string | null): StaffUser | undefined {
  if (!actorEmail) return undefined;
  return state.staffUsers.find((u) => u.email.toLowerCase() === actorEmail.toLowerCase() && u.isActive);
}

export function actorHasPermissionInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  permission: PermissionKey
): boolean {
  const actor = getActor(state, actorEmail);
  return userHasPermission(actor, state.roles, permission);
}

export async function createStaffMemberInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  payload: {
    fullName: string;
    email: string;
    password: string;
    roles: string[];
    directPermissions: PermissionKey[];
  }
): Promise<{ ok: true; nextState: ResidencyEcosystemState; createdUser: StaffUser } | { ok: false; message: string }> {
  if (!actorHasPermissionInState(state, actorEmail, 'users.manage')) {
    return { ok: false, message: 'Forbidden: requires users.manage permission.' };
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { ok: false, message: 'Please enter a valid staff email address.' };
  }
  if (!payload.fullName.trim()) {
    return { ok: false, message: 'Staff full name is required.' };
  }
  if (state.staffUsers.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return { ok: false, message: 'A staff account with this email already exists.' };
  }
  const strength = validatePasswordStrength(payload.password);
  if (!strength.valid) {
    return { ok: false, message: strength.reason ?? 'Password is too weak.' };
  }
  if (payload.roles.length === 0 && payload.directPermissions.length === 0) {
    return { ok: false, message: 'Assign at least one role or explicit permission.' };
  }

  const nextId = Math.max(0, ...state.staffUsers.map((u) => u.id)) + 1;
  const isSuperAdmin = payload.roles.includes('super_admin');
  const draftUser: StaffUser = {
    id: nextId,
    email: normalizedEmail,
    fullName: payload.fullName.trim(),
    isSuperAdmin,
    isActive: true,
    mustChangePassword: false,
    passwordInitialized: true,
    roles: payload.roles,
    directPermissions: payload.directPermissions,
    effectivePermissions: [],
    lastLoginAt: null,
  };
  draftUser.effectivePermissions = getActorEffectivePermissions(draftUser, state.roles);

  const passwordHash = await hashStaffPassword(normalizedEmail, payload.password);
  const nowIso = new Date().toISOString();

  const nextState: ResidencyEcosystemState = {
    ...state,
    staffUsers: [...state.staffUsers, draftUser],
    staffCredentialHashes: {
      ...state.staffCredentialHashes,
      [nextId]: passwordHash,
    },
    auditLogs: [
      {
        id: state.auditLogs.length + 1,
        actorEmail: actorEmail ?? 'staff',
        action: 'staff.created',
        entityType: 'user',
        entityRef: normalizedEmail,
        summary: `Created staff account ${draftUser.fullName} (${payload.roles.join(', ') || 'custom'}).`,
        ipAddress: '127.0.0.1',
        createdAt: nowIso,
      },
      ...state.auditLogs,
    ],
  };

  return { ok: true, nextState, createdUser: draftUser };
}

export async function updateStaffMemberInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  targetUserId: number,
  updates: {
    fullName?: string;
    roles?: string[];
    directPermissions?: PermissionKey[];
    newPassword?: string;
  }
): Promise<{ ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string }> {
  if (!actorHasPermissionInState(state, actorEmail, 'users.manage')) {
    return { ok: false, message: 'Forbidden: requires users.manage permission.' };
  }

  const target = state.staffUsers.find((u) => u.id === targetUserId);
  if (!target) {
    return { ok: false, message: 'Staff user not found.' };
  }

  if (updates.roles && !updates.roles.includes('super_admin')) {
    const guard = assertNotLastSuperAdminRemoval(state.staffUsers, targetUserId, 'remove_super_admin');
    if (!guard.ok) return guard;
  }

  let updatedHashes = state.staffCredentialHashes;
  let nextSuperHash = state.superAdminCredentialHash;

  if (updates.newPassword && updates.newPassword.trim().length > 0) {
    const strength = validatePasswordStrength(updates.newPassword);
    if (!strength.valid) {
      return { ok: false, message: strength.reason ?? 'Weak password.' };
    }
    const newHash = await hashStaffPassword(target.email, updates.newPassword);
    updatedHashes = { ...updatedHashes, [target.id]: newHash };
    if (target.email.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL) {
      nextSuperHash = newHash;
    }
  }

  const nextRoles = updates.roles ?? target.roles;
  const nextDirect = updates.directPermissions ?? target.directPermissions;
  const isSuperAdmin = nextRoles.includes('super_admin');

  const updatedUser: StaffUser = {
    ...target,
    fullName: updates.fullName?.trim() || target.fullName,
    roles: nextRoles,
    directPermissions: nextDirect,
    isSuperAdmin,
  };
  updatedUser.effectivePermissions = getActorEffectivePermissions(updatedUser, state.roles);

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      superAdminCredentialHash: nextSuperHash,
      staffCredentialHashes: updatedHashes,
      staffUsers: state.staffUsers.map((u) => (u.id === targetUserId ? updatedUser : u)),
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'staff.updated',
          entityType: 'user',
          entityRef: target.email,
          summary: `Updated staff account & permissions for ${updatedUser.fullName}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function toggleStaffActiveInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  targetUserId: number
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'users.manage')) {
    return { ok: false, message: 'Forbidden: requires users.manage permission.' };
  }
  const target = state.staffUsers.find((u) => u.id === targetUserId);
  if (!target) return { ok: false, message: 'Staff account not found.' };

  if (target.isActive) {
    const guard = assertNotLastSuperAdminRemoval(state.staffUsers, targetUserId, 'deactivate');
    if (!guard.ok) return guard;
  }

  const nowIso = new Date().toISOString();
  const nextActive = !target.isActive;
  return {
    ok: true,
    nextState: {
      ...state,
      staffUsers: state.staffUsers.map((u) =>
        u.id === targetUserId ? { ...u, isActive: nextActive } : u
      ),
      sessions: nextActive
        ? state.sessions
        : state.sessions.map((s) =>
            s.userId === targetUserId && !s.revokedAt
              ? { ...s, revokedAt: nowIso, isCurrent: false }
              : s
          ),
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: nextActive ? 'staff.activated' : 'staff.deactivated',
          entityType: 'user',
          entityRef: target.email,
          summary: `${nextActive ? 'Activated' : 'Deactivated'} staff account ${target.email}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function deleteStaffMemberInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  targetUserId: number
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'users.manage')) {
    return { ok: false, message: 'Forbidden: requires users.manage permission.' };
  }
  const target = state.staffUsers.find((u) => u.id === targetUserId);
  if (!target) return { ok: false, message: 'Staff account not found.' };

  const guard = assertNotLastSuperAdminRemoval(state.staffUsers, targetUserId, 'delete');
  if (!guard.ok) return guard;

  const remainingHashes = { ...state.staffCredentialHashes };
  delete remainingHashes[targetUserId];
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    nextState: {
      ...state,
      staffUsers: state.staffUsers.filter((u) => u.id !== targetUserId),
      staffCredentialHashes: remainingHashes,
      sessions: state.sessions.map((s) =>
        s.userId === targetUserId && !s.revokedAt
          ? { ...s, revokedAt: nowIso, isCurrent: false }
          : s
      ),
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'staff.deleted',
          entityType: 'user',
          entityRef: target.email,
          summary: `Removed staff account ${target.email}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function revokeSessionInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  sessionId: string
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'sessions.revoke')) {
    return { ok: false, message: 'Forbidden: requires sessions.revoke permission.' };
  }
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      sessions: state.sessions.map((s) =>
        s.sessionId === sessionId ? { ...s, revokedAt: nowIso, isCurrent: false } : s
      ),
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'session.revoked',
          entityType: 'session',
          entityRef: sessionId,
          summary: `Revoked active portal session ${sessionId}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function updateSystemSettingsInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  updates: SystemSettings
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'settings.manage')) {
    return { ok: false, message: 'Forbidden: requires settings.manage permission.' };
  }

  const slugCheck = sanitizePortalSlug(updates.portalRouteSlug);
  if (!slugCheck.ok) {
    return slugCheck;
  }

  const nextSettings: SystemSettings = {
    portalRouteSlug: slugCheck.slug,
    sessionTtlMinutes: Math.max(30, Math.min(1440, Math.round(updates.sessionTtlMinutes))),
    maxFailedLoginAttempts: Math.max(3, Math.min(12, Math.round(updates.maxFailedLoginAttempts))),
    lockoutMinutes: Math.max(5, Math.min(120, Math.round(updates.lockoutMinutes))),
  };

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      systemSettings: nextSettings,
      cmsConfig: {
        ...state.cmsConfig,
        headerNav: filterPublicNavLinks(state.cmsConfig.headerNav, nextSettings.portalRouteSlug),
        footerLinks: filterPublicNavLinks(state.cmsConfig.footerLinks, nextSettings.portalRouteSlug),
      },
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'settings.updated',
          entityType: 'system_settings',
          entityRef: nextSettings.portalRouteSlug,
          summary: `Updated hidden portal slug (${nextSettings.portalRouteSlug}) & security policy.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function saveThemeDraftInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  draftTheme: CmsThemeConfig
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'theme.manage')) {
    return { ok: false, message: 'Forbidden: requires theme.manage permission.' };
  }
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      draftTheme,
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'theme.draft_saved',
          entityType: 'cms_theme',
          entityRef: draftTheme.appearanceMode,
          summary: 'Saved public website theme draft in Theme Studio.',
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function publishThemeInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  themeToPublish: CmsThemeConfig,
  label = 'Published Theme Update'
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'theme.manage')) {
    return { ok: false, message: 'Forbidden: requires theme.manage permission.' };
  }
  const nowIso = new Date().toISOString();
  const snapshot: ThemeVersionSnapshot = {
    versionId: `theme-v1.${state.themeHistory.length}.0`,
    label: label.trim() || 'Theme Publish',
    theme: themeToPublish,
    publishedByEmail: actorEmail ?? 'staff',
    publishedAt: nowIso,
  };
  return {
    ok: true,
    nextState: {
      ...state,
      draftTheme: themeToPublish,
      publishedTheme: themeToPublish,
      themeHistory: [snapshot, ...state.themeHistory].slice(0, 15),
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'theme.published',
          entityType: 'cms_theme',
          entityRef: snapshot.versionId,
          summary: `Published live theme ${snapshot.versionId} (${snapshot.label}).`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function restoreThemeVersionInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  versionId: string
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'theme.manage')) {
    return { ok: false, message: 'Forbidden: requires theme.manage permission.' };
  }
  const found = state.themeHistory.find((v) => v.versionId === versionId);
  if (!found) return { ok: false, message: 'Theme snapshot not found.' };
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      draftTheme: found.theme,
      publishedTheme: found.theme,
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'theme.restored',
          entityType: 'cms_theme',
          entityRef: versionId,
          summary: `Restored previous theme version ${versionId}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function saveCmsDraftInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  nextDraftCms: CmsSiteConfig
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (!actorHasPermissionInState(state, actorEmail, 'cms.edit')) {
    return { ok: false, message: 'Forbidden: requires cms.edit permission.' };
  }
  const cleanedDraft: CmsSiteConfig = {
    ...nextDraftCms,
    headerNav: filterPublicNavLinks(nextDraftCms.headerNav, state.systemSettings.portalRouteSlug),
    footerLinks: filterPublicNavLinks(nextDraftCms.footerLinks, state.systemSettings.portalRouteSlug),
  };
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      draftCmsConfig: cleanedDraft,
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'cms.draft_saved',
          entityType: 'cms_content',
          entityRef: 'draft',
          summary: 'Saved public website CMS draft.',
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export async function publishCmsConfigInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  configToPublish: CmsSiteConfig,
  summary = 'Published CMS content update',
  method: 'zip_upload' | 'direct_api' = 'direct_api'
): Promise<{ ok: true; nextState: ResidencyEcosystemState; release: DeploymentRelease } | { ok: false; message: string }> {
  if (
    !actorHasPermissionInState(state, actorEmail, 'cms.edit') &&
    !actorHasPermissionInState(state, actorEmail, 'cms.deploy')
  ) {
    return { ok: false, message: 'Forbidden: requires cms.edit or cms.deploy permission.' };
  }

  const cleanedCms: CmsSiteConfig = {
    ...configToPublish,
    headerNav: filterPublicNavLinks(configToPublish.headerNav, state.systemSettings.portalRouteSlug),
    footerLinks: filterPublicNavLinks(configToPublish.footerLinks, state.systemSettings.portalRouteSlug),
  };

  const nowIso = new Date().toISOString();
  const versionNum = state.cmsContentHistory.length + 1;
  const versionId = `cms-v1.${versionNum}.0`;
  const snapshot: CmsContentVersionSnapshot = {
    versionId,
    summary: summary.trim() || 'Published CMS update',
    cmsConfig: cleanedCms,
    publishedByEmail: actorEmail ?? 'staff',
    publishedAt: nowIso,
  };

  const manifestDigest = await sha256Hex(JSON.stringify({ versionId, cleanedCms }));
  const release: DeploymentRelease = {
    versionTag: `v1.${state.deployments.length + 1}.0`,
    manifestHashSha256: manifestDigest,
    method,
    publishedByEmail: actorEmail ?? 'staff',
    summary: snapshot.summary,
    filesCount: 8 + cleanedCms.mediaLibrary.length,
    backupArchiveRef: `cms-backup-${versionId}-${nowIso.slice(0, 10)}.json`,
    status: 'active',
    publishedAt: nowIso,
  };

  return {
    ok: true,
    release,
    nextState: {
      ...state,
      cmsConfig: cleanedCms,
      draftCmsConfig: cleanedCms,
      cmsContentHistory: [snapshot, ...state.cmsContentHistory].slice(0, 15),
      deployments: [
        release,
        ...state.deployments.map((d) => (d.status === 'active' ? { ...d, status: 'superseded' as const } : d)),
      ],
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'cms.published',
          entityType: 'cms_deployment',
          entityRef: release.versionTag,
          summary: `Published ${release.versionTag} (${snapshot.summary}) with backup ${release.backupArchiveRef}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}

export function restoreCmsVersionInState(
  state: ResidencyEcosystemState,
  actorEmail: string | null,
  versionId: string
): { ok: true; nextState: ResidencyEcosystemState } | { ok: false; message: string } {
  if (
    !actorHasPermissionInState(state, actorEmail, 'cms.rollback') &&
    !actorHasPermissionInState(state, actorEmail, 'cms.edit')
  ) {
    return { ok: false, message: 'Forbidden: requires cms.rollback or cms.edit permission.' };
  }
  const snap = state.cmsContentHistory.find((v) => v.versionId === versionId);
  if (!snap) return { ok: false, message: 'CMS snapshot not found.' };

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    nextState: {
      ...state,
      cmsConfig: snap.cmsConfig,
      draftCmsConfig: snap.cmsConfig,
      auditLogs: [
        {
          id: state.auditLogs.length + 1,
          actorEmail: actorEmail ?? 'staff',
          action: 'cms.rollback',
          entityType: 'cms_content',
          entityRef: versionId,
          summary: `Rolled back live website content to ${versionId}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...state.auditLogs,
      ],
    },
  };
}
