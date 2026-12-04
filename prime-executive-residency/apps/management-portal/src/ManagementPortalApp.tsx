import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarDays,
  FileText,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Settings,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import type { BookingStatus, PropertyRecord } from '../../../shared/types';
import { formatPkr } from '../../../shared/utilities/pricing';
import {
  actorHasPermissionInState,
  type ResidencyEcosystemState,
} from '../../../shared/services/residencyStore';
import { PortalAuthGate } from './components/PortalAuthGate';
import { WebsiteControlCenter } from './components/WebsiteControlCenter';
import { StaffAccessManager } from './components/StaffAccessManager';
import { PortalSettingsManager } from './components/PortalSettingsManager';

type PortalTab =
  | 'overview'
  | 'properties'
  | 'bookings'
  | 'finance'
  | 'cms'
  | 'staff_rbac'
  | 'settings'
  | 'audit';

interface ManagementPortalAppProps {
  ecosystemState: ResidencyEcosystemState;
  isAuthenticated: boolean;
  authenticatedEmail: string | null;
  onClaimSuperAdmin: (email: string, password: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onLogin: (email: string, password: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onLogout: () => void;
  onUpdateState: (updater: (prev: ResidencyEcosystemState) => ResidencyEcosystemState) => void;
  onNavigate: (path: string) => void;
}

export const ManagementPortalApp: React.FC<ManagementPortalAppProps> = ({
  ecosystemState,
  isAuthenticated,
  authenticatedEmail,
  onClaimSuperAdmin,
  onLogin,
  onLogout,
  onUpdateState,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [financeQuery, setFinanceQuery] = useState('');
  const [transferAmount, setTransferAmount] = useState(5000);
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  const [showAddProperty, setShowAddProperty] = useState(false);
  const [newPropName, setNewPropName] = useState('');
  const [newPropCode, setNewPropCode] = useState('');
  const [newPropRate, setNewPropRate] = useState(5500);

  useEffect(() => {
    setActiveTab('overview');
    setPermissionError(null);
  }, [isAuthenticated, authenticatedEmail]);

  if (!isAuthenticated) {
    return (
      <PortalAuthGate
        ecosystemState={ecosystemState}
        onClaimSuperAdmin={onClaimSuperAdmin}
        onLogin={onLogin}
      />
    );
  }

  const hasPerm = (perm: Parameters<typeof actorHasPermissionInState>[2]) =>
    actorHasPermissionInState(ecosystemState, authenticatedEmail, perm);

  const canManageProperties = hasPerm('properties.manage');
  const canApproveBookings = hasPerm('bookings.approve');
  const canVerifyPayments = hasPerm('bookings.verify_payment');
  const canViewFinance = hasPerm('finance.view_ledger');
  const canTransferFinance = hasPerm('finance.transfer_accounts');
  const canApproveRefunds = hasPerm('finance.approve_refunds');
  const canEditCms = hasPerm('cms.edit');
  const canManageTheme = hasPerm('theme.manage');
  const canDeployCms = hasPerm('cms.deploy');
  const canRollbackCms = hasPerm('cms.rollback');
  const canManageUsers = hasPerm('users.manage');
  const canRevokeSessions = hasPerm('sessions.revoke');
  const canManageSettings = hasPerm('settings.manage');
  const canManageBackups = hasPerm('backups.manage');
  const canViewAudit = hasPerm('audit.view');

  const totalLiabilityHeld = ecosystemState.accounts
    .filter((a) => a.isLiabilityAccount)
    .reduce((sum, a) => sum + a.currentBalancePkr, 0);

  const operatingCashAndBank = ecosystemState.accounts
    .filter((a) => !a.isLiabilityAccount)
    .reduce((sum, a) => sum + a.currentBalancePkr, 0);

  const pendingApprovalsCount = ecosystemState.bookings.filter(
    (b) => b.status === 'pending_approval'
  ).length;

  const togglePropertyActive = (id: number) => {
    setPermissionError(null);
    if (!canManageProperties) {
      setPermissionError('Forbidden: requires properties.manage permission.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) =>
        p.id === id ? { ...p, isActive: !p.isActive, updatedAt: new Date().toISOString() } : p
      ),
      auditLogs: [
        {
          id: prev.auditLogs.length + 1,
          actorEmail: authenticatedEmail ?? 'staff',
          action: 'property.toggled_active',
          entityType: 'property',
          entityRef: String(id),
          summary: `Toggled active state on property #${id}.`,
          ipAddress: '127.0.0.1',
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const toggleBookingMode = (id: number) => {
    setPermissionError(null);
    if (!canManageProperties) {
      setPermissionError('Forbidden: requires properties.manage permission.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) =>
        p.id === id
          ? {
              ...p,
              bookingMode: p.bookingMode === 'instant' ? 'approval_required' : 'instant',
              updatedAt: new Date().toISOString(),
            }
          : p
      ),
    }));
  };

  const handleAddProperty = (e: React.FormEvent) => {
    e.preventDefault();
    setPermissionError(null);
    if (!canManageProperties) {
      setPermissionError('Forbidden: requires properties.manage permission.');
      return;
    }
    if (!newPropName.trim() || !newPropCode.trim()) return;
    const nextId = Math.max(0, ...ecosystemState.properties.map((p) => p.id)) + 1;
    const slug = newPropName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const created: PropertyRecord = {
      id: nextId,
      code: newPropCode.trim().toUpperCase(),
      slug: `${slug}-${nextId}`,
      name: newPropName.trim(),
      category: 'single_room',
      floorLabel: 'Custom Floor',
      genderPolicy: 'any',
      bookingMode: 'approval_required',
      pricingModel: 'per_unit',
      supportedDurations: ['daily', 'weekly', 'monthly'],
      minDailyRatePkr: newPropRate,
      maxDailyRatePkr: newPropRate + 1500,
      defaultWeeklyRatePkr: newPropRate * 6,
      minMonthlyRatePkr: newPropRate * 22,
      securityDepositPkr: 10000,
      minOccupants: 1,
      maxOccupants: 2,
      currentOccupancy: 0,
      attachedBath: true,
      furnished: true,
      amenities: ['Attached Bathroom', 'Wi-Fi', 'Backup Power'],
      summary: 'Administrator-configured residency unit.',
      description: 'Dynamically added property unit.',
      heroImage: '/src/assets/images/single_room_attached_1796380540581.jpg',
      galleryImages: [],
      isActive: true,
      updatedAt: new Date().toISOString(),
    };

    onUpdateState((prev) => ({
      ...prev,
      properties: [created, ...prev.properties],
      auditLogs: [
        {
          id: prev.auditLogs.length + 1,
          actorEmail: authenticatedEmail ?? 'staff',
          action: 'property.created',
          entityType: 'property',
          entityRef: created.code,
          summary: `Added configurable property ${created.name} (${created.code}).`,
          ipAddress: '127.0.0.1',
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }));

    setNewPropName('');
    setNewPropCode('');
    setShowAddProperty(false);
  };

  const updateBookingStatus = (bookingCode: string, nextStatus: BookingStatus) => {
    setPermissionError(null);
    if (!canApproveBookings) {
      setPermissionError('Forbidden: requires bookings.approve permission.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.bookingCode === bookingCode
          ? { ...b, status: nextStatus, updatedAt: new Date().toISOString() }
          : b
      ),
      auditLogs: [
        {
          id: prev.auditLogs.length + 1,
          actorEmail: authenticatedEmail ?? 'staff',
          action: 'booking.status_updated',
          entityType: 'booking',
          entityRef: bookingCode,
          summary: `Changed booking ${bookingCode} status to ${nextStatus}.`,
          ipAddress: '127.0.0.1',
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const verifyBookingPayment = (bookingCode: string) => {
    setPermissionError(null);
    if (!canVerifyPayments) {
      setPermissionError('Forbidden: requires bookings.verify_payment permission.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.bookingCode === bookingCode
          ? { ...b, paymentStatus: 'verified', updatedAt: new Date().toISOString() }
          : b
      ),
      auditLogs: [
        {
          id: prev.auditLogs.length + 1,
          actorEmail: authenticatedEmail ?? 'staff',
          action: 'booking.payment_verified',
          entityType: 'booking',
          entityRef: bookingCode,
          summary: `Verified payment receipt for ${bookingCode}.`,
          ipAddress: '127.0.0.1',
          createdAt: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const handleAccountTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setPermissionError(null);
    if (!canTransferFinance) {
      setPermissionError('Forbidden: requires finance.transfer_accounts permission.');
      return;
    }
    if (transferAmount <= 0) return;
    const nowIso = new Date().toISOString();
    const txRef = `TXN-2026-${String(ecosystemState.ledger.length + 1).padStart(4, '0')}`;

    onUpdateState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((acc) => {
        if (acc.id === 2) return { ...acc, currentBalancePkr: acc.currentBalancePkr - transferAmount };
        if (acc.id === 1) return { ...acc, currentBalancePkr: acc.currentBalancePkr + transferAmount };
        return acc;
      }),
      ledger: [
        {
          id: prev.ledger.length + 1,
          transactionRef: txRef,
          idempotencyKey: `xfer-${Date.now()}`,
          entryType: 'account_transfer',
          accountId: 1,
          accountName: 'Front Desk Cash in Hand',
          counterAccountId: 2,
          amountPkr: transferAmount,
          direction: 'credit',
          isLiabilityMovement: false,
          customerCode: null,
          bookingCode: null,
          securityCode: null,
          description: 'Bank to Front Desk petty cash replenishment',
          approvalState: 'approved',
          approvedByEmail: authenticatedEmail,
          createdByEmail: authenticatedEmail ?? 'staff',
          occurredAt: nowIso,
        },
        ...prev.ledger,
      ],
    }));
    setTransferNotice(`Transfer ${txRef} recorded (${formatPkr(transferAmount)}).`);
  };

  const approveSecurityRefund = (securityCode: string) => {
    setPermissionError(null);
    if (!canApproveRefunds) {
      setPermissionError('Forbidden: requires finance.approve_refunds permission.');
      return;
    }
    const dep = ecosystemState.securityDeposits.find((d) => d.securityCode === securityCode);
    if (!dep || dep.refundableBalancePkr <= 0) return;
    const refundAmt = dep.refundableBalancePkr;
    const nowIso = new Date().toISOString();

    onUpdateState((prev) => ({
      ...prev,
      securityDeposits: prev.securityDeposits.map((d) =>
        d.securityCode === securityCode
          ? {
              ...d,
              refundedAmountPkr: d.refundedAmountPkr + refundAmt,
              refundableBalancePkr: 0,
              status: 'fully_refunded',
              refundApprovalState: 'approved',
            }
          : d
      ),
      accounts: prev.accounts.map((acc) =>
        acc.id === 3
          ? { ...acc, currentBalancePkr: Math.max(0, acc.currentBalancePkr - refundAmt) }
          : acc
      ),
      ledger: [
        {
          id: prev.ledger.length + 1,
          transactionRef: `TXN-2026-${String(prev.ledger.length + 1).padStart(4, '0')}`,
          idempotencyKey: `ref-${securityCode}-${Date.now()}`,
          entryType: 'security_refund',
          accountId: 3,
          accountName: 'Security Deposit Liability Account',
          counterAccountId: null,
          amountPkr: refundAmt,
          direction: 'debit',
          isLiabilityMovement: true,
          customerCode: dep.customerCode,
          bookingCode: dep.bookingCode,
          securityCode,
          description: `Approved full refund for ${securityCode}`,
          approvalState: 'approved',
          approvedByEmail: authenticatedEmail,
          createdByEmail: authenticatedEmail ?? 'staff',
          occurredAt: nowIso,
        },
        ...prev.ledger,
      ],
      auditLogs: [
        {
          id: prev.auditLogs.length + 1,
          actorEmail: authenticatedEmail ?? 'staff',
          action: 'finance.security_refund_approved',
          entityType: 'security_deposit',
          entityRef: securityCode,
          summary: `Approved refund of ${formatPkr(refundAmt)} for ${securityCode}.`,
          ipAddress: '127.0.0.1',
          createdAt: nowIso,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const filteredLedger = ecosystemState.ledger.filter((tx) => {
    const q = financeQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (tx.customerCode?.toLowerCase().includes(q) ?? false) ||
      (tx.bookingCode?.toLowerCase().includes(q) ?? false) ||
      (tx.securityCode?.toLowerCase().includes(q) ?? false) ||
      tx.description.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, visible: true },
    { id: 'properties', label: 'Properties', icon: Building2, visible: hasPerm('properties.view') },
    { id: 'bookings', label: 'Bookings', icon: CalendarDays, visible: hasPerm('bookings.view') },
    { id: 'finance', label: 'Finance & Deposits', icon: Landmark, visible: canViewFinance },
    { id: 'cms', label: 'Website Control', icon: Globe, visible: canEditCms || canManageTheme || canDeployCms },
    { id: 'staff_rbac', label: 'Staff & RBAC', icon: Shield, visible: canManageUsers || canRevokeSessions },
    { id: 'settings', label: 'Portal Settings', icon: Settings, visible: canManageSettings || canManageBackups },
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
              src={ecosystemState.cmsConfig.officialLogoPath}
              alt="Prime Executive Residency Official Logo"
              className="h-10 w-auto object-contain"
              referrerPolicy="no-referrer"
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
                    setPermissionError(null);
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

          <div className="flex items-center gap-4">
            <span className="hidden sm:inline-block font-mono text-xs text-slate-600">
              {authenticatedEmail}
            </span>
            <button
              type="button"
              onClick={onLogout}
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
                setPermissionError(null);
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
          {permissionError && (
            <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{permissionError}</span>
            </div>
          )}

          {effectiveTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Active Properties</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                    {ecosystemState.properties.filter((p) => p.isActive).length} /{' '}
                    {ecosystemState.properties.length}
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
                    {canViewFinance ? formatPkr(operatingCashAndBank) : 'Restricted'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Security Deposit Liability</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {canViewFinance ? formatPkr(totalLiabilityHeld) : 'Restricted'}
                  </p>
                </div>
              </div>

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
                        {ecosystemState.bookings.slice(0, 6).map((b) => (
                          <tr key={b.bookingCode} className="hover:bg-slate-50">
                            <td className="px-5 py-3 font-mono text-xs font-medium">{b.bookingCode}</td>
                            <td className="px-5 py-3">{b.customerName}</td>
                            <td className="px-5 py-3">{b.propertyName}</td>
                            <td className="px-5 py-3 text-xs capitalize">{b.status.replace(/_/g, ' ')}</td>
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

          {effectiveTab === 'properties' && hasPerm('properties.view') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Configurable Property Inventory</h2>
                  <p className="text-xs text-slate-500">
                    Add units, toggle booking modes (Instant vs Approval), or deactivate units.
                  </p>
                </div>
                {canManageProperties && (
                  <button
                    type="button"
                    onClick={() => setShowAddProperty((v) => !v)}
                    className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E293B]"
                  >
                    {showAddProperty ? 'Close Form' : 'Add New Property'}
                  </button>
                )}
              </div>

              {showAddProperty && canManageProperties && (
                <form
                  onSubmit={handleAddProperty}
                  className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-4 sm:items-end"
                >
                  <div>
                    <label htmlFor="new-prop-code" className="block text-xs font-medium text-slate-600 mb-1">
                      Unit Code
                    </label>
                    <input
                      id="new-prop-code"
                      type="text"
                      required
                      placeholder="RM-1001"
                      value={newPropCode}
                      onChange={(e) => setNewPropCode(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-prop-name" className="block text-xs font-medium text-slate-600 mb-1">
                      Property Name
                    </label>
                    <input
                      id="new-prop-name"
                      type="text"
                      required
                      placeholder="Room 1001"
                      value={newPropName}
                      onChange={(e) => setNewPropName(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-prop-rate" className="block text-xs font-medium text-slate-600 mb-1">
                      Daily Rate (PKR)
                    </label>
                    <input
                      id="new-prop-rate"
                      type="number"
                      min={1000}
                      value={newPropRate}
                      onChange={(e) => setNewPropRate(Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-[38px] rounded-md bg-[#B6862C] px-4 text-xs font-semibold text-white"
                  >
                    Save Property
                  </button>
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {ecosystemState.properties.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs">{p.code}</td>
                        <td className="px-4 py-3 font-medium">{p.name}</td>
                        <td className="px-4 py-3 text-xs capitalize">{p.genderPolicy}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={!canManageProperties}
                            onClick={() => toggleBookingMode(p.id)}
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
                            disabled={!canManageProperties}
                            onClick={() => togglePropertyActive(p.id)}
                            className={`rounded px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                              p.isActive
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {p.isActive ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {effectiveTab === 'bookings' && hasPerm('bookings.view') && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Reservations &amp; Payment Verification</h2>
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
                    {ecosystemState.bookings.map((b) => (
                      <tr key={b.bookingCode} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs space-y-0.5">
                          <div className="font-semibold">{b.bookingCode}</div>
                          <div className="text-slate-500">{b.customerCode}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-900">{b.customerName}</div>
                          <div className="text-slate-500">
                            {b.checkInDate} → {b.checkOutDate} ({b.occupants} occ.)
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{b.propertyName}</td>
                        <td className="px-4 py-3 text-xs capitalize">{b.status.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-mono">{formatPkr(b.pricing.totalPayablePkr)}</div>
                          <div className="text-slate-500 capitalize">
                            {b.paymentStatus.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          {canApproveBookings && b.status === 'pending_approval' && (
                            <button
                              type="button"
                              onClick={() => updateBookingStatus(b.bookingCode, 'confirmed')}
                              className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                            >
                              Approve
                            </button>
                          )}
                          {canApproveBookings && b.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => updateBookingStatus(b.bookingCode, 'checked_in')}
                              className="rounded bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-white"
                            >
                              Check In
                            </button>
                          )}
                          {canApproveBookings && b.status === 'checked_in' && (
                            <button
                              type="button"
                              onClick={() => updateBookingStatus(b.bookingCode, 'checked_out')}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                            >
                              Check Out
                            </button>
                          )}
                          {canVerifyPayments && b.paymentStatus !== 'verified' && (
                            <button
                              type="button"
                              onClick={() => verifyBookingPayment(b.bookingCode)}
                              className="rounded border border-[#B6862C] px-2.5 py-1 text-xs font-medium text-[#B6862C]"
                            >
                              Verify Payment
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

          {effectiveTab === 'finance' && canViewFinance && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {ecosystemState.accounts.map((acc) => (
                  <div key={acc.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-1">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono">{acc.code}</span>
                      <span>{acc.isLiabilityAccount ? 'Liability (Non-Revenue)' : 'Operating Asset'}</span>
                    </div>
                    <h3 className="text-sm font-semibold">{acc.name}</h3>
                    <p className="font-mono text-xl font-semibold tabular-nums">
                      {formatPkr(acc.currentBalancePkr)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleAccountTransfer}
                  className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5"
                >
                  <h3 className="text-sm font-semibold">Bank to Cash Account Transfer</h3>
                  <p className="text-xs text-slate-500">
                    Records balanced debit/credit entries with idempotency safeguards.
                  </p>
                  <div>
                    <label htmlFor="xfer-amt" className="block text-xs font-medium text-slate-600 mb-1">
                      Amount (PKR)
                    </label>
                    <input
                      id="xfer-amt"
                      type="number"
                      min={500}
                      disabled={!canTransferFinance}
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!canTransferFinance}
                    className="rounded-md bg-[#0F172A] px-4 py-2 text-xs font-medium text-white disabled:bg-slate-300"
                  >
                    Execute Transfer
                  </button>
                  {transferNotice && <p className="text-xs text-emerald-700">{transferNotice}</p>}
                </form>

                <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7">
                  <h3 className="text-sm font-semibold">Security Deposit Liability Registry</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Security ID</th>
                          <th className="px-3 py-2">Booking / Customer</th>
                          <th className="px-3 py-2 text-right">Held Balance</th>
                          <th className="px-3 py-2 text-right">Approval</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {ecosystemState.securityDeposits.map((sec) => (
                          <tr key={sec.securityCode}>
                            <td className="px-3 py-2 font-mono font-semibold">{sec.securityCode}</td>
                            <td className="px-3 py-2">
                              <div>{sec.bookingCode}</div>
                              <div className="text-slate-500">{sec.customerName}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatPkr(sec.refundableBalancePkr)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {sec.refundableBalancePkr > 0 ? (
                                <button
                                  type="button"
                                  disabled={!canApproveRefunds}
                                  onClick={() => approveSecurityRefund(sec.securityCode)}
                                  className="rounded bg-[#B6862C] px-2.5 py-1 font-medium text-white disabled:opacity-50"
                                >
                                  Approve Full Refund
                                </button>
                              ) : (
                                <span className="text-emerald-700">Refunded</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h3 className="text-sm font-semibold">Financial Ledger</h3>
                  <input
                    type="search"
                    value={financeQuery}
                    onChange={(e) => setFinanceQuery(e.target.value)}
                    placeholder="Search by PER-CUS, PER-BKG, or PER-SEC..."
                    className="w-full max-w-xs rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                  />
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
                      {filteredLedger.map((tx) => (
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

          {effectiveTab === 'cms' && (canEditCms || canManageTheme || canDeployCms) && (
            <WebsiteControlCenter
              ecosystemState={ecosystemState}
              authenticatedEmail={authenticatedEmail}
              canEditCms={canEditCms}
              canManageTheme={canManageTheme}
              canDeployCms={canDeployCms}
              canRollbackCms={canRollbackCms}
              onUpdateState={onUpdateState}
            />
          )}

          {effectiveTab === 'staff_rbac' && (canManageUsers || canRevokeSessions) && (
            <StaffAccessManager
              ecosystemState={ecosystemState}
              authenticatedEmail={authenticatedEmail}
              canManageUsers={canManageUsers}
              canRevokeSessions={canRevokeSessions}
              onUpdateState={onUpdateState}
            />
          )}

          {effectiveTab === 'settings' && (canManageSettings || canManageBackups) && (
            <PortalSettingsManager
              ecosystemState={ecosystemState}
              authenticatedEmail={authenticatedEmail}
              canManageSettings={canManageSettings}
              canManageBackups={canManageBackups}
              onUpdateState={onUpdateState}
              onPortalSlugChanged={(nextSlug) => onNavigate(nextSlug)}
            />
          )}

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
                    {ecosystemState.auditLogs.map((log) => (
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
    </div>
  );
};
