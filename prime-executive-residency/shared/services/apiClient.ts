import type {
  AuditLogEntry,
  AuthSessionInfo,
  BookingRecord,
  CmsMediaItem,
  CmsRedirectRule,
  CmsSiteConfig,
  CmsThemeConfig,
  CustomerRecord,
  DeploymentRelease,
  FinanceReportsSummary,
  FinancialAccount,
  GuestReviewRecord,
  LedgerTransaction,
  PermissionKey,
  PropertyRecord,
  PublicBookingRequestPayload,
  RoleDefinition,
  SeasonalOfferRecord,
  SecurityDepositRecord,
  StaffUser,
  StayDuration,
  SystemSettings,
  VendorRecord,
} from '../types';
import {
  INITIAL_CMS_CONFIG,
  INITIAL_THEME_CONFIG,
} from '../data/initialInventory';
import { computeDurationUnits } from '../utilities/pricing';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly isNetworkError: boolean;
  readonly details?: Record<string, string>;

  constructor(
    code: string,
    message: string,
    status = 500,
    isNetworkError = false,
    details?: Record<string, string>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.details = details;
  }
}

export interface ContactInquiryRecord {
  id: number;
  inquiryCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  subject: string;
  message: string;
  preferredPropertyId: number | null;
  status: 'new' | 'in_progress' | 'resolved' | 'archived';
  staffNotes: string | null;
  createdAt: string;
}

export interface PortalEntryStatus {
  isPortalRoute: boolean;
  setupPending: boolean;
  primaryAdminEmail?: string | null;
}

export interface AuthenticatedStaffSession {
  user: {
    id: number;
    email: string;
    fullName: string;
    isSuperAdmin: boolean;
    mustChangePassword: boolean;
    permissions: PermissionKey[];
  };
  csrfToken: string;
  securityPolicy?: SystemSettings;
}

export interface PublicSiteBootstrap {
  siteConfig: CmsSiteConfig | null;
  theme: CmsThemeConfig | null;
  media: CmsMediaItem[];
  redirects: CmsRedirectRule[];
}

export interface PublicBookingCreatedResult {
  bookingId: number;
  bookingCode: string;
  customerCode: string;
  securityCode: string | null;
  status: BookingRecord['status'];
  netRentPkr: number;
  securityDepositPkr: number;
  discountPkr: number;
  appliedOfferTitle: string | null;
  totalPayablePkr: number;
  outstandingBalancePkr: number;
  receiptUploadToken: string;
}

function getApiBaseUrl(): string {
  try {
    const envBase = (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_API_BASE_URL;
    if (envBase && envBase.trim() !== '') {
      return envBase.replace(/\/+$/, '');
    }
  } catch {
    // Node/test context without import.meta.env
  }
  return '/api';
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export function mapPropertyRow(r: Record<string, unknown>): PropertyRecord {
  const hero = String(r.hero_image ?? r.heroImage ?? '/assets/images/apartment-executive-suite.jpg');
  return {
    id: Number(r.id),
    code: String(r.code ?? ''),
    slug: String(r.slug ?? ''),
    name: String(r.name ?? ''),
    category: (r.category as PropertyRecord['category']) ?? 'furnished_apartment',
    floorLabel: String(r.floor_label ?? r.floorLabel ?? 'Floor 1'),
    genderPolicy: (r.gender_policy ?? r.genderPolicy ?? 'any') as PropertyRecord['genderPolicy'],
    bookingMode: (r.booking_mode ?? r.bookingMode ?? 'approval_required') as PropertyRecord['bookingMode'],
    pricingModel: (r.pricing_model ?? r.pricingModel ?? 'per_unit') as PropertyRecord['pricingModel'],
    supportedDurations: parseJsonField<StayDuration[]>(
      r.supported_durations_json ?? r.supportedDurations,
      ['monthly']
    ),
    minDailyRatePkr: r.min_daily_rate_pkr !== null && r.min_daily_rate_pkr !== undefined ? Number(r.min_daily_rate_pkr) : null,
    maxDailyRatePkr: r.max_daily_rate_pkr !== null && r.max_daily_rate_pkr !== undefined ? Number(r.max_daily_rate_pkr) : null,
    defaultWeeklyRatePkr: r.default_weekly_rate_pkr !== null && r.default_weekly_rate_pkr !== undefined ? Number(r.default_weekly_rate_pkr) : null,
    minMonthlyRatePkr: r.min_monthly_rate_pkr !== null && r.min_monthly_rate_pkr !== undefined ? Number(r.min_monthly_rate_pkr) : null,
    securityDepositPkr: Number(r.security_deposit_pkr ?? r.securityDepositPkr ?? 0),
    minOccupants: Number(r.min_occupants ?? r.minOccupants ?? 1),
    maxOccupants: Number(r.max_occupants ?? r.maxOccupants ?? 1),
    currentOccupancy: Number(r.current_occupancy ?? r.currentOccupancy ?? 0),
    attachedBath: Boolean(Number(r.attached_bath ?? r.attachedBath ?? 1)),
    furnished: Boolean(Number(r.furnished ?? 1)),
    amenities: parseJsonField<string[]>(r.amenities_json ?? r.amenities, []),
    summary: String(r.summary ?? ''),
    seoTitle: r.seo_title ? String(r.seo_title) : null,
    seoDescription: r.seo_description ? String(r.seo_description) : null,
    description: String(r.description ?? ''),
    heroImage: hero,
    galleryImages: parseJsonField<string[]>(r.gallery_images_json ?? r.galleryImages, [hero]),
    isActive: r.is_active === undefined ? true : Boolean(Number(r.is_active)),
    archivedAt: r.archived_at ? String(r.archived_at) : null,
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
  };
}

export function mapBookingRow(r: Record<string, unknown>): BookingRecord {
  const durationType = (r.duration_type ?? 'daily') as StayDuration;
  const checkIn = String(r.check_in_date ?? '');
  const checkOut = String(r.check_out_date ?? '');
  const d1 = new Date(`${checkIn}T00:00:00Z`).getTime();
  const d2 = new Date(`${checkOut}T00:00:00Z`).getTime();
  const nights = !Number.isNaN(d1) && !Number.isNaN(d2) && d2 > d1 ? Math.round((d2 - d1) / 86400000) : 1;

  return {
    id: Number(r.id),
    bookingCode: String(r.booking_code ?? ''),
    invoiceNumber: r.invoice_number ? String(r.invoice_number) : null,
    customerId: Number(r.customer_id ?? 0),
    customerCode: String(r.customer_code ?? ''),
    customerName: String(r.customer_name ?? ''),
    customerPhone: String(r.customer_phone ?? ''),
    customerEmail: r.customer_email ? String(r.customer_email) : null,
    propertyId: Number(r.property_id ?? 0),
    propertyName: String(r.property_name ?? ''),
    propertySlug: String(r.property_slug ?? ''),
    bookingModeApplied: (r.booking_mode_applied ?? 'approval_required') as BookingRecord['bookingModeApplied'],
    durationType,
    checkInDate: checkIn,
    checkOutDate: checkOut,
    occupants: Number(r.occupants ?? 1),
    status: (r.status ?? 'pending_approval') as BookingRecord['status'],
    paymentStatus: (r.payment_status ?? 'unpaid') as BookingRecord['paymentStatus'],
    pricing: {
      durationType,
      unitsCount: computeDurationUnits(durationType, nights),
      occupants: Number(r.occupants ?? 1),
      unitRatePkr: Number(r.unit_rate_pkr ?? 0),
      baseRentPkr: Number(r.base_rent_pkr ?? 0),
      discountPkr: Number(r.discount_pkr ?? 0),
      appliedOfferId: r.applied_offer_id ? Number(r.applied_offer_id) : null,
      appliedOfferTitle: r.applied_offer_title ? String(r.applied_offer_title) : null,
      netRentPkr: Number(r.net_rent_pkr ?? 0),
      securityDepositPkr: Number(r.security_deposit_pkr ?? 0),
      totalPayablePkr: Number(r.total_payable_pkr ?? 0),
      advancePaidPkr: Number(r.advance_paid_pkr ?? 0),
      outstandingBalancePkr: Number(r.outstanding_balance_pkr ?? 0),
    },
    receiptReference: r.receipt_reference ? String(r.receipt_reference) : null,
    receiptFileUrl: r.receipt_file_path ? `/api/v1/portal/files/${String(r.receipt_file_path)}` : null,
    securityCode: r.security_code ? String(r.security_code) : null,
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
  };
}

export function mapCustomerRow(r: Record<string, unknown>): CustomerRecord {
  return {
    id: Number(r.id),
    customerCode: String(r.customer_code ?? ''),
    fullName: String(r.full_name ?? ''),
    email: r.email ? String(r.email) : null,
    phone: String(r.phone ?? ''),
    cnicOrPassport: r.cnic_or_passport ? String(r.cnic_or_passport) : null,
    gender: (r.gender ?? 'unspecified') as CustomerRecord['gender'],
    isGuestBooking: Boolean(Number(r.is_guest_booking ?? 0)),
    emergencyContact: r.emergency_contact ? String(r.emergency_contact) : null,
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapAccountRow(r: Record<string, unknown>): FinancialAccount {
  return {
    id: Number(r.id),
    code: String(r.code ?? ''),
    name: String(r.name ?? ''),
    accountType: (r.account_type ?? 'bank_account') as FinancialAccount['accountType'],
    isLiabilityAccount: Boolean(Number(r.is_liability_account ?? 0)),
    bankName: r.bank_name ? String(r.bank_name) : null,
    accountNumberMasked: r.account_number_masked ? String(r.account_number_masked) : null,
    currentBalancePkr: Number(r.current_balance_pkr ?? 0),
    isActive: r.is_active === undefined ? true : Boolean(Number(r.is_active)),
  };
}

export function mapLedgerRow(r: Record<string, unknown>): LedgerTransaction {
  return {
    id: Number(r.id),
    transactionRef: String(r.transaction_ref ?? ''),
    idempotencyKey: String(r.idempotency_key ?? ''),
    entryType: (r.entry_type ?? 'rent_receipt') as LedgerTransaction['entryType'],
    accountId: Number(r.account_id ?? 0),
    accountName: String(r.account_name ?? ''),
    counterAccountId: r.counter_account_id ? Number(r.counter_account_id) : null,
    amountPkr: Number(r.amount_pkr ?? 0),
    direction: (r.direction ?? 'credit') as 'credit' | 'debit',
    isLiabilityMovement: Boolean(Number(r.is_liability_movement ?? 0)),
    customerCode: r.customer_code ? String(r.customer_code) : null,
    bookingCode: r.booking_code ? String(r.booking_code) : null,
    securityCode: r.security_code ? String(r.security_code) : null,
    description: String(r.description ?? ''),
    approvalState: (r.approval_state ?? 'not_required') as LedgerTransaction['approvalState'],
    approvedByEmail: r.approved_by_email ? String(r.approved_by_email) : null,
    createdByEmail: String(r.created_by_email ?? ''),
    occurredAt: String(r.occurred_at ?? ''),
  };
}

export function mapDepositRow(r: Record<string, unknown>): SecurityDepositRecord {
  return {
    id: Number(r.id),
    securityCode: String(r.security_code ?? ''),
    bookingCode: String(r.booking_code ?? ''),
    customerCode: String(r.customer_code ?? ''),
    customerName: String(r.customer_name ?? ''),
    propertyName: String(r.property_name ?? 'Residency Unit'),
    receivedAmountPkr: Number(r.received_amount_pkr ?? 0),
    deductionAmountPkr: Number(r.deduction_amount_pkr ?? 0),
    refundedAmountPkr: Number(r.refunded_amount_pkr ?? 0),
    refundableBalancePkr: Number(r.refundable_balance_pkr ?? 0),
    status: (r.status ?? 'held_liability') as SecurityDepositRecord['status'],
    deductionReason: r.deduction_reason ? String(r.deduction_reason) : null,
    refundApprovalState: (r.refund_approval_state ?? 'not_required') as SecurityDepositRecord['refundApprovalState'],
    receivedAccountId: Number(r.received_account_id ?? 3),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapReviewRow(r: Record<string, unknown>): GuestReviewRecord {
  const rawRating = Math.max(1, Math.min(5, Number(r.rating ?? 5))) as 1 | 2 | 3 | 4 | 5;
  return {
    id: Number(r.id),
    guestName: String(r.guest_name ?? ''),
    rating: rawRating,
    reviewText: String(r.review_text ?? ''),
    stayUnitLabel: String(r.stay_unit_label ?? ''),
    reviewDate: String(r.review_date ?? ''),
    isApproved: r.is_approved === undefined ? true : Boolean(Number(r.is_approved)),
    isPublished: r.is_published === undefined ? true : Boolean(Number(r.is_published)),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
  };
}

export function mapOfferRow(r: Record<string, unknown>): SeasonalOfferRecord {
  return {
    id: Number(r.id),
    slug: String(r.slug ?? ''),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    bannerImageUrl: String(r.banner_image_url ?? ''),
    applicablePropertyIds: parseJsonField<number[]>(r.applicable_property_ids_json, []).map(Number),
    discountType: (r.discount_type ?? 'percentage') as SeasonalOfferRecord['discountType'],
    discountValue: Number(r.discount_value ?? 0),
    promoPricePkr: r.promo_price_pkr !== null && r.promo_price_pkr !== undefined ? Number(r.promo_price_pkr) : null,
    startDate: String(r.start_date ?? ''),
    expiryDate: String(r.expiry_date ?? ''),
    termsText: String(r.terms_text ?? ''),
    isEnabled: r.is_enabled === undefined ? true : Boolean(Number(r.is_enabled)),
    isPublished: r.is_published === undefined ? true : Boolean(Number(r.is_published)),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
  };
}

export function mapMediaRow(r: Record<string, unknown>): CmsMediaItem {
  return {
    id: r.id !== undefined && r.id !== null ? String(r.id) : String(r.media_uid ?? ''),
    title: String(r.title ?? ''),
    url: String(r.media_url ?? ''),
    mediaType: (r.media_type ?? 'image') as 'image' | 'video',
    altText: String(r.alt_text ?? ''),
    description: String(r.description ?? ''),
    isCover: Boolean(Number(r.is_cover ?? 0)),
    isPublic: r.is_public === undefined ? true : Boolean(Number(r.is_public)),
    sortOrder: Number(r.sort_order ?? 10),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapStaffRow(r: Record<string, unknown>, roles: RoleDefinition[]): StaffUser {
  const roleSlugs = String(r.role_slugs ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const isSuper = Boolean(Number(r.is_super_admin ?? 0)) || roleSlugs.includes('super_admin');
  const perms = new Set<PermissionKey>();
  if (isSuper) {
    for (const role of roles) {
      for (const p of role.permissions) perms.add(p);
    }
  } else {
    for (const slug of roleSlugs) {
      const def = roles.find((role) => role.slug === slug);
      if (def) for (const p of def.permissions) perms.add(p);
    }
  }
  return {
    id: Number(r.id),
    email: String(r.email ?? ''),
    fullName: String(r.full_name ?? ''),
    isSuperAdmin: isSuper,
    isActive: Boolean(Number(r.is_active ?? 1)),
    mustChangePassword: Boolean(Number(r.must_change_password ?? 0)),
    passwordInitialized: true,
    roles: roleSlugs.length > 0 ? roleSlugs : isSuper ? ['super_admin'] : [],
    directPermissions: [],
    effectivePermissions: Array.from(perms),
    lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
  };
}

export function mapRoleRow(r: Record<string, unknown>): RoleDefinition {
  const perms = String(r.permission_keys ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as PermissionKey[];
  return {
    id: Number(r.id),
    slug: String(r.slug ?? ''),
    name: String(r.name ?? ''),
    description: String(r.description ?? ''),
    permissions: perms,
  };
}

export function mapSessionRow(r: Record<string, unknown>, currentEmail?: string): AuthSessionInfo {
  return {
    sessionId: String(r.id ?? ''),
    userId: Number(r.user_id ?? 0),
    email: String(r.email ?? ''),
    deviceLabel: String(r.device_label ?? 'Web Browser'),
    ipAddress: String(r.ip_address ?? ''),
    issuedAt: String(r.issued_at ?? ''),
    expiresAt: String(r.expires_at ?? ''),
    revokedAt: r.revoked_at ? String(r.revoked_at) : null,
    isCurrent: !r.revoked_at && Boolean(currentEmail && r.email === currentEmail),
  };
}

export function mapAuditLogRow(r: Record<string, unknown>): AuditLogEntry {
  return {
    id: Number(r.id),
    actorEmail: String(r.actor_email ?? ''),
    action: String(r.action ?? ''),
    entityType: String(r.entity_type ?? ''),
    entityRef: String(r.entity_ref ?? ''),
    summary: String(r.summary ?? ''),
    ipAddress: String(r.ip_address ?? ''),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapInquiryRow(r: Record<string, unknown>): ContactInquiryRecord {
  return {
    id: Number(r.id),
    inquiryCode: String(r.inquiry_code ?? ''),
    fullName: String(r.full_name ?? ''),
    phone: String(r.phone ?? ''),
    email: r.email ? String(r.email) : null,
    subject: String(r.subject ?? ''),
    message: String(r.message ?? ''),
    preferredPropertyId: r.preferred_property_id ? Number(r.preferred_property_id) : null,
    status: (r.status ?? 'new') as ContactInquiryRecord['status'],
    staffNotes: r.staff_notes ? String(r.staff_notes) : null,
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapVendorRow(r: Record<string, unknown>): VendorRecord {
  return {
    id: Number(r.id),
    name: String(r.name ?? ''),
    category: String(r.category ?? ''),
    phone: String(r.phone ?? ''),
    bankDetails: r.bank_details ? String(r.bank_details) : null,
    isActive: r.is_active === undefined ? true : Boolean(Number(r.is_active)),
    createdAt: String(r.created_at ?? ''),
  };
}

class ResidencyApiClient {
  private csrfToken = '';

  setCsrfToken(token: string): void {
    this.csrfToken = token;
  }

  getCsrfToken(): string {
    return this.csrfToken;
  }

  private async request<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      body?: unknown;
      formData?: FormData;
      timeoutMs?: number;
    } = {}
  ): Promise<T> {
    const method = options.method ?? 'GET';
    const url = `${getApiBaseUrl()}/${path.replace(/^\/+/, '')}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

    const headers: Record<string, string> = {};
    if (!options.formData && options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        credentials: 'include',
        headers,
        body: options.formData
          ? options.formData
          : options.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new ApiClientError(
        'NETWORK_UNAVAILABLE',
        isAbort
          ? 'The server took too long to respond. Please check your connection and try again.'
          : 'Unable to reach the backend server. Ensure the PHP API service is running.',
        0,
        true
      );
    }
    clearTimeout(timer);

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      const unreachable =
        response.status === 200 ||
        response.status === 404 ||
        response.status >= 502 ||
        contentType.includes('text/html');
      throw new ApiClientError(
        'INVALID_BACKEND_RESPONSE',
        unreachable
          ? 'Unable to reach the live PHP backend API service.'
          : `Backend API returned non-JSON response (HTTP ${response.status}).`,
        response.status,
        unreachable
      );
    }

    let json: { ok?: boolean; data?: T; error?: { code?: string; message?: string; details?: Record<string, string> } };
    try {
      json = (await response.json()) as typeof json;
    } catch {
      throw new ApiClientError('PARSE_ERROR', 'Malformed server JSON response.', response.status);
    }

    if (!response.ok || !json.ok) {
      throw new ApiClientError(
        json.error?.code ?? 'API_ERROR',
        json.error?.message ?? `Request failed (HTTP ${response.status}).`,
        response.status,
        false,
        json.error?.details
      );
    }

    return json.data as T;
  }

  // ---- PUBLIC ENDPOINTS ----

  async getPublicSite(): Promise<PublicSiteBootstrap> {
    const raw = await this.request<{
      siteConfig: CmsSiteConfig | null;
      theme: CmsThemeConfig | null;
      media: Array<Record<string, unknown>>;
      redirects: Array<Record<string, unknown>>;
    }>('v1/public/site');
    return {
      siteConfig: raw.siteConfig
        ? { ...INITIAL_CMS_CONFIG, ...raw.siteConfig, seo: { ...INITIAL_CMS_CONFIG.seo, ...(raw.siteConfig.seo ?? {}) } }
        : null,
      theme: raw.theme ? { ...INITIAL_THEME_CONFIG, ...raw.theme } : null,
      media: (raw.media ?? []).map(mapMediaRow),
      redirects: (raw.redirects ?? []).map((r) => ({
        id: String(r.id ?? ''),
        fromPath: String(r.from_path ?? ''),
        toPath: String(r.to_path ?? ''),
      })),
    };
  }

  async getPublicProperties(): Promise<PropertyRecord[]> {
    const res = await this.request<{ properties: Array<Record<string, unknown>> }>('v1/public/properties');
    return (res.properties ?? []).map(mapPropertyRow);
  }

  async getPublicReviews(): Promise<GuestReviewRecord[]> {
    const res = await this.request<{ reviews: Array<Record<string, unknown>> }>('v1/public/reviews');
    return (res.reviews ?? []).map(mapReviewRow);
  }

  async getPublicOffers(): Promise<SeasonalOfferRecord[]> {
    const res = await this.request<{ offers: Array<Record<string, unknown>> }>('v1/public/offers');
    return (res.offers ?? []).map(mapOfferRow);
  }

  async checkPublicAvailability(params: {
    propertyId: number;
    checkInDate: string;
    checkOutDate: string;
    occupants: number;
  }): Promise<{ available: boolean; reason: string; remainingCapacity: number }> {
    const qs = new URLSearchParams({
      propertyId: String(params.propertyId),
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      occupants: String(params.occupants),
    });
    return this.request(`v1/public/bookings/availability?${qs.toString()}`);
  }

  async submitPublicBooking(payload: PublicBookingRequestPayload): Promise<PublicBookingCreatedResult> {
    return this.request<PublicBookingCreatedResult>('v1/public/bookings', {
      method: 'POST',
      body: payload,
    });
  }

  async uploadPublicReceipt(params: {
    bookingCode: string;
    token: string;
    file: File;
    receiptReference?: string;
  }): Promise<{ fileUid: string }> {
    const fd = new FormData();
    fd.append('bookingCode', params.bookingCode);
    fd.append('token', params.token);
    if (params.receiptReference) fd.append('receiptReference', params.receiptReference);
    fd.append('receipt', params.file);
    return this.request('v1/public/bookings/receipt-upload', { method: 'POST', formData: fd });
  }

  async submitContactInquiry(payload: {
    fullName: string;
    phone: string;
    email?: string;
    subject: string;
    message: string;
    preferredPropertyId?: number | null;
  }): Promise<{ inquiryCode: string }> {
    return this.request('v1/public/inquiries', { method: 'POST', body: payload });
  }

  // ---- AUTH ENDPOINTS ----

  async checkPortalEntry(path: string): Promise<PortalEntryStatus> {
    const qs = new URLSearchParams({ path });
    return this.request<PortalEntryStatus>(`v1/auth/portal-entry?${qs.toString()}`);
  }

  async firstTimeSetup(email: string, password: string): Promise<AuthenticatedStaffSession> {
    const res = await this.request<AuthenticatedStaffSession>('v1/auth/first-time-setup', {
      method: 'POST',
      body: { email, password },
    });
    if (res.csrfToken) this.setCsrfToken(res.csrfToken);
    return res;
  }

  async login(email: string, password: string, deviceLabel = 'Management Portal'): Promise<AuthenticatedStaffSession> {
    const res = await this.request<AuthenticatedStaffSession>('v1/auth/login', {
      method: 'POST',
      body: { email, password, deviceLabel },
    });
    if (res.csrfToken) this.setCsrfToken(res.csrfToken);
    return res;
  }

  async getMe(): Promise<AuthenticatedStaffSession> {
    const res = await this.request<AuthenticatedStaffSession>('v1/auth/me');
    if (res.csrfToken) this.setCsrfToken(res.csrfToken);
    return res;
  }

  async logout(): Promise<void> {
    try {
      await this.request('v1/auth/logout', { method: 'POST', body: {} });
    } finally {
      this.setCsrfToken('');
    }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.request('v1/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  }

  // ---- PORTAL PROPERTIES & CUSTOMERS ----

  async getPortalProperties(includeArchived = true): Promise<PropertyRecord[]> {
    const res = await this.request<{ properties: Array<Record<string, unknown>> }>(
      `v1/portal/properties${includeArchived ? '?includeArchived=1' : ''}`
    );
    return (res.properties ?? []).map(mapPropertyRow);
  }

  async createProperty(payload: Partial<PropertyRecord>): Promise<{ id: number; slug: string }> {
    return this.request('v1/portal/properties', { method: 'POST', body: payload });
  }

  async updateProperty(id: number, payload: Partial<PropertyRecord>): Promise<void> {
    await this.request(`v1/portal/properties/${id}`, { method: 'PUT', body: payload });
  }

  async archiveProperty(id: number): Promise<void> {
    await this.request(`v1/portal/properties/${id}`, { method: 'DELETE' });
  }

  async getCustomers(search = ''): Promise<{ customers: CustomerRecord[]; total: number }> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await this.request<{ customers: Array<Record<string, unknown>>; total: number }>(
      `v1/portal/customers${qs}`
    );
    return { customers: (res.customers ?? []).map(mapCustomerRow), total: res.total ?? 0 };
  }

  async createCustomer(payload: {
    fullName: string;
    phone: string;
    email?: string;
    cnicOrPassport?: string;
    gender?: 'male' | 'female' | 'unspecified';
    emergencyContact?: string;
  }): Promise<{ id: number; customerCode: string }> {
    return this.request('v1/portal/customers', { method: 'POST', body: payload });
  }

  async updateCustomer(
    customerCode: string,
    payload: Partial<CustomerRecord>
  ): Promise<void> {
    await this.request(`v1/portal/customers/${encodeURIComponent(customerCode)}`, {
      method: 'PUT',
      body: payload,
    });
  }

  async getCustomerHistory(customerCode: string): Promise<{
    customer: CustomerRecord;
    bookings: BookingRecord[];
    deposits: SecurityDepositRecord[];
    transactions: LedgerTransaction[];
  }> {
    const res = await this.request<{
      customer: Record<string, unknown>;
      bookings: Array<Record<string, unknown>>;
      deposits: Array<Record<string, unknown>>;
      transactions: Array<Record<string, unknown>>;
    }>(`v1/portal/customers/${encodeURIComponent(customerCode)}`);
    return {
      customer: mapCustomerRow(res.customer),
      bookings: (res.bookings ?? []).map(mapBookingRow),
      deposits: (res.deposits ?? []).map(mapDepositRow),
      transactions: (res.transactions ?? []).map(mapLedgerRow),
    };
  }

  // ---- PORTAL BOOKINGS ----

  async getPortalBookings(filters: {
    status?: string;
    paymentStatus?: string;
    search?: string;
  } = {}): Promise<{ bookings: BookingRecord[]; total: number }> {
    const qs = new URLSearchParams();
    if (filters.status) qs.set('status', filters.status);
    if (filters.paymentStatus) qs.set('paymentStatus', filters.paymentStatus);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await this.request<{ bookings: Array<Record<string, unknown>>; total: number }>(
      `v1/portal/bookings${suffix}`
    );
    return { bookings: (res.bookings ?? []).map(mapBookingRow), total: res.total ?? 0 };
  }

  async createPortalBooking(
    payload: PublicBookingRequestPayload & {
      customerCode?: string;
      forceConfirm?: boolean;
      markVerifiedOnCreate?: boolean;
    }
  ): Promise<PublicBookingCreatedResult> {
    return this.request('v1/portal/bookings', { method: 'POST', body: payload });
  }

  async modifyBooking(
    bookingCode: string,
    payload: {
      checkInDate?: string;
      checkOutDate?: string;
      durationType?: StayDuration;
      occupants?: number;
      notes?: string;
    }
  ): Promise<{ bookingCode: string; totalPayablePkr: number; outstandingBalancePkr: number }> {
    return this.request(`v1/portal/bookings/${encodeURIComponent(bookingCode)}`, {
      method: 'PUT',
      body: payload,
    });
  }

  async performBookingAction(
    bookingCode: string,
    action: 'approve' | 'reject' | 'cancel' | 'check-in' | 'check-out' | 'verify-payment',
    payload: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    return this.request(`v1/portal/bookings/${encodeURIComponent(bookingCode)}/${action}`, {
      method: 'POST',
      body: payload,
    });
  }

  // ---- PORTAL FINANCE, VENDORS & DEPOSITS ----

  async getAccounts(): Promise<FinancialAccount[]> {
    const res = await this.request<{ accounts: Array<Record<string, unknown>> }>('v1/portal/finance/accounts');
    return (res.accounts ?? []).map(mapAccountRow);
  }

  async createAccount(payload: {
    code: string;
    name: string;
    accountType: FinancialAccount['accountType'];
    bankName?: string;
    accountNumberMasked?: string;
    openingBalancePkr?: number;
  }): Promise<{ id: number; code: string }> {
    return this.request('v1/portal/finance/accounts', { method: 'POST', body: payload });
  }

  async getLedger(filters: { accountId?: string; entryType?: string; search?: string } = {}): Promise<{
    transactions: LedgerTransaction[];
    total: number;
  }> {
    const qs = new URLSearchParams();
    if (filters.accountId) qs.set('accountId', filters.accountId);
    if (filters.entryType) qs.set('entryType', filters.entryType);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await this.request<{ transactions: Array<Record<string, unknown>>; total: number }>(
      `v1/portal/finance/ledger${suffix}`
    );
    return { transactions: (res.transactions ?? []).map(mapLedgerRow), total: res.total ?? 0 };
  }

  async getFinanceReports(fromDate?: string, toDate?: string): Promise<FinanceReportsSummary> {
    const qs = new URLSearchParams();
    if (fromDate) qs.set('fromDate', fromDate);
    if (toDate) qs.set('toDate', toDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request(`v1/portal/finance/reports${suffix}`);
  }

  async recordIncome(payload: {
    accountId: number;
    amountPkr: number;
    entryType?: 'rent_receipt' | 'other_income';
    description: string;
  }): Promise<{ transactionRef: string }> {
    return this.request('v1/portal/finance/income', { method: 'POST', body: payload });
  }

  async recordExpense(payload: {
    accountId: number;
    amountPkr: number;
    vendorId?: number | null;
    description: string;
  }): Promise<{ transactionRef: string }> {
    return this.request('v1/portal/finance/expense', { method: 'POST', body: payload });
  }

  async transferBetweenAccounts(payload: {
    fromAccountId: number;
    toAccountId: number;
    amountPkr: number;
    description: string;
  }): Promise<{ debitRef: string; creditRef: string }> {
    return this.request('v1/portal/finance/transfer', { method: 'POST', body: payload });
  }

  async reconcileAccount(payload: {
    accountId: number;
    actualBalancePkr: number;
    notes: string;
  }): Promise<{ variancePkr: number }> {
    return this.request('v1/portal/finance/reconcile', { method: 'POST', body: payload });
  }

  async getVendors(): Promise<VendorRecord[]> {
    const res = await this.request<{ vendors: Array<Record<string, unknown>> }>('v1/portal/vendors');
    return (res.vendors ?? []).map(mapVendorRow);
  }

  async createVendor(payload: { name: string; category: string; phone: string; bankDetails?: string }): Promise<{ id: number }> {
    return this.request('v1/portal/vendors', { method: 'POST', body: payload });
  }

  async updateVendor(
    id: number,
    payload: { name?: string; category?: string; phone?: string; bankDetails?: string; isActive?: boolean }
  ): Promise<void> {
    await this.request(`v1/portal/vendors/${id}`, { method: 'PUT', body: payload });
  }

  async getDeposits(): Promise<SecurityDepositRecord[]> {
    const res = await this.request<{ deposits: Array<Record<string, unknown>> }>('v1/portal/deposits');
    return (res.deposits ?? []).map(mapDepositRow);
  }

  async getCustomerDepositStatement(customerCode: string): Promise<{
    customer: CustomerRecord;
    deposits: SecurityDepositRecord[];
  }> {
    const res = await this.request<{
      customer: Record<string, unknown>;
      deposits: Array<Record<string, unknown>>;
    }>(`v1/portal/deposits/customer/${encodeURIComponent(customerCode)}`);
    return {
      customer: mapCustomerRow(res.customer),
      deposits: (res.deposits ?? []).map(mapDepositRow),
    };
  }

  async processDepositAction(
    securityCode: string,
    action: 'refund' | 'deduct' | 'transfer-revenue',
    payload: { amountPkr: number; reason: string; targetAccountId?: number }
  ): Promise<Record<string, unknown>> {
    return this.request(`v1/portal/deposits/${encodeURIComponent(securityCode)}/${action}`, {
      method: 'POST',
      body: payload,
    });
  }

  // ---- STAFF, ROLES, SESSIONS, SETTINGS, LOGS, INQUIRIES ----

  async getRoles(): Promise<RoleDefinition[]> {
    const res = await this.request<{ roles: Array<Record<string, unknown>> }>('v1/portal/roles');
    return (res.roles ?? []).map(mapRoleRow);
  }

  async getStaffUsers(roles: RoleDefinition[]): Promise<StaffUser[]> {
    const res = await this.request<{ staffUsers: Array<Record<string, unknown>> }>('v1/portal/staff');
    return (res.staffUsers ?? []).map((u) => mapStaffRow(u, roles));
  }

  async createStaffUser(payload: {
    email: string;
    fullName: string;
    password: string;
    roles: string[];
    mustChangePassword?: boolean;
  }): Promise<{ id: number }> {
    return this.request('v1/portal/staff', { method: 'POST', body: payload });
  }

  async updateStaffUser(
    id: number,
    payload: { fullName?: string; roles?: string[]; isActive?: boolean }
  ): Promise<void> {
    await this.request(`v1/portal/staff/${id}`, { method: 'PUT', body: payload });
  }

  async deleteStaffUser(id: number): Promise<void> {
    await this.request(`v1/portal/staff/${id}`, { method: 'DELETE' });
  }

  async getSessions(currentEmail?: string): Promise<AuthSessionInfo[]> {
    const res = await this.request<{ sessions: Array<Record<string, unknown>> }>('v1/portal/sessions');
    return (res.sessions ?? []).map((s) => mapSessionRow(s, currentEmail));
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.request('v1/portal/sessions/revoke', { method: 'POST', body: { sessionId } });
  }

  async getPortalSettings(): Promise<SystemSettings> {
    const res = await this.request<{ settings: SystemSettings }>('v1/portal/settings');
    return res.settings;
  }

  async updatePortalSettings(payload: SystemSettings): Promise<SystemSettings> {
    return this.request('v1/portal/settings', { method: 'PUT', body: payload });
  }

  async getInquiries(): Promise<ContactInquiryRecord[]> {
    const res = await this.request<{ inquiries: Array<Record<string, unknown>> }>('v1/portal/inquiries');
    return (res.inquiries ?? []).map(mapInquiryRow);
  }

  async updateInquiry(inquiryCode: string, payload: { status: string; staffNotes?: string }): Promise<void> {
    await this.request(`v1/portal/inquiries/${encodeURIComponent(inquiryCode)}`, {
      method: 'PUT',
      body: payload,
    });
  }

  async getAuditLogs(): Promise<AuditLogEntry[]> {
    const res = await this.request<{ auditLogs: Array<Record<string, unknown>> }>('v1/portal/audit-logs');
    return (res.auditLogs ?? []).map(mapAuditLogRow);
  }

  async exportBackup(): Promise<Record<string, unknown>> {
    return this.request('v1/portal/backup');
  }

  async uploadFile(
    file: File,
    category: 'receipt' | 'cms_media' | 'document',
    entityType?: string,
    entityRef?: string
  ): Promise<{ fileUid: string; downloadUrl: string; originalName: string }> {
    const fd = new FormData();
    fd.append('category', category);
    if (entityType) fd.append('entityType', entityType);
    if (entityRef) fd.append('entityRef', entityRef);
    fd.append('file', file);
    return this.request('v1/portal/uploads', { method: 'POST', formData: fd });
  }

  // ---- CMS, THEME, MEDIA, SEO, REVIEWS, OFFERS ----

  async getPortalReviews(): Promise<GuestReviewRecord[]> {
    const res = await this.request<{ reviews: Array<Record<string, unknown>> }>('v1/cms/reviews');
    return (res.reviews ?? []).map(mapReviewRow);
  }

  async createReview(payload: Omit<GuestReviewRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<{ id: number }> {
    return this.request('v1/cms/reviews', { method: 'POST', body: payload });
  }

  async updateReview(id: number, payload: Partial<GuestReviewRecord>): Promise<void> {
    await this.request(`v1/cms/reviews/${id}`, { method: 'PUT', body: payload });
  }

  async deleteReview(id: number): Promise<void> {
    await this.request(`v1/cms/reviews/${id}`, { method: 'DELETE' });
  }

  async getPortalOffers(): Promise<SeasonalOfferRecord[]> {
    const res = await this.request<{ offers: Array<Record<string, unknown>> }>('v1/cms/offers');
    return (res.offers ?? []).map(mapOfferRow);
  }

  async createOffer(payload: Omit<SeasonalOfferRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<{ id: number }> {
    return this.request('v1/cms/offers', { method: 'POST', body: payload });
  }

  async updateOffer(id: number, payload: Partial<SeasonalOfferRecord>): Promise<void> {
    await this.request(`v1/cms/offers/${id}`, { method: 'PUT', body: payload });
  }

  async deleteOffer(id: number): Promise<void> {
    await this.request(`v1/cms/offers/${id}`, { method: 'DELETE' });
  }

  async getThemeVersions(): Promise<Array<{ versionId: string; label: string; theme: CmsThemeConfig; isPublished: boolean; isDraft: boolean; createdAt: string }>> {
    const res = await this.request<{ versions: Array<Record<string, unknown>> }>('v1/cms/theme');
    return (res.versions ?? []).map((v) => ({
      versionId: String(v.version_id ?? ''),
      label: String(v.label ?? ''),
      theme: parseJsonField<CmsThemeConfig>(v.theme_json, INITIAL_THEME_CONFIG),
      isPublished: Boolean(Number(v.is_published ?? 0)),
      isDraft: Boolean(Number(v.is_draft ?? 0)),
      createdAt: String(v.created_at ?? ''),
    }));
  }

  async saveTheme(theme: CmsThemeConfig, label: string, publish: boolean): Promise<{ versionId: string; published: boolean }> {
    return this.request('v1/cms/theme', { method: 'POST', body: { theme, label, publish } });
  }

  async getCmsMedia(): Promise<CmsMediaItem[]> {
    const res = await this.request<{ media: Array<Record<string, unknown>> }>('v1/cms/media');
    return (res.media ?? []).map(mapMediaRow);
  }

  async addCmsMedia(payload: {
    title: string;
    url: string;
    mediaType?: 'image' | 'video';
    altText?: string;
    description?: string;
    isCover?: boolean;
    isPublic?: boolean;
    sortOrder?: number;
  }): Promise<{ id: number; mediaUid: string }> {
    return this.request('v1/cms/media', { method: 'POST', body: payload });
  }

  async updateCmsMedia(id: number | string, payload: Partial<CmsMediaItem>): Promise<void> {
    await this.request(`v1/cms/media/${id}`, { method: 'PUT', body: payload });
  }

  async deleteCmsMedia(id: number | string): Promise<void> {
    await this.request(`v1/cms/media/${id}`, { method: 'DELETE' });
  }

  async updateSeoRedirects(redirects: CmsRedirectRule[]): Promise<void> {
    await this.request('v1/cms/seo', { method: 'PUT', body: { redirects } });
  }

  async getPortalCmsState(): Promise<{
    publishedSiteConfig: CmsSiteConfig | null;
    latestDraft: { versionId: string; summary: string; payload: { siteSettings?: CmsSiteConfig } | null; createdAt: string } | null;
    deployments: DeploymentRelease[];
  }> {
    const res = await this.request<{
      publishedSiteConfig: CmsSiteConfig | null;
      latestDraft: { versionId: string; summary: string; payload: { siteSettings?: CmsSiteConfig } | null; createdAt: string } | null;
      deployments: Array<Record<string, unknown>>;
    }>('v1/portal/cms/state');
    return {
      publishedSiteConfig: res.publishedSiteConfig,
      latestDraft: res.latestDraft,
      deployments: (res.deployments ?? []).map((d) => ({
        versionTag: String(d.version_tag ?? ''),
        manifestHashSha256: String(d.manifest_hash_sha256 ?? ''),
        method: (d.method ?? 'direct_api') as DeploymentRelease['method'],
        publishedByEmail: String(d.published_by_email ?? ''),
        summary: String(d.summary ?? ''),
        filesCount: Number(d.files_count ?? 1),
        backupArchiveRef: String(d.backup_archive_ref ?? ''),
        status: (d.status ?? 'active') as DeploymentRelease['status'],
        publishedAt: String(d.published_at ?? ''),
      })),
    };
  }

  async saveCmsDraft(siteSettings: CmsSiteConfig, summary = 'CMS Draft'): Promise<{ versionId: string }> {
    return this.request('v1/portal/cms/draft', {
      method: 'POST',
      body: { siteSettings, pages: [], summary },
    });
  }

  async publishCmsPackage(siteSettings: CmsSiteConfig, versionTag: string, summary: string): Promise<Record<string, unknown>> {
    const serialized = JSON.stringify(siteSettings);
    // Compute deterministic SHA-256 hex digest using Web Crypto if available
    let sha256 = '0'.repeat(64);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized));
      sha256 = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return this.request('v1/cms/publish', {
      method: 'POST',
      body: {
        manifest: {
          versionTag,
          summary,
          files: [{ path: 'site-config.json', sha256 }],
        },
        payload: {
          siteSettings,
          pages: [],
        },
      },
    });
  }

  async rollbackCmsDeployment(versionTag: string): Promise<Record<string, unknown>> {
    return this.request('v1/cms/rollback', { method: 'POST', body: { versionTag } });
  }
}

export const apiClient = new ResidencyApiClient();
