import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Edit3,
  FileText,
  Globe,
  Inbox,
  Landmark,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  INITIAL_CMS_CONFIG,
  INITIAL_THEME_CONFIG,
} from '../../../shared/data/initialInventory';
import type {
  AuditLogEntry,
  AuthSessionInfo,
  BookingRecord,
  BookingMode,
  CmsMediaItem,
  CmsSiteConfig,
  CmsThemeConfig,
  CustomerRecord,
  DeploymentRelease,
  FinanceReportsSummary,
  FinancialAccount,
  GuestReviewRecord,
  LedgerTransaction,
  PermissionKey,
  PropertyCategory,
  PropertyRecord,
  RoleDefinition,
  SeasonalOfferRecord,
  SecurityDepositRecord,
  StaffUser,
  StayDuration,
  SystemSettings,
  VendorRecord,
} from '../../../shared/types';
import {
  ApiClientError,
  apiClient,
  type AuthenticatedStaffSession,
  type ContactInquiryRecord,
} from '../../../shared/services/apiClient';
import { formatPkr } from '../../../shared/utilities/pricing';
import { PortalAuthGate } from './components/PortalAuthGate';
import { WebsiteControlCenter } from './components/WebsiteControlCenter';
import { StaffAccessManager } from './components/StaffAccessManager';
import { PortalSettingsManager } from './components/PortalSettingsManager';
import type { ThemeVersionRecord } from './components/ThemeStudioPanel';

type PortalTab =
  | 'overview'
  | 'properties'
  | 'bookings'
  | 'customers'
  | 'finance'
  | 'inquiries'
  | 'cms'
  | 'staff_rbac'
  | 'settings'
  | 'audit';

interface ManagementPortalAppProps {
  portalRouteSlug: string;
  setupPending: boolean;
  backendOffline: boolean;
  session: AuthenticatedStaffSession | null;
  officialLogoPath: string;
  onSessionEstablished: (nextSession: AuthenticatedStaffSession) => void;
  onLogout: () => Promise<void> | void;
  onNavigate: (path: string) => void;
  onPublicDataChanged: () => Promise<void>;
  onPortalSlugChanged: (nextSlug: string) => void;
}

function getErr(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export const ManagementPortalApp: React.FC<ManagementPortalAppProps> = ({
  portalRouteSlug,
  setupPending,
  backendOffline,
  session,
  officialLogoPath,
  onSessionEstablished,
  onLogout,
  onNavigate,
  onPublicDataChanged,
  onPortalSlugChanged,
}) => {
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Core loaded datasets
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [ledger, setLedger] = useState<LedgerTransaction[]>([]);
  const [financeReports, setFinanceReports] = useState<FinanceReportsSummary | null>(null);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [deposits, setDeposits] = useState<SecurityDepositRecord[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiryRecord[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    portalRouteSlug,
    sessionTtlMinutes: 480,
    idleTimeoutMinutes: 60,
    maxFailedLoginAttempts: 5,
    lockoutMinutes: 15,
  });

  // CMS & Theme state
  const [publishedCmsConfig, setPublishedCmsConfig] = useState<CmsSiteConfig>(INITIAL_CMS_CONFIG);
  const [draftCmsConfig, setDraftCmsConfig] = useState<CmsSiteConfig>(INITIAL_CMS_CONFIG);
  const [deployments, setDeployments] = useState<DeploymentRelease[]>([]);
  const [reviews, setReviews] = useState<GuestReviewRecord[]>([]);
  const [offers, setOffers] = useState<SeasonalOfferRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<CmsMediaItem[]>([]);
  const [publishedTheme, setPublishedTheme] = useState<CmsThemeConfig>(INITIAL_THEME_CONFIG);
  const [themeVersions, setThemeVersions] = useState<ThemeVersionRecord[]>([]);

  // Filters
  const [bookingFilterStatus, setBookingFilterStatus] = useState('');
  const [bookingFilterPayment, setBookingFilterPayment] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [ledgerFilterAccount, setLedgerFilterAccount] = useState('');
  const [ledgerFilterType, setLedgerFilterType] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');

  // Property create / edit state
  const [showPropForm, setShowPropForm] = useState(false);
  const [editingPropertyId, setEditingPropertyId] = useState<number | null>(null);
  const [propCode, setPropCode] = useState('');
  const [propName, setPropName] = useState('');
  const [propCategory, setPropCategory] = useState<PropertyCategory>('single_room');
  const [propFloor, setPropFloor] = useState('1st Floor');
  const [propGender, setPropGender] = useState<'any' | 'female' | 'male'>('any');
  const [propBookingMode, setPropBookingMode] = useState<BookingMode>('approval_required');
  const [propPricingModel, setPropPricingModel] = useState<'per_unit' | 'per_person'>('per_unit');
  const [propDurations, setPropDurations] = useState<StayDuration[]>(['daily', 'weekly', 'monthly']);
  const [propDailyMin, setPropDailyMin] = useState('5500');
  const [propWeekly, setPropWeekly] = useState('30000');
  const [propMonthlyMin, setPropMonthlyMin] = useState('95000');
  const [propDeposit, setPropDeposit] = useState('15000');
  const [propMaxOcc, setPropMaxOcc] = useState('2');
  const [confirmArchivePropId, setConfirmArchivePropId] = useState<number | null>(null);

  // Booking Create / Modify / Verify / Cancel Modals
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [nbPropId, setNbPropId] = useState<number>(1);
  const [nbDuration, setNbDuration] = useState<StayDuration>('monthly');
  const [nbCheckIn, setNbCheckIn] = useState(new Date().toISOString().slice(0, 10));
  const [nbCheckOut, setNbCheckOut] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [nbOccupants, setNbOccupants] = useState(1);
  const [nbCustomerCode, setNbCustomerCode] = useState('');
  const [nbFullName, setNbFullName] = useState('');
  const [nbPhone, setNbPhone] = useState('');
  const [nbEmail, setNbEmail] = useState('');
  const [nbForceConfirm, setNbForceConfirm] = useState(false);

  const [modifyingBooking, setModifyingBooking] = useState<BookingRecord | null>(null);
  const [modCheckIn, setModCheckIn] = useState('');
  const [modCheckOut, setModCheckOut] = useState('');
  const [modOccupants, setModOccupants] = useState(1);
  const [modNotes, setModNotes] = useState('');

  const [verifyingBooking, setVerifyingBooking] = useState<BookingRecord | null>(null);
  const [verifyAccountId, setVerifyAccountId] = useState<number>(1);
  const [verifyAmountPkr, setVerifyAmountPkr] = useState<string>('');
  const [verifyDecision, setVerifyDecision] = useState<'verify' | 'reject'>('verify');

  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [cancelReasonByCode, setCancelReasonByCode] = useState<Record<string, string>>({});
  const [cancelingCode, setCancelingCode] = useState<string | null>(null);

  // Customer Create/Edit & 360 Drawer
  const [showCustomerForm, setShowCustomerForm] = useState(false);
  const [editingCustomerCode, setEditingCustomerCode] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custCnic, setCustCnic] = useState('');
  const [custGender, setCustGender] = useState<'male' | 'female' | 'unspecified'>('unspecified');
  const [custEmergency, setCustEmergency] = useState('');
  const [customerDrawer, setCustomerDrawer] = useState<{
    customer: CustomerRecord;
    bookings: BookingRecord[];
    deposits: SecurityDepositRecord[];
    transactions: LedgerTransaction[];
  } | null>(null);

  // Finance Forms
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [newAccCode, setNewAccCode] = useState('');
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<FinancialAccount['accountType']>('bank_account');
  const [newAccBank, setNewAccBank] = useState('');
  const [newAccOpenBal, setNewAccOpenBal] = useState('0');

  const [reconcilingAcc, setReconcilingAcc] = useState<FinancialAccount | null>(null);
  const [reconcileActual, setReconcileActual] = useState('');
  const [reconcileNotes, setReconcileNotes] = useState('');

  const [incAccountId, setIncAccountId] = useState<number>(1);
  const [incAmount, setIncAmount] = useState('');
  const [incType, setIncType] = useState<'rent_receipt' | 'other_income'>('other_income');
  const [incDesc, setIncDesc] = useState('');

  const [expAccountId, setExpAccountId] = useState<number>(1);
  const [expVendorId, setExpVendorId] = useState<string>('');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorCat, setNewVendorCat] = useState('Maintenance');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorBank, setNewVendorBank] = useState('');

  const [xferFromId, setXferFromId] = useState<number>(2);
  const [xferToId, setXferToId] = useState<number>(1);
  const [xferAmount, setXferAmount] = useState('5000');
  const [xferDesc, setXferDesc] = useState('Bank to Front Desk petty cash replenishment');

  // Deposit action modal
  const [depositActionModal, setDepositActionModal] = useState<{
    deposit: SecurityDepositRecord;
    mode: 'refund' | 'deduct';
  } | null>(null);
  const [depActionAmt, setDepActionAmt] = useState('');
  const [depActionReason, setDepActionReason] = useState('');
  const [depTargetAccId, setDepTargetAccId] = useState<number>(1);
  const [depositStatement, setDepositStatement] = useState<{
    customer: CustomerRecord;
    deposits: SecurityDepositRecord[];
  } | null>(null);

  // Inquiries notes map
  const [inquiryEdits, setInquiryEdits] = useState<
    Record<string, { status: ContactInquiryRecord['status']; staffNotes: string }>
  >({});

  const hasPerm = useCallback(
    (perm: PermissionKey) => {
      if (!session) return false;
      return session.user.isSuperAdmin || session.user.permissions.includes(perm);
    },
    [session]
  );

  const loadPortalData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const tasks: Array<Promise<void>> = [];

      if (hasPerm('properties.view')) {
        tasks.push(
          apiClient.getPortalProperties(false).then((list) => {
            setProperties(list);
            if (list[0]) setNbPropId((prev) => (list.some((p) => p.id === prev) ? prev : list[0].id));
          })
        );
      }
      if (hasPerm('bookings.view')) {
        tasks.push(
          apiClient
            .getPortalBookings({
              status: bookingFilterStatus || undefined,
              paymentStatus: bookingFilterPayment || undefined,
              search: bookingSearch || undefined,
            })
            .then((res) => setBookings(res.bookings))
        );
      }
      if (hasPerm('customers.view')) {
        tasks.push(
          apiClient.getCustomers(customerSearch).then((res) => setCustomers(res.customers))
        );
      }
      if (hasPerm('finance.view_ledger')) {
        tasks.push(
          apiClient.getAccounts().then((list) => {
            setAccounts(list);
            const operating = list.filter((a) => !a.isLiabilityAccount);
            if (operating[0]) {
              setVerifyAccountId((p) => (operating.some((a) => a.id === p) ? p : operating[0].id));
              setIncAccountId((p) => (operating.some((a) => a.id === p) ? p : operating[0].id));
              setExpAccountId((p) => (operating.some((a) => a.id === p) ? p : operating[0].id));
              setDepTargetAccId((p) => (operating.some((a) => a.id === p) ? p : operating[0].id));
            }
          }),
          apiClient
            .getLedger({
              accountId: ledgerFilterAccount || undefined,
              entryType: ledgerFilterType || undefined,
              search: ledgerSearch || undefined,
            })
            .then((res) => setLedger(res.transactions)),
          apiClient
            .getFinanceReports(reportFrom || undefined, reportTo || undefined)
            .then(setFinanceReports),
          apiClient.getVendors().then(setVendors),
          apiClient.getDeposits().then(setDeposits)
        );
      }
      if (hasPerm('inquiries.manage') || hasPerm('bookings.view')) {
        tasks.push(
          apiClient
            .getInquiries()
            .then((list) => {
              setInquiries(list);
              const nextMap: Record<
                string,
                { status: ContactInquiryRecord['status']; staffNotes: string }
              > = {};
              for (const inq of list) {
                nextMap[inq.inquiryCode] = {
                  status: inq.status,
                  staffNotes: inq.staffNotes ?? '',
                };
              }
              setInquiryEdits(nextMap);
            })
            .catch(() => {})
        );
      }
      if (hasPerm('cms.edit') || hasPerm('theme.manage') || hasPerm('cms.deploy')) {
        tasks.push(
          apiClient.getPortalCmsState().then((st) => {
            const pub = st.publishedSiteConfig ?? INITIAL_CMS_CONFIG;
            setPublishedCmsConfig(pub);
            setDraftCmsConfig(st.latestDraft?.payload?.siteSettings ?? pub);
            setDeployments(st.deployments);
          }),
          apiClient.getPortalReviews().then(setReviews),
          apiClient.getPortalOffers().then(setOffers),
          apiClient.getCmsMedia().then(setMediaItems),
          apiClient.getThemeVersions().then((vers) => {
            setThemeVersions(vers);
            const active = vers.find((v) => v.isPublished);
            if (active) setPublishedTheme(active.theme);
          })
        );
      }
      if (hasPerm('users.manage')) {
        tasks.push(
          apiClient.getRoles().then(async (roleDefs) => {
            setRoles(roleDefs);
            const users = await apiClient.getStaffUsers(roleDefs);
            setStaffUsers(users);
          })
        );
      }
      if (hasPerm('sessions.revoke')) {
        tasks.push(apiClient.getSessions(session.user.email).then(setSessions));
      }
      if (hasPerm('settings.manage')) {
        tasks.push(apiClient.getPortalSettings().then(setSystemSettings));
      }
      if (hasPerm('audit.view')) {
        tasks.push(apiClient.getAuditLogs().then(setAuditLogs));
      }

      const settled = await Promise.allSettled(tasks);
      const unauthorized = settled.find(
        (r) =>
          r.status === 'rejected' &&
          r.reason instanceof ApiClientError &&
          r.reason.status === 401
      );
      if (unauthorized) {
        await onLogout();
      }
    } finally {
      setLoading(false);
    }
  }, [
    session,
    hasPerm,
    bookingFilterStatus,
    bookingFilterPayment,
    bookingSearch,
    customerSearch,
    ledgerFilterAccount,
    ledgerFilterType,
    ledgerSearch,
    reportFrom,
    reportTo,
    onLogout,
  ]);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

  // Idle timeout auto-logout
  useEffect(() => {
    if (!session) return;
    const idleMins = systemSettings.idleTimeoutMinutes ?? 60;
    if (idleMins <= 0) return;
    let timer = setTimeout(() => {
      void onLogout();
    }, idleMins * 60 * 1000);
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void onLogout();
      }, idleMins * 60 * 1000);
    };
    window.addEventListener('mousemove', resetTimer);
    window.addEventListener('keydown', resetTimer);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [session, systemSettings.idleTimeoutMinutes, onLogout]);

  if (!session) {
    return (
      <PortalAuthGate
        officialLogoPath={officialLogoPath}
        setupPending={setupPending}
        backendOffline={backendOffline}
        onSessionEstablished={onSessionEstablished}
      />
    );
  }

  const canManageProperties = hasPerm('properties.manage');
  const canCreateBookings = hasPerm('bookings.create');
  const canApproveBookings = hasPerm('bookings.approve');
  const canCheckInOut = hasPerm('bookings.checkin_checkout');
  const canVerifyPayments = hasPerm('bookings.verify_payment');
  const canManageCustomers = hasPerm('customers.manage');
  const canViewFinance = hasPerm('finance.view_ledger');
  const canRecordIncome = hasPerm('finance.record_receipt');
  const canRecordExpense = hasPerm('finance.record_expense');
  const canTransferFinance = hasPerm('finance.transfer_accounts');
  const canApproveRefunds = hasPerm('finance.approve_refunds');
  const canApproveHighValue = hasPerm('finance.approve_high_value');
  const canEditCms = hasPerm('cms.edit');
  const canManageTheme = hasPerm('theme.manage');
  const canDeployCms = hasPerm('cms.deploy');
  const canRollbackCms = hasPerm('cms.rollback');
  const canManageUsers = hasPerm('users.manage');
  const canRevokeSessions = hasPerm('sessions.revoke');
  const canManageSettings = hasPerm('settings.manage');
  const canManageBackups = hasPerm('backups.manage');
  const canViewAudit = hasPerm('audit.view');
  const canManageInquiries = hasPerm('inquiries.manage') || hasPerm('bookings.view');

  const clearMessages = () => {
    setNotice(null);
    setError(null);
  };

  const operatingAccounts = accounts.filter((a) => !a.isLiabilityAccount && a.isActive);
  const pendingApprovalsCount = bookings.filter((b) => b.status === 'pending_approval').length;
  const openInquiriesCount = inquiries.filter((i) => i.status === 'new' || i.status === 'in_progress').length;

  // Property Handlers
  const openCreateProperty = () => {
    setEditingPropertyId(null);
    setPropCode('');
    setPropName('');
    setPropCategory('single_room');
    setPropFloor('1st Floor');
    setPropGender('any');
    setPropBookingMode('approval_required');
    setPropPricingModel('per_unit');
    setPropDurations(['daily', 'weekly', 'monthly']);
    setPropDailyMin('5500');
    setPropWeekly('30000');
    setPropMonthlyMin('95000');
    setPropDeposit('15000');
    setPropMaxOcc('2');
    setShowPropForm(true);
  };

  const openEditProperty = (p: PropertyRecord) => {
    setEditingPropertyId(p.id);
    setPropCode(p.code);
    setPropName(p.name);
    setPropCategory(p.category);
    setPropFloor(p.floorLabel);
    setPropGender(p.genderPolicy);
    setPropBookingMode(p.bookingMode);
    setPropPricingModel(p.pricingModel);
    setPropDurations(p.supportedDurations);
    setPropDailyMin(p.minDailyRatePkr !== null ? String(p.minDailyRatePkr) : '');
    setPropWeekly(p.defaultWeeklyRatePkr !== null ? String(p.defaultWeeklyRatePkr) : '');
    setPropMonthlyMin(p.minMonthlyRatePkr !== null ? String(p.minMonthlyRatePkr) : '');
    setPropDeposit(String(p.securityDepositPkr));
    setPropMaxOcc(String(p.maxOccupants));
    setShowPropForm(true);
  };

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!canManageProperties) {
      setError('Forbidden: requires properties.manage permission.');
      return;
    }
    setBusy(true);
    try {
      const payload: Partial<PropertyRecord> = {
        code: propCode.trim().toUpperCase(),
        name: propName.trim(),
        category: propCategory,
        floorLabel: propFloor.trim(),
        genderPolicy: propGender,
        bookingMode: propBookingMode,
        pricingModel: propPricingModel,
        supportedDurations: propDurations.length > 0 ? propDurations : ['monthly'],
        minDailyRatePkr: propDailyMin.trim() ? Number(propDailyMin) : null,
        maxDailyRatePkr: propDailyMin.trim() ? Number(propDailyMin) + 1500 : null,
        defaultWeeklyRatePkr: propWeekly.trim() ? Number(propWeekly) : null,
        minMonthlyRatePkr: propMonthlyMin.trim() ? Number(propMonthlyMin) : null,
        securityDepositPkr: Number(propDeposit) || 0,
        maxOccupants: Math.max(1, Number(propMaxOcc) || 1),
      };
      if (editingPropertyId !== null) {
        await apiClient.updateProperty(editingPropertyId, payload);
        setNotice(`Property ${propName} updated.`);
      } else {
        await apiClient.createProperty(payload);
        setNotice(`Property ${propName} created.`);
      }
      setShowPropForm(false);
      await loadPortalData();
      await onPublicDataChanged();
    } catch (err) {
      setError(getErr(err, 'Failed to save property.'));
    } finally {
      setBusy(false);
    }
  };

  const togglePropertyActive = async (p: PropertyRecord) => {
    clearMessages();
    setBusy(true);
    try {
      await apiClient.updateProperty(p.id, { isActive: !p.isActive });
      await loadPortalData();
      await onPublicDataChanged();
      setNotice(`${p.name} marked ${!p.isActive ? 'active' : 'inactive'}.`);
    } catch (err) {
      setError(getErr(err, 'Failed to toggle property active status.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleBookingMode = async (p: PropertyRecord) => {
    clearMessages();
    setBusy(true);
    try {
      const nextMode: BookingMode = p.bookingMode === 'instant' ? 'approval_required' : 'instant';
      await apiClient.updateProperty(p.id, { bookingMode: nextMode });
      await loadPortalData();
      await onPublicDataChanged();
      setNotice(`${p.name} booking mode updated to ${nextMode.replace('_', ' ')}.`);
    } catch (err) {
      setError(getErr(err, 'Failed to update booking mode.'));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveProperty = async (id: number) => {
    clearMessages();
    setBusy(true);
    try {
      await apiClient.archiveProperty(id);
      setConfirmArchivePropId(null);
      await loadPortalData();
      await onPublicDataChanged();
      setNotice('Property unit archived.');
    } catch (err) {
      setError(getErr(err, 'Failed to archive property.'));
    } finally {
      setBusy(false);
    }
  };

  // Booking Handlers
  const handleCreatePortalBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.createPortalBooking({
        propertyId: nbPropId,
        durationType: nbDuration,
        checkInDate: nbCheckIn,
        checkOutDate: nbCheckOut,
        occupants: nbOccupants,
        customerCode: nbCustomerCode.trim() || undefined,
        fullName: nbFullName.trim() || 'Guest',
        phone: nbPhone.trim() || '03000000000',
        email: nbEmail.trim() || undefined,
        gender: 'unspecified',
        forceConfirm: nbForceConfirm,
      });
      setShowNewBooking(false);
      setNbCustomerCode('');
      setNbFullName('');
      setNbPhone('');
      setNbEmail('');
      await loadPortalData();
      setNotice(`Created booking ${res.bookingCode} (${res.customerCode}).`);
    } catch (err) {
      setError(getErr(err, 'Failed to create portal booking.'));
    } finally {
      setBusy(false);
    }
  };

  const handleBookingAction = async (
    bookingCode: string,
    action: 'approve' | 'reject' | 'cancel' | 'check-in' | 'check-out',
    payload: Record<string, unknown> = {}
  ) => {
    clearMessages();
    setBusy(true);
    try {
      await apiClient.performBookingAction(bookingCode, action, payload);
      setCancelingCode(null);
      await loadPortalData();
      setNotice(`Booking ${bookingCode}: ${action} completed.`);
    } catch (err) {
      setError(getErr(err, `Failed to ${action} booking.`));
    } finally {
      setBusy(false);
    }
  };

  const handleModifyBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modifyingBooking) return;
    clearMessages();
    setBusy(true);
    try {
      await apiClient.modifyBooking(modifyingBooking.bookingCode, {
        checkInDate: modCheckIn,
        checkOutDate: modCheckOut,
        occupants: modOccupants,
        notes: modNotes,
      });
      setModifyingBooking(null);
      await loadPortalData();
      setNotice(`Updated booking ${modifyingBooking.bookingCode}.`);
    } catch (err) {
      setError(getErr(err, 'Failed to modify booking.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyingBooking) return;
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.performBookingAction(
        verifyingBooking.bookingCode,
        'verify-payment',
        {
          decision: verifyDecision,
          accountId: verifyAccountId,
          amountPkr: verifyAmountPkr.trim() ? Number(verifyAmountPkr) : undefined,
        }
      );
      setVerifyingBooking(null);
      await loadPortalData();
      const inv = typeof res.invoiceNumber === 'string' ? ` (Invoice: ${res.invoiceNumber})` : '';
      setNotice(
        verifyDecision === 'reject'
          ? `Payment rejected for ${verifyingBooking.bookingCode}.`
          : `Payment verified for ${verifyingBooking.bookingCode}${inv}.`
      );
    } catch (err) {
      setError(getErr(err, 'Failed to verify booking payment.'));
    } finally {
      setBusy(false);
    }
  };

  // Customer Handlers
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      if (editingCustomerCode) {
        await apiClient.updateCustomer(editingCustomerCode, {
          fullName: custName.trim(),
          phone: custPhone.trim(),
          email: custEmail.trim() || null,
          cnicOrPassport: custCnic.trim() || null,
          gender: custGender,
          emergencyContact: custEmergency.trim() || null,
        });
        setNotice(`Customer ${editingCustomerCode} updated.`);
      } else {
        const res = await apiClient.createCustomer({
          fullName: custName.trim(),
          phone: custPhone.trim(),
          email: custEmail.trim() || undefined,
          cnicOrPassport: custCnic.trim() || undefined,
          gender: custGender,
          emergencyContact: custEmergency.trim() || undefined,
        });
        setNotice(`Customer ${res.customerCode} created.`);
      }
      setShowCustomerForm(false);
      setEditingCustomerCode(null);
      await loadPortalData();
    } catch (err) {
      setError(getErr(err, 'Failed to save customer profile.'));
    } finally {
      setBusy(false);
    }
  };

  const openCustomerHistory = async (customerCode: string) => {
    clearMessages();
    try {
      const data = await apiClient.getCustomerHistory(customerCode);
      setCustomerDrawer(data);
    } catch (err) {
      setError(getErr(err, 'Failed to load customer 360 history.'));
    }
  };

  // Finance Handlers
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.createAccount({
        code: newAccCode.trim().toUpperCase(),
        name: newAccName.trim(),
        accountType: newAccType,
        bankName: newAccBank.trim() || undefined,
        openingBalancePkr: Number(newAccOpenBal) || 0,
      });
      setShowCreateAccount(false);
      setNewAccCode('');
      setNewAccName('');
      await loadPortalData();
      setNotice(`Financial account ${res.code} created.`);
    } catch (err) {
      setError(getErr(err, 'Failed to create financial account.'));
    } finally {
      setBusy(false);
    }
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcilingAcc) return;
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.reconcileAccount({
        accountId: reconcilingAcc.id,
        actualBalancePkr: Number(reconcileActual),
        notes: reconcileNotes.trim() || 'Account balance reconciliation',
      });
      setReconcilingAcc(null);
      await loadPortalData();
      setNotice(`Reconciled ${reconcilingAcc.name} (Variance: ${formatPkr(res.variancePkr)}).`);
    } catch (err) {
      setError(getErr(err, 'Failed to reconcile account balance.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRecordIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.recordIncome({
        accountId: incAccountId,
        amountPkr: Number(incAmount),
        entryType: incType,
        description: incDesc.trim(),
      });
      setIncAmount('');
      setIncDesc('');
      await loadPortalData();
      setNotice(`Income entry ${res.transactionRef} posted.`);
    } catch (err) {
      setError(getErr(err, 'Failed to record income.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.recordExpense({
        accountId: expAccountId,
        vendorId: expVendorId ? Number(expVendorId) : null,
        amountPkr: Number(expAmount),
        description: expDesc.trim(),
      });
      setExpAmount('');
      setExpDesc('');
      await loadPortalData();
      setNotice(`Expense entry ${res.transactionRef} recorded.`);
    } catch (err) {
      setError(getErr(err, 'Failed to record expense.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      await apiClient.createVendor({
        name: newVendorName.trim(),
        category: newVendorCat.trim() || 'Maintenance',
        phone: newVendorPhone.trim(),
        bankDetails: newVendorBank.trim() || undefined,
      });
      setNewVendorName('');
      setNewVendorPhone('');
      setNewVendorBank('');
      await loadPortalData();
      setNotice('Vendor added to registry.');
    } catch (err) {
      setError(getErr(err, 'Failed to create vendor.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAccountTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await apiClient.transferBetweenAccounts({
        fromAccountId: xferFromId,
        toAccountId: xferToId,
        amountPkr: Number(xferAmount),
        description: xferDesc.trim() || 'Internal account transfer',
      });
      await loadPortalData();
      setNotice(`Transfer posted (${res.debitRef} / ${res.creditRef}).`);
    } catch (err) {
      setError(getErr(err, 'Failed to execute account transfer.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDepositActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositActionModal) return;
    clearMessages();
    setBusy(true);
    try {
      const action = depositActionModal.mode === 'refund' ? 'refund' : 'transfer-revenue';
      await apiClient.processDepositAction(depositActionModal.deposit.securityCode, action, {
        amountPkr: Number(depActionAmt),
        reason: depActionReason.trim(),
        targetAccountId: depositActionModal.mode === 'deduct' ? depTargetAccId : undefined,
      });
      setDepositActionModal(null);
      await loadPortalData();
      setNotice(`Security deposit ${depositActionModal.deposit.securityCode} updated.`);
    } catch (err) {
      setError(getErr(err, 'Failed to process security deposit action.'));
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDepositStatement = async (customerCode: string) => {
    clearMessages();
    try {
      const st = await apiClient.getCustomerDepositStatement(customerCode);
      setDepositStatement(st);
    } catch (err) {
      setError(getErr(err, 'Failed to load customer deposit statement.'));
    }
  };

  const handleUpdateInquiry = async (inquiryCode: string) => {
    const edit = inquiryEdits[inquiryCode];
    if (!edit) return;
    clearMessages();
    setBusy(true);
    try {
      await apiClient.updateInquiry(inquiryCode, {
        status: edit.status,
        staffNotes: edit.staffNotes,
      });
      await loadPortalData();
      setNotice(`Inquiry ${inquiryCode} updated.`);
    } catch (err) {
      setError(getErr(err, 'Failed to update inquiry.'));
    } finally {
      setBusy(false);
    }
  };

  const navItems: Array<{
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, visible: true },
    { id: 'properties', label: 'Properties', icon: Building2, visible: hasPerm('properties.view') },
    { id: 'bookings', label: 'Bookings', icon: CalendarDays, visible: hasPerm('bookings.view') },
    { id: 'customers', label: 'Customers', icon: Users, visible: hasPerm('customers.view') },
    { id: 'finance', label: 'Finance & Deposits', icon: Landmark, visible: canViewFinance },
    { id: 'inquiries', label: 'Inquiries', icon: Inbox, visible: canManageInquiries },
    {
      id: 'cms',
      label: 'Website Control',
      icon: Globe,
      visible: canEditCms || canManageTheme || canDeployCms,
    },
    {
      id: 'staff_rbac',
      label: 'Staff & RBAC',
      icon: Shield,
      visible: canManageUsers || canRevokeSessions,
    },
    {
      id: 'settings',
      label: 'Portal Settings',
      icon: Settings,
      visible: canManageSettings || canManageBackups,
    },
    { id: 'audit', label: 'Audit Logs', icon: FileText, visible: canViewAudit },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);
  const effectiveTab: PortalTab = visibleNavItems.some((item) => item.id === activeTab)
    ? activeTab
    : 'overview';

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <aside className="hidden w-[260px] shrink-0 flex-col justify-between bg-[#0F172A] text-white md:flex">
        <div className="p-5 space-y-6">
          <div className="flex items-center gap-3 rounded-lg bg-white p-2.5">
            <img
              src={officialLogoPath}
              alt="Prime Executive Residency Official Logo"
              className="h-10 w-auto object-contain"
            />
            <span className="text-xs font-semibold text-[#0F172A] leading-tight">
              Management Portal
            </span>
          </div>

          <nav aria-label="Portal sections" className="space-y-1">
            {visibleNavItems.map((item) => {
              const active = effectiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    clearMessages();
                    setActiveTab(item.id);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#B6862C] text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 p-4 space-y-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Globe className="h-4 w-4" />
            <span>View Public Website</span>
          </button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-500">Prime Executive Residency</span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">
              {navItems.find((i) => i.id === effectiveTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadPortalData()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <span className="hidden sm:inline-block font-mono text-xs text-slate-600">
              {session.user.email}
            </span>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden">
          {visibleNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                clearMessages();
                setActiveTab(item.id);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                effectiveTab === item.id ? 'bg-[#0F172A] text-white' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-6 space-y-6">
          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* OVERVIEW */}
          {effectiveTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Active Properties</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                    {properties.filter((p) => p.isActive).length} / {properties.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Pending Booking Approvals</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                    {pendingApprovalsCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Operating Cash &amp; Bank</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {canViewFinance && financeReports
                      ? formatPkr(financeReports.operationalCashBankPkr)
                      : 'Restricted'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Security Deposit Liability</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {canViewFinance && financeReports
                      ? formatPkr(financeReports.heldRefundableDepositsPkr)
                      : 'Restricted'}
                  </p>
                </div>
              </div>

              {canManageInquiries && (
                <div className="rounded-lg border border-slate-200 bg-white p-4 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Open Guest Inquiries: <strong className="font-mono">{openInquiriesCount}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('inquiries')}
                    className="font-medium text-[#B6862C] hover:underline"
                  >
                    Open Inquiries Inbox
                  </button>
                </div>
              )}

              {hasPerm('bookings.view') && (
                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                  <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Recent Reservations</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bookings')}
                      className="text-xs font-medium text-[#B6862C] hover:underline"
                    >
                      Manage All Bookings
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-medium">Booking ID</th>
                          <th className="px-5 py-3 font-medium">Guest</th>
                          <th className="px-5 py-3 font-medium">Property</th>
                          <th className="px-5 py-3 font-medium">Status</th>
                          <th className="px-5 py-3 font-medium text-right">Total Payable</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {bookings.slice(0, 6).map((b) => (
                          <tr key={b.bookingCode} className="hover:bg-slate-50">
                            <td className="px-5 py-3 font-mono text-xs font-medium">{b.bookingCode}</td>
                            <td className="px-5 py-3">{b.customerName}</td>
                            <td className="px-5 py-3">{b.propertyName}</td>
                            <td className="px-5 py-3 text-xs capitalize">
                              {b.status.replace(/_/g, ' ')}
                            </td>
                            <td className="px-5 py-3 text-right font-mono">
                              {formatPkr(b.pricing.totalPayablePkr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PROPERTIES */}
          {effectiveTab === 'properties' && hasPerm('properties.view') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Configurable Property Inventory</h2>
                  <p className="text-xs text-slate-500">
                    Create units, edit pricing/capacity/duration policies, toggle booking modes, or archive inactive listings.
                  </p>
                </div>
                {canManageProperties && (
                  <button
                    type="button"
                    onClick={() => (showPropForm ? setShowPropForm(false) : openCreateProperty())}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E293B]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showPropForm ? 'Close Form' : 'Add New Property'}</span>
                  </button>
                )}
              </div>

              {showPropForm && canManageProperties && (
                <form
                  onSubmit={handleSaveProperty}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 text-xs"
                >
                  <h3 className="text-sm font-semibold">
                    {editingPropertyId ? 'Edit Property Unit' : 'Add New Property Unit'}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Unit Code *</label>
                      <input
                        type="text"
                        required
                        disabled={editingPropertyId !== null}
                        value={propCode}
                        onChange={(e) => setPropCode(e.target.value)}
                        placeholder="RM-305"
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Property Name *</label>
                      <input
                        type="text"
                        required
                        value={propName}
                        onChange={(e) => setPropName(e.target.value)}
                        placeholder="Executive Room 305"
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Category</label>
                      <select
                        value={propCategory}
                        onChange={(e) => setPropCategory(e.target.value as PropertyCategory)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        <option value="furnished_apartment">Furnished Apartment</option>
                        <option value="shared_apartment">Shared Apartment</option>
                        <option value="single_room">Single Room</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Floor Label</label>
                      <input
                        type="text"
                        value={propFloor}
                        onChange={(e) => setPropFloor(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Wing Gender Policy</label>
                      <select
                        value={propGender}
                        onChange={(e) => setPropGender(e.target.value as 'any' | 'female' | 'male')}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        <option value="any">Any / Family</option>
                        <option value="female">Female Wing</option>
                        <option value="male">Male Wing</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Booking Mode</label>
                      <select
                        value={propBookingMode}
                        onChange={(e) => setPropBookingMode(e.target.value as BookingMode)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        <option value="approval_required">Approval Required</option>
                        <option value="instant">Instant Confirmation</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Pricing Model</label>
                      <select
                        value={propPricingModel}
                        onChange={(e) =>
                          setPropPricingModel(e.target.value as 'per_unit' | 'per_person')
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        <option value="per_unit">Per Full Unit</option>
                        <option value="per_person">Per Person / Bed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Max Occupants</label>
                      <input
                        type="number"
                        min={1}
                        value={propMaxOcc}
                        onChange={(e) => setPropMaxOcc(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Min Daily Rate (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={propDailyMin}
                        onChange={(e) => setPropDailyMin(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Weekly Rate (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={propWeekly}
                        onChange={(e) => setPropWeekly(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Min Monthly Rate (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={propMonthlyMin}
                        onChange={(e) => setPropMonthlyMin(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Security Deposit (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={propDeposit}
                        onChange={(e) => setPropDeposit(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-medium text-slate-600">Supported Durations:</span>
                    {(['daily', 'weekly', 'monthly'] as StayDuration[]).map((dur) => (
                      <label key={dur} className="inline-flex items-center gap-1.5 capitalize">
                        <input
                          type="checkbox"
                          checked={propDurations.includes(dur)}
                          onChange={() =>
                            setPropDurations((prev) =>
                              prev.includes(dur) ? prev.filter((x) => x !== dur) : [...prev, dur]
                            )
                          }
                        />
                        <span>{dur}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-md bg-[#B6862C] px-4 py-2 font-semibold text-white disabled:opacity-50"
                    >
                      {busy ? 'Saving...' : editingPropertyId ? 'Update Property' : 'Save Property'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPropForm(false)}
                      className="rounded-md border border-slate-300 px-4 py-2 font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Code</th>
                      <th className="px-4 py-3 font-medium">Property</th>
                      <th className="px-4 py-3 font-medium">Wing Policy</th>
                      <th className="px-4 py-3 font-medium">Booking Mode</th>
                      <th className="px-4 py-3 font-medium text-right">Base Rate</th>
                      <th className="px-4 py-3 font-medium text-right">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {properties.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs">{p.code}</td>
                        <td className="px-4 py-3 font-medium">
                          {p.name}
                          <span className="block text-[11px] font-normal text-slate-500">
                            {p.floorLabel} · {p.currentOccupancy}/{p.maxOccupants} occ.
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize">{p.genderPolicy}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={!canManageProperties || busy}
                            onClick={() => void toggleBookingMode(p)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
                          >
                            {p.bookingMode === 'instant' ? 'Instant' : 'Approval Required'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs">
                          {p.minDailyRatePkr !== null
                            ? `${formatPkr(p.minDailyRatePkr)}/day`
                            : `${formatPkr(p.minMonthlyRatePkr ?? 0)}/mo`}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={!canManageProperties || busy}
                            onClick={() => void togglePropertyActive(p)}
                            className={`rounded px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                              p.isActive
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {p.isActive ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right text-xs space-x-1.5 whitespace-nowrap">
                          {canManageProperties && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditProperty(p)}
                                className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
                              >
                                Edit
                              </button>
                              {confirmArchivePropId === p.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleArchiveProperty(p.id)}
                                    className="rounded bg-red-600 px-2 py-1 text-white"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmArchivePropId(null)}
                                    className="rounded border border-slate-300 px-2 py-1"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmArchivePropId(p.id)}
                                  className="rounded border border-red-200 px-2 py-1 text-red-700 hover:bg-red-50"
                                >
                                  Archive
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BOOKINGS */}
          {effectiveTab === 'bookings' && hasPerm('bookings.view') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-semibold">Reservations &amp; Payment Verification</h2>
                {canCreateBookings && (
                  <button
                    type="button"
                    onClick={() => setShowNewBooking((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E293B]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showNewBooking ? 'Close Form' : 'Create Walk-In Booking'}</span>
                  </button>
                )}
              </div>

              {showNewBooking && canCreateBookings && (
                <form
                  onSubmit={handleCreatePortalBooking}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-xs"
                >
                  <h3 className="text-sm font-semibold">Create Portal Booking</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Property *</label>
                      <select
                        value={nbPropId}
                        onChange={(e) => setNbPropId(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        {properties.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.code})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Duration</label>
                      <select
                        value={nbDuration}
                        onChange={(e) => setNbDuration(e.target.value as StayDuration)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Check-In</label>
                      <input
                        type="date"
                        required
                        value={nbCheckIn}
                        onChange={(e) => setNbCheckIn(e.target.value)}
                        className="w-full rounded border border-slate-300 px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Check-Out</label>
                      <input
                        type="date"
                        required
                        value={nbCheckOut}
                        onChange={(e) => setNbCheckOut(e.target.value)}
                        className="w-full rounded border border-slate-300 px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Existing Customer Code (optional)
                      </label>
                      <input
                        type="text"
                        value={nbCustomerCode}
                        onChange={(e) => setNbCustomerCode(e.target.value)}
                        placeholder="PER-CUS-2026-00001"
                        className="w-full rounded border border-slate-300 px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Guest Full Name</label>
                      <input
                        type="text"
                        disabled={Boolean(nbCustomerCode.trim())}
                        required={!nbCustomerCode.trim()}
                        value={nbFullName}
                        onChange={(e) => setNbFullName(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Phone / WhatsApp</label>
                      <input
                        type="tel"
                        disabled={Boolean(nbCustomerCode.trim())}
                        required={!nbCustomerCode.trim()}
                        value={nbPhone}
                        onChange={(e) => setNbPhone(e.target.value)}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Occupants</label>
                      <input
                        type="number"
                        min={1}
                        value={nbOccupants}
                        onChange={(e) => setNbOccupants(Math.max(1, Number(e.target.value)))}
                        className="w-full rounded border border-slate-300 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={nbForceConfirm}
                        onChange={(e) => setNbForceConfirm(e.target.checked)}
                      />
                      <span>Force confirm immediately (override approval workflow)</span>
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-md bg-[#B6862C] px-4 py-2 font-semibold text-white disabled:opacity-50"
                    >
                      {busy ? 'Creating...' : 'Create Booking'}
                    </button>
                  </div>
                </form>
              )}

              {/* Filters */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3 text-xs">
                <input
                  type="search"
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  placeholder="Search PER-BKG, guest name, phone..."
                  className="rounded border border-slate-300 px-3 py-1.5"
                />
                <select
                  value={bookingFilterStatus}
                  onChange={(e) => setBookingFilterStatus(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">All Booking Statuses</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="checked_in">Checked In</option>
                  <option value="checked_out">Checked Out</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="rejected">Rejected</option>
                </select>
                <select
                  value={bookingFilterPayment}
                  onChange={(e) => setBookingFilterPayment(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">All Payment Statuses</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="receipt_uploaded">Receipt Uploaded</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">IDs</th>
                      <th className="px-4 py-3 font-medium">Guest &amp; Dates</th>
                      <th className="px-4 py-3 font-medium">Property</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Payment</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {bookings.map((b) => (
                      <tr key={b.bookingCode} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs space-y-0.5">
                          <div className="font-semibold">{b.bookingCode}</div>
                          <div className="text-slate-500">{b.customerCode}</div>
                          {b.invoiceNumber && (
                            <div className="text-emerald-700">{b.invoiceNumber}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-900">{b.customerName}</div>
                          <div className="text-slate-500">
                            {b.checkInDate} → {b.checkOutDate} ({b.occupants} occ.)
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{b.propertyName}</td>
                        <td className="px-4 py-3 text-xs capitalize">
                          {b.status.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-mono">{formatPkr(b.pricing.totalPayablePkr)}</div>
                          <div className="text-slate-500 capitalize">
                            {b.paymentStatus.replace(/_/g, ' ')} · Bal{' '}
                            {formatPkr(b.pricing.outstandingBalancePkr)}
                          </div>
                          {b.receiptFileUrl && (
                            <button
                              type="button"
                              onClick={() => setReceiptPreviewUrl(b.receiptFileUrl)}
                              className="text-[11px] font-medium text-[#B6862C] hover:underline"
                            >
                              View Receipt
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          {canApproveBookings && b.status === 'pending_approval' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleBookingAction(b.bookingCode, 'approve')}
                              className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                            >
                              Approve
                            </button>
                          )}
                          {canCheckInOut && b.status === 'confirmed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleBookingAction(b.bookingCode, 'check-in')}
                              className="rounded bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-white"
                            >
                              Check In
                            </button>
                          )}
                          {canCheckInOut && b.status === 'checked_in' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleBookingAction(b.bookingCode, 'check-out')}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                            >
                              Check Out
                            </button>
                          )}
                          {canVerifyPayments && b.paymentStatus !== 'verified' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setVerifyingBooking(b);
                                setVerifyDecision('verify');
                                setVerifyAmountPkr(
                                  String(b.pricing.outstandingBalancePkr || b.pricing.totalPayablePkr)
                                );
                              }}
                              className="rounded border border-[#B6862C] px-2.5 py-1 text-xs font-medium text-[#B6862C]"
                            >
                              Verify Payment
                            </button>
                          )}
                          {canApproveBookings &&
                            !['checked_out', 'cancelled', 'rejected'].includes(b.status) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModifyingBooking(b);
                                  setModCheckIn(b.checkInDate);
                                  setModCheckOut(b.checkOutDate);
                                  setModOccupants(b.occupants);
                                  setModNotes(b.notes);
                                }}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                          {canApproveBookings &&
                            !['checked_out', 'cancelled', 'rejected'].includes(b.status) && (
                              <>
                                {cancelingCode === b.bookingCode ? (
                                  <span className="inline-flex items-center gap-1">
                                    <input
                                      type="text"
                                      placeholder="Reason"
                                      value={cancelReasonByCode[b.bookingCode] ?? ''}
                                      onChange={(e) =>
                                        setCancelReasonByCode((p) => ({
                                          ...p,
                                          [b.bookingCode]: e.target.value,
                                        }))
                                      }
                                      className="w-24 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleBookingAction(
                                          b.bookingCode,
                                          b.status === 'pending_approval' ? 'reject' : 'cancel',
                                          { reason: cancelReasonByCode[b.bookingCode] ?? 'Staff cancellation' }
                                        )
                                      }
                                      className="rounded bg-red-600 px-2 py-1 text-xs text-white"
                                    >
                                      Confirm
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCancelingCode(b.bookingCode)}
                                    className="rounded border border-red-200 px-2 py-1 text-xs text-red-700"
                                  >
                                    {b.status === 'pending_approval' ? 'Reject' : 'Cancel'}
                                  </button>
                                )}
                              </>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CUSTOMERS */}
          {effectiveTab === 'customers' && hasPerm('customers.view') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Customers &amp; Residents Directory</h2>
                  <p className="text-xs text-slate-500">
                    Registered residents and guests with PER-CUS tracking numbers and 360 stay/ledger history.
                  </p>
                </div>
                {canManageCustomers && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomerCode(null);
                      setCustName('');
                      setCustPhone('');
                      setCustEmail('');
                      setCustCnic('');
                      setCustGender('unspecified');
                      setCustEmergency('');
                      setShowCustomerForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showCustomerForm ? 'Close Form' : 'Add Customer'}</span>
                  </button>
                )}
              </div>

              {showCustomerForm && canManageCustomers && (
                <form
                  onSubmit={handleSaveCustomer}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-3 text-xs"
                >
                  <input
                    type="text"
                    required
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="Full name *"
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="tel"
                    required
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder="Phone / WhatsApp *"
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="email"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="text"
                    value={custCnic}
                    onChange={(e) => setCustCnic(e.target.value)}
                    placeholder="CNIC / Passport (optional)"
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <select
                    value={custGender}
                    onChange={(e) =>
                      setCustGender(e.target.value as 'male' | 'female' | 'unspecified')
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="unspecified">Gender: Unspecified</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                  <input
                    type="text"
                    value={custEmergency}
                    onChange={(e) => setCustEmergency(e.target.value)}
                    placeholder="Emergency contact (optional)"
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded bg-[#0F172A] px-4 py-2 font-semibold text-white"
                    >
                      {editingCustomerCode ? 'Update Customer' : 'Save Customer'}
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customers by PER-CUS, name, phone, CNIC..."
                  className="w-full max-w-sm rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Customer ID</th>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Phone &amp; Email</th>
                      <th className="px-4 py-3 font-medium">CNIC / Passport</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customers.map((c) => (
                      <tr key={c.customerCode} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold">{c.customerCode}</td>
                        <td className="px-4 py-3 font-medium">{c.fullName}</td>
                        <td className="px-4 py-3">
                          <div>{c.phone}</div>
                          <div className="text-slate-500">{c.email ?? '—'}</div>
                        </td>
                        <td className="px-4 py-3 font-mono">{c.cnicOrPassport ?? '—'}</td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openCustomerHistory(c.customerCode)}
                            className="rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-100"
                          >
                            View History
                          </button>
                          {canManageCustomers && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCustomerCode(c.customerCode);
                                setCustName(c.fullName);
                                setCustPhone(c.phone);
                                setCustEmail(c.email ?? '');
                                setCustCnic(c.cnicOrPassport ?? '');
                                setCustGender(c.gender);
                                setCustEmergency(c.emergencyContact ?? '');
                                setShowCustomerForm(true);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* FINANCE & DEPOSITS */}
          {effectiveTab === 'finance' && canViewFinance && (
            <div className="space-y-6">
              {/* P&L Summary */}
              {financeReports && (
                <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">Operating Financial Statement</h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="date"
                        value={reportFrom}
                        onChange={(e) => setReportFrom(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1"
                      />
                      <span>to</span>
                      <input
                        type="date"
                        value={reportTo}
                        onChange={(e) => setReportTo(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1"
                      />
                      {(reportFrom || reportTo) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReportFrom('');
                            setReportTo('');
                          }}
                          className="rounded border border-slate-300 px-2 py-1"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs tabular-nums">
                    <div className="rounded bg-slate-50 p-3">
                      <span className="text-slate-500">Rent Income</span>
                      <p className="mt-1 font-mono text-sm font-semibold text-emerald-700">
                        {formatPkr(financeReports.rentIncomePkr)}
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 p-3">
                      <span className="text-slate-500">Other Income</span>
                      <p className="mt-1 font-mono text-sm font-semibold">
                        {formatPkr(financeReports.otherIncomePkr)}
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 p-3">
                      <span className="text-slate-500">Operating Expenses</span>
                      <p className="mt-1 font-mono text-sm font-semibold text-red-700">
                        {formatPkr(financeReports.operatingExpensesPkr)}
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 p-3">
                      <span className="text-slate-500">Net Operating Profit</span>
                      <p className="mt-1 font-mono text-sm font-semibold">
                        {formatPkr(financeReports.netOperatingProfitPkr)}
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 p-3">
                      <span className="text-slate-500">Outstanding Receivables</span>
                      <p className="mt-1 font-mono text-sm font-semibold text-amber-700">
                        {formatPkr(financeReports.outstandingReceivablesPkr)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Accounts */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Financial &amp; Liability Accounts</h3>
                  {canApproveHighValue && (
                    <button
                      type="button"
                      onClick={() => setShowCreateAccount((v) => !v)}
                      className="rounded bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      {showCreateAccount ? 'Close' : 'Add Account'}
                    </button>
                  )}
                </div>

                {showCreateAccount && canApproveHighValue && (
                  <form
                    onSubmit={handleCreateAccount}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-5 sm:items-end text-xs"
                  >
                    <input
                      type="text"
                      required
                      value={newAccCode}
                      onChange={(e) => setNewAccCode(e.target.value)}
                      placeholder="BANK-HBL"
                      className="rounded border border-slate-300 px-3 py-2 font-mono"
                    />
                    <input
                      type="text"
                      required
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      placeholder="HBL Business Account"
                      className="rounded border border-slate-300 px-3 py-2"
                    />
                    <select
                      value={newAccType}
                      onChange={(e) =>
                        setNewAccType(e.target.value as FinancialAccount['accountType'])
                      }
                      className="rounded border border-slate-300 bg-white px-2.5 py-2"
                    >
                      <option value="bank_account">Bank Account</option>
                      <option value="cash_in_hand">Cash in Hand</option>
                      <option value="other_account">Other Account</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={newAccOpenBal}
                      onChange={(e) => setNewAccOpenBal(e.target.value)}
                      placeholder="Opening Balance"
                      className="rounded border border-slate-300 px-3 py-2"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded bg-[#B6862C] px-4 py-2 font-semibold text-white"
                    >
                      Create Account
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {accounts.map((acc) => (
                    <div key={acc.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono">{acc.code}</span>
                        <span>{acc.isLiabilityAccount ? 'Liability (Non-Revenue)' : 'Operating Asset'}</span>
                      </div>
                      <h3 className="text-sm font-semibold">{acc.name}</h3>
                      <p className="font-mono text-xl font-semibold tabular-nums">
                        {formatPkr(acc.currentBalancePkr)}
                      </p>
                      {canApproveHighValue && (
                        <button
                          type="button"
                          onClick={() => {
                            setReconcilingAcc(acc);
                            setReconcileActual(String(acc.currentBalancePkr));
                            setReconcileNotes('');
                          }}
                          className="text-xs font-medium text-[#B6862C] hover:underline"
                        >
                          Reconcile Balance
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Record Income / Expense / Transfer */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 text-xs">
                <form
                  onSubmit={handleRecordIncome}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3"
                >
                  <h3 className="text-sm font-semibold">Record Operating Income</h3>
                  <select
                    disabled={!canRecordIncome}
                    value={incAccountId}
                    onChange={(e) => setIncAccountId(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {operatingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={!canRecordIncome}
                    value={incType}
                    onChange={(e) => setIncType(e.target.value as 'rent_receipt' | 'other_income')}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="other_income">Other Income</option>
                    <option value="rent_receipt">Rent Receipt</option>
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    disabled={!canRecordIncome}
                    value={incAmount}
                    onChange={(e) => setIncAmount(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="text"
                    required
                    disabled={!canRecordIncome}
                    value={incDesc}
                    onChange={(e) => setIncDesc(e.target.value)}
                    placeholder="Description"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={!canRecordIncome || busy}
                    className="w-full rounded bg-[#0F172A] px-4 py-2 font-semibold text-white disabled:bg-slate-300"
                  >
                    Post Income
                  </button>
                </form>

                <form
                  onSubmit={handleRecordExpense}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3"
                >
                  <h3 className="text-sm font-semibold">Record Operating Expense</h3>
                  <select
                    disabled={!canRecordExpense}
                    value={expAccountId}
                    onChange={(e) => setExpAccountId(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {operatingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={!canRecordExpense}
                    value={expVendorId}
                    onChange={(e) => setExpVendorId(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="">Vendor (optional)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.category})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    disabled={!canRecordExpense}
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="text"
                    required
                    disabled={!canRecordExpense}
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="Expense description"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={!canRecordExpense || busy}
                    className="w-full rounded bg-[#0F172A] px-4 py-2 font-semibold text-white disabled:bg-slate-300"
                  >
                    Post Expense
                  </button>
                </form>

                <form
                  onSubmit={handleAccountTransfer}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3"
                >
                  <h3 className="text-sm font-semibold">Internal Account Transfer</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={!canTransferFinance}
                      value={xferFromId}
                      onChange={(e) => setXferFromId(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2 py-2"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          From: {a.code}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!canTransferFinance}
                      value={xferToId}
                      onChange={(e) => setXferToId(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2 py-2"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          To: {a.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="number"
                    required
                    min={1}
                    disabled={!canTransferFinance}
                    value={xferAmount}
                    onChange={(e) => setXferAmount(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="text"
                    required
                    disabled={!canTransferFinance}
                    value={xferDesc}
                    onChange={(e) => setXferDesc(e.target.value)}
                    placeholder="Transfer notes"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={!canTransferFinance || busy}
                    className="w-full rounded bg-[#0F172A] px-4 py-2 font-semibold text-white disabled:bg-slate-300"
                  >
                    Execute Transfer
                  </button>
                </form>
              </div>

              {/* Vendors & Security Deposits */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleCreateVendor}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-4 text-xs"
                >
                  <h3 className="text-sm font-semibold">Vendors ({vendors.length})</h3>
                  <input
                    type="text"
                    required
                    disabled={!canRecordExpense}
                    value={newVendorName}
                    onChange={(e) => setNewVendorName(e.target.value)}
                    placeholder="Vendor business name *"
                    className="w-full rounded border border-slate-300 px-3 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newVendorCat}
                      onChange={(e) => setNewVendorCat(e.target.value)}
                      placeholder="Category"
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    />
                    <input
                      type="tel"
                      required
                      value={newVendorPhone}
                      onChange={(e) => setNewVendorPhone(e.target.value)}
                      placeholder="Phone *"
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <input
                    type="text"
                    value={newVendorBank}
                    onChange={(e) => setNewVendorBank(e.target.value)}
                    placeholder="Bank / IBAN (optional)"
                    className="w-full rounded border border-slate-300 px-3 py-1.5"
                  />
                  <button
                    type="submit"
                    disabled={!canRecordExpense || busy}
                    className="w-full rounded bg-[#0F172A] px-3 py-1.5 font-semibold text-white disabled:bg-slate-300"
                  >
                    Add Vendor
                  </button>
                </form>

                <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-8">
                  <h3 className="text-sm font-semibold">Security Deposit Liability Registry</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Security ID</th>
                          <th className="px-3 py-2">Booking / Customer</th>
                          <th className="px-3 py-2 text-right">Held Balance</th>
                          <th className="px-3 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {deposits.map((sec) => (
                          <tr key={sec.securityCode}>
                            <td className="px-3 py-2 font-mono font-semibold">{sec.securityCode}</td>
                            <td className="px-3 py-2">
                              <div>{sec.bookingCode}</div>
                              <button
                                type="button"
                                onClick={() => void handleOpenDepositStatement(sec.customerCode)}
                                className="text-slate-500 hover:underline"
                              >
                                {sec.customerName} ({sec.customerCode})
                              </button>
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatPkr(sec.refundableBalancePkr)}
                            </td>
                            <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                              {sec.refundableBalancePkr > 0 ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={!canApproveRefunds || busy}
                                    onClick={() => {
                                      setDepositActionModal({ deposit: sec, mode: 'refund' });
                                      setDepActionAmt(String(sec.refundableBalancePkr));
                                      setDepActionReason('Security deposit refund on checkout');
                                    }}
                                    className="rounded bg-[#B6862C] px-2.5 py-1 font-medium text-white disabled:opacity-50"
                                  >
                                    Refund
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!canApproveRefunds || busy}
                                    onClick={() => {
                                      setDepositActionModal({ deposit: sec, mode: 'deduct' });
                                      setDepActionAmt('0');
                                      setDepActionReason('Damage / utility settlement');
                                    }}
                                    className="rounded border border-slate-300 px-2 py-1 font-medium disabled:opacity-50"
                                  >
                                    Deduct
                                  </button>
                                </>
                              ) : (
                                <span className="capitalize text-emerald-700">
                                  {sec.status.replace(/_/g, ' ')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Ledger */}
              <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold">Financial Ledger</h3>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <select
                      value={ledgerFilterAccount}
                      onChange={(e) => setLedgerFilterAccount(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="">All Accounts</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={ledgerFilterType}
                      onChange={(e) => setLedgerFilterType(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="">All Entry Types</option>
                      <option value="rent_receipt">Rent Receipt</option>
                      <option value="security_deposit_receipt">Deposit Receipt</option>
                      <option value="security_refund">Deposit Refund</option>
                      <option value="security_deduction">Deposit Deduction</option>
                      <option value="operating_expense">Operating Expense</option>
                      <option value="account_transfer">Account Transfer</option>
                      <option value="other_income">Other Income</option>
                    </select>
                    <input
                      type="search"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Search PER-CUS, PER-BKG, PER-TXN..."
                      className="rounded border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Ref</th>
                        <th className="px-3 py-2">Account</th>
                        <th className="px-3 py-2">References</th>
                        <th className="px-3 py-2">Description</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {ledger.map((tx) => (
                        <tr key={tx.transactionRef}>
                          <td className="px-3 py-2 font-mono">{tx.transactionRef}</td>
                          <td className="px-3 py-2">{tx.accountName}</td>
                          <td className="px-3 py-2 font-mono text-slate-600">
                            {[tx.customerCode, tx.bookingCode, tx.securityCode]
                              .filter(Boolean)
                              .join(' · ') || 'Internal'}
                          </td>
                          <td className="px-3 py-2">{tx.description}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatPkr(tx.amountPkr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* INQUIRIES */}
          {effectiveTab === 'inquiries' && canManageInquiries && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Guest Inquiries Inbox ({inquiries.length})</h2>
              <div className="space-y-3">
                {inquiries.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    No contact inquiries received yet.
                  </p>
                ) : (
                  inquiries.map((inq) => {
                    const edit = inquiryEdits[inq.inquiryCode] ?? {
                      status: inq.status,
                      staffNotes: inq.staffNotes ?? '',
                    };
                    return (
                      <div
                        key={inq.inquiryCode}
                        className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-slate-900">
                              {inq.inquiryCode}
                            </span>
                            <span className="ml-2 font-semibold">{inq.fullName}</span>
                            <span className="ml-2 text-slate-500">
                              {inq.phone}
                              {inq.email ? ` · ${inq.email}` : ''}
                            </span>
                          </div>
                          <span className="text-slate-500">
                            {inq.createdAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-800">{inq.subject}</p>
                        <p className="text-slate-600 whitespace-pre-line">{inq.message}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                          <select
                            value={edit.status}
                            onChange={(e) =>
                              setInquiryEdits((prev) => ({
                                ...prev,
                                [inq.inquiryCode]: {
                                  ...edit,
                                  status: e.target.value as ContactInquiryRecord['status'],
                                },
                              }))
                            }
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                          >
                            <option value="new">New</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                            <option value="archived">Archived</option>
                          </select>
                          <input
                            type="text"
                            value={edit.staffNotes}
                            onChange={(e) =>
                              setInquiryEdits((prev) => ({
                                ...prev,
                                [inq.inquiryCode]: { ...edit, staffNotes: e.target.value },
                              }))
                            }
                            placeholder="Internal staff follow-up notes..."
                            className="flex-1 min-w-[200px] rounded border border-slate-300 px-3 py-1.5"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateInquiry(inq.inquiryCode)}
                            className="rounded bg-[#0F172A] px-3 py-1.5 font-medium text-white"
                          >
                            Save Status
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* WEBSITE CONTROL CENTER */}
          {effectiveTab === 'cms' && (canEditCms || canManageTheme || canDeployCms) && (
            <WebsiteControlCenter
              publishedSiteConfig={publishedCmsConfig}
              draftSiteConfig={draftCmsConfig}
              deployments={deployments}
              properties={properties}
              reviews={reviews}
              offers={offers}
              mediaItems={mediaItems}
              publishedTheme={publishedTheme}
              themeVersions={themeVersions}
              portalRouteSlug={systemSettings.portalRouteSlug}
              authenticatedEmail={session.user.email}
              canEditCms={canEditCms}
              canManageTheme={canManageTheme}
              canDeployCms={canDeployCms}
              canRollbackCms={canRollbackCms}
              onRefreshCmsAndPublic={async () => {
                await loadPortalData();
                await onPublicDataChanged();
              }}
            />
          )}

          {/* STAFF & RBAC */}
          {effectiveTab === 'staff_rbac' && (canManageUsers || canRevokeSessions) && (
            <StaffAccessManager
              staffUsers={staffUsers}
              roles={roles}
              sessions={sessions}
              canManageUsers={canManageUsers}
              canRevokeSessions={canRevokeSessions}
              onReloadStaffAndSessions={loadPortalData}
            />
          )}

          {/* PORTAL SETTINGS */}
          {effectiveTab === 'settings' && (canManageSettings || canManageBackups) && (
            <PortalSettingsManager
              systemSettings={systemSettings}
              authenticatedEmail={session.user.email}
              canManageSettings={canManageSettings}
              canManageBackups={canManageBackups}
              onSettingsUpdated={setSystemSettings}
              onPortalSlugChanged={onPortalSlugChanged}
            />
          )}

          {/* AUDIT LOGS */}
          {effectiveTab === 'audit' && canViewAudit && (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold">System &amp; Security Audit Trail</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Timestamp</th>
                      <th className="px-4 py-2.5">Actor</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Entity</th>
                      <th className="px-4 py-2.5">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          {log.createdAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-2.5">{log.actorEmail}</td>
                        <td className="px-4 py-2.5 font-mono">{log.action}</td>
                        <td className="px-4 py-2.5 font-mono">{log.entityRef}</td>
                        <td className="px-4 py-2.5">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODIFY BOOKING MODAL */}
      {modifyingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleModifyBookingSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Modify {modifyingBooking.bookingCode}</h3>
              <button type="button" onClick={() => setModifyingBooking(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Check-In Date</label>
                <input
                  type="date"
                  required
                  value={modCheckIn}
                  onChange={(e) => setModCheckIn(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Check-Out Date</label>
                <input
                  type="date"
                  required
                  value={modCheckOut}
                  onChange={(e) => setModCheckOut(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Occupants</label>
              <input
                type="number"
                min={1}
                value={modOccupants}
                onChange={(e) => setModOccupants(Math.max(1, Number(e.target.value)))}
                className="w-full rounded border border-slate-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Notes</label>
              <textarea
                rows={2}
                value={modNotes}
                onChange={(e) => setModNotes(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModifyingBooking(null)}
                className="rounded border border-slate-300 px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-[#0F172A] px-4 py-1.5 font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VERIFY PAYMENT MODAL */}
      {verifyingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleVerifyPaymentSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Verify Payment · {verifyingBooking.bookingCode}
              </h3>
              <button type="button" onClick={() => setVerifyingBooking(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <p className="text-slate-600">
              Total Payable: {formatPkr(verifyingBooking.pricing.totalPayablePkr)} · Outstanding:{' '}
              {formatPkr(verifyingBooking.pricing.outstandingBalancePkr)}
            </p>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Decision</label>
              <select
                value={verifyDecision}
                onChange={(e) => setVerifyDecision(e.target.value as 'verify' | 'reject')}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
              >
                <option value="verify">Approve Payment &amp; Post to Ledger</option>
                <option value="reject">Reject Payment Receipt</option>
              </select>
            </div>
            {verifyDecision === 'verify' && (
              <>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Receiving Operating Account
                  </label>
                  <select
                    value={verifyAccountId}
                    onChange={(e) => setVerifyAccountId(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {operatingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Amount Received (PKR)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={verifyAmountPkr}
                    onChange={(e) => setVerifyAmountPkr(e.target.value)}
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyingBooking(null)}
                className="rounded border border-slate-300 px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-[#B6862C] px-4 py-1.5 font-semibold text-white"
              >
                Submit Decision
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECEIPT PREVIEW MODAL */}
      {receiptPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Uploaded Payment Receipt</h3>
              <button type="button" onClick={() => setReceiptPreviewUrl(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={receiptPreviewUrl}
              alt="Uploaded guest payment receipt"
              className="max-h-[70vh] w-full rounded border border-slate-200 object-contain"
            />
          </div>
        </div>
      )}

      {/* RECONSILIATION MODAL */}
      {reconcilingAcc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleReconcileSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Reconcile {reconcilingAcc.name}</h3>
              <button type="button" onClick={() => setReconcilingAcc(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <p className="text-slate-600">
              System Balance: {formatPkr(reconcilingAcc.currentBalancePkr)}
            </p>
            <input
              type="number"
              required
              value={reconcileActual}
              onChange={(e) => setReconcileActual(e.target.value)}
              placeholder="Actual verified balance (PKR)"
              className="w-full rounded border border-slate-300 px-3 py-2"
            />
            <input
              type="text"
              value={reconcileNotes}
              onChange={(e) => setReconcileNotes(e.target.value)}
              placeholder="Reconciliation notes"
              className="w-full rounded border border-slate-300 px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReconcilingAcc(null)}
                className="rounded border border-slate-300 px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-[#0F172A] px-4 py-1.5 font-semibold text-white"
              >
                Post Reconciliation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DEPOSIT REFUND / DEDUCT MODAL */}
      {depositActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleDepositActionSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {depositActionModal.mode === 'refund'
                  ? 'Approve Security Deposit Refund'
                  : 'Deduct Damage / Transfer to Revenue'}{' '}
                · {depositActionModal.deposit.securityCode}
              </h3>
              <button type="button" onClick={() => setDepositActionModal(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <p className="text-slate-600">
              Refundable Held Balance: {formatPkr(depositActionModal.deposit.refundableBalancePkr)}
            </p>
            <input
              type="number"
              required
              min={1}
              max={depositActionModal.deposit.refundableBalancePkr}
              value={depActionAmt}
              onChange={(e) => setDepActionAmt(e.target.value)}
              placeholder="Amount (PKR)"
              className="w-full rounded border border-slate-300 px-3 py-2"
            />
            {depositActionModal.mode === 'deduct' && (
              <select
                value={depTargetAccId}
                onChange={(e) => setDepTargetAccId(Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-2"
              >
                {operatingAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    Transfer to: {a.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              value={depActionReason}
              onChange={(e) => setDepActionReason(e.target.value)}
              placeholder="Reason / settlement note *"
              className="w-full rounded border border-slate-300 px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDepositActionModal(null)}
                className="rounded border border-slate-300 px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-[#B6862C] px-4 py-1.5 font-semibold text-white"
              >
                Confirm Action
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CUSTOMER 360 HISTORY MODAL */}
      {customerDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-semibold">{customerDrawer.customer.fullName}</h3>
                <p className="font-mono text-slate-500">{customerDrawer.customer.customerCode}</p>
              </div>
              <button type="button" onClick={() => setCustomerDrawer(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Bookings ({customerDrawer.bookings.length})</h4>
              <div className="space-y-1">
                {customerDrawer.bookings.map((b) => (
                  <div key={b.bookingCode} className="flex justify-between rounded border border-slate-200 px-3 py-1.5">
                    <span className="font-mono">{b.bookingCode} · {b.propertyName}</span>
                    <span>{b.status} · {formatPkr(b.pricing.totalPayablePkr)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Security Deposits ({customerDrawer.deposits.length})</h4>
              <div className="space-y-1">
                {customerDrawer.deposits.map((d) => (
                  <div key={d.securityCode} className="flex justify-between rounded border border-slate-200 px-3 py-1.5">
                    <span className="font-mono">{d.securityCode}</span>
                    <span>Held: {formatPkr(d.refundableBalancePkr)} ({d.status})</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Ledger Entries ({customerDrawer.transactions.length})</h4>
              <div className="space-y-1">
                {customerDrawer.transactions.map((t) => (
                  <div key={t.transactionRef} className="flex justify-between rounded border border-slate-200 px-3 py-1.5">
                    <span className="font-mono">{t.transactionRef} · {t.description}</span>
                    <span className="font-mono">{t.direction === 'credit' ? '+' : '-'}{formatPkr(t.amountPkr)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER DEPOSIT STATEMENT MODAL */}
      {depositStatement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 space-y-4 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-semibold">Security Deposit Statement</h3>
                <p className="text-slate-500">
                  {depositStatement.customer.fullName} ({depositStatement.customer.customerCode})
                </p>
              </div>
              <button type="button" onClick={() => setDepositStatement(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2">
              {depositStatement.deposits.map((d) => (
                <div key={d.securityCode} className="rounded border border-slate-200 p-3 space-y-1">
                  <div className="flex justify-between font-mono font-semibold">
                    <span>{d.securityCode}</span>
                    <span>{d.bookingCode}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Received: {formatPkr(d.receivedAmountPkr)}</span>
                    <span>Deducted: {formatPkr(d.deductionAmountPkr)}</span>
                    <span>Refunded: {formatPkr(d.refundedAmountPkr)}</span>
                    <span>Balance: {formatPkr(d.refundableBalancePkr)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
