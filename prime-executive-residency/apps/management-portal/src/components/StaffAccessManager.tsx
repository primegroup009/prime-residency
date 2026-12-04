import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import type { PermissionKey, StaffUser } from '../../../../shared/types';
import {
  countActiveSuperAdmins,
  getActorEffectivePermissions,
} from '../../../../shared/services/rbacEnforcement';
import {
  createStaffMemberInState,
  deleteStaffMemberInState,
  revokeSessionInState,
  toggleStaffActiveInState,
  updateStaffMemberInState,
  type ResidencyEcosystemState,
} from '../../../../shared/services/residencyStore';

interface StaffAccessManagerProps {
  ecosystemState: ResidencyEcosystemState;
  authenticatedEmail: string | null;
  canManageUsers: boolean;
  canRevokeSessions: boolean;
  onUpdateState: (updater: (prev: ResidencyEcosystemState) => ResidencyEcosystemState) => void;
}

const PERMISSION_GROUPS: Array<{ group: string; keys: Array<{ key: PermissionKey; label: string }> }> = [
  {
    group: 'Operations & Properties',
    keys: [
      { key: 'properties.view', label: 'View Properties' },
      { key: 'properties.manage', label: 'Edit / Toggle Properties' },
      { key: 'bookings.view', label: 'View Bookings' },
      { key: 'bookings.create', label: 'Create Bookings' },
      { key: 'bookings.approve', label: 'Approve / Check-In / Out' },
      { key: 'bookings.verify_payment', label: 'Verify Payment Receipts' },
      { key: 'customers.view', label: 'View Customers' },
      { key: 'customers.manage', label: 'Manage Customers' },
    ],
  },
  {
    group: 'Finance & Security Deposits',
    keys: [
      { key: 'finance.view_ledger', label: 'View Ledger' },
      { key: 'finance.record_receipt', label: 'Record Receipts' },
      { key: 'finance.record_expense', label: 'Record Expenses' },
      { key: 'finance.transfer_accounts', label: 'Account Transfers' },
      { key: 'finance.approve_refunds', label: 'Approve Security Refunds' },
      { key: 'finance.approve_high_value', label: 'High-Value Approval' },
    ],
  },
  {
    group: 'Website Control, Theme & SEO',
    keys: [
      { key: 'cms.edit', label: 'Edit Website Content, Media, SEO' },
      { key: 'theme.manage', label: 'Customize & Publish Theme' },
      { key: 'cms.deploy', label: 'Publish & Export Website Package' },
      { key: 'cms.rollback', label: 'Restore Version Snapshots' },
    ],
  },
  {
    group: 'Security, Staff & Settings',
    keys: [
      { key: 'users.manage', label: 'Manage Staff Accounts' },
      { key: 'roles.manage', label: 'Assign Roles & Permissions' },
      { key: 'sessions.revoke', label: 'Revoke Active Sessions' },
      { key: 'audit.view', label: 'View Audit Trail' },
      { key: 'backups.manage', label: 'Export System Backups' },
      { key: 'settings.manage', label: 'Configure Portal URL & Policies' },
    ],
  },
];

export const StaffAccessManager: React.FC<StaffAccessManagerProps> = ({
  ecosystemState,
  authenticatedEmail,
  canManageUsers,
  canRevokeSessions,
  onUpdateState,
}) => {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<string[]>(['cms_publisher']);
  const [directPerms, setDirectPerms] = useState<PermissionKey[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeSuperCount = countActiveSuperAdmins(ecosystemState.staffUsers);

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setSelectedRoles(['cms_publisher']);
    setDirectPerms([]);
  };

  const startEdit = (user: StaffUser) => {
    setNotice(null);
    setError(null);
    setEditingId(user.id);
    setFullName(user.fullName);
    setEmail(user.email);
    setPassword('');
    setSelectedRoles(user.roles);
    setDirectPerms(user.directPermissions);
  };

  const toggleRole = (slug: string) => {
    setSelectedRoles((prev) =>
      prev.includes(slug) ? prev.filter((r) => r !== slug) : [...prev, slug]
    );
  };

  const toggleDirectPerm = (key: PermissionKey) => {
    setDirectPerms((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);

    if (editingId !== null) {
      const res = await updateStaffMemberInState(ecosystemState, authenticatedEmail, editingId, {
        fullName,
        roles: selectedRoles,
        directPermissions: directPerms,
        newPassword: password || undefined,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onUpdateState(() => res.nextState);
      setNotice('Staff member account and permissions updated.');
      resetForm();
      return;
    }

    const res = await createStaffMemberInState(ecosystemState, authenticatedEmail, {
      fullName,
      email,
      password,
      roles: selectedRoles,
      directPermissions: directPerms,
    });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setNotice(`Staff account created for ${res.createdUser.email}. They can now sign in with their credentials.`);
    resetForm();
  };

  const handleToggleActive = (userId: number) => {
    setNotice(null);
    setError(null);
    const res = toggleStaffActiveInState(ecosystemState, authenticatedEmail, userId);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setNotice('Staff activation status updated.');
  };

  const handleDeleteUser = (userId: number) => {
    setNotice(null);
    setError(null);
    const res = deleteStaffMemberInState(ecosystemState, authenticatedEmail, userId);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    if (editingId === userId) resetForm();
    setNotice('Staff account removed.');
  };

  const handleRevokeSession = (sessionId: string) => {
    setNotice(null);
    setError(null);
    const res = revokeSessionInState(ecosystemState, authenticatedEmail, sessionId);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setNotice(`Session ${sessionId} revoked.`);
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Create / Edit Staff Form */}
        <form
          onSubmit={handleSaveStaff}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 xl:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus className="h-4 w-4 text-[#B6862C]" />
              <span>{editingId !== null ? 'Edit Staff Member' : 'Add Staff Account'}</span>
            </h2>
            {editingId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {!canManageUsers && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Restricted view: requires <code className="font-mono">users.manage</code> permission.
            </div>
          )}

          <div>
            <label htmlFor="staff-name" className="block text-xs font-medium text-slate-600 mb-1">
              Full Name *
            </label>
            <input
              id="staff-name"
              type="text"
              required
              disabled={!canManageUsers}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Staff member full name"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="staff-email" className="block text-xs font-medium text-slate-600 mb-1">
              Staff Email *
            </label>
            <input
              id="staff-email"
              type="email"
              required
              disabled={!canManageUsers || editingId !== null}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@primeexecutiveresidency.com"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="staff-pass" className="block text-xs font-medium text-slate-600 mb-1">
              {editingId !== null
                ? 'Reset Password (leave blank to keep current)'
                : 'Initial Password (12+ chars, upper/lower/digit) *'}
            </label>
            <div className="relative">
              <input
                id="staff-pass"
                type={showPass ? 'text' : 'password'}
                required={editingId === null}
                disabled={!canManageUsers}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 12 strong characters"
                className="w-full rounded-md border border-slate-300 py-2 pl-3 pr-9 text-sm disabled:bg-slate-50"
              />
              <button
                type="button"
                aria-label={showPass ? 'Hide password' : 'Show password'}
                onClick={() => setShowPass((p) => !p)}
                className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-500"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">Assigned Roles</p>
            <div className="space-y-1.5 rounded-md border border-slate-200 p-3">
              {ecosystemState.roles.map((role) => (
                <label key={role.slug} className="flex items-start gap-2 text-xs">
                  <input
                    type="checkbox"
                    disabled={!canManageUsers}
                    checked={selectedRoles.includes(role.slug)}
                    onChange={() => toggleRole(role.slug)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-slate-900">{role.name}</strong>
                    <span className="block text-slate-500">{role.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">
              Granular Module Permission Overrides (Optional)
            </p>
            <div className="max-h-56 overflow-y-auto space-y-3 rounded-md border border-slate-200 p-3">
              {PERMISSION_GROUPS.map((grp) => (
                <div key={grp.group} className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {grp.group}
                  </p>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {grp.keys.map((item) => (
                      <label key={item.key} className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          disabled={!canManageUsers}
                          checked={directPerms.includes(item.key)}
                          onChange={() => toggleDirectPerm(item.key)}
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={!canManageUsers}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:bg-slate-300"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{editingId !== null ? 'Save Staff Updates' : 'Create Staff Account'}</span>
          </button>
        </form>

        {/* Staff Directory & Protection */}
        <div className="space-y-6 xl:col-span-7">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">
                  Staff Accounts &amp; Role Assignments ({ecosystemState.staffUsers.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Last active Super Administrator protection is permanently enforced server-side.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                <ShieldCheck className="h-3.5 w-3.5 text-[#B6862C]" />
                <span>{activeSuperCount} Active Super Admin</span>
              </span>
            </div>

            <div className="space-y-3">
              {ecosystemState.staffUsers.map((user) => {
                const isLastActiveSuper =
                  user.isActive &&
                  (user.isSuperAdmin || user.roles.includes('super_admin')) &&
                  activeSuperCount <= 1;
                const effectiveCount = getActorEffectivePermissions(user, ecosystemState.roles).length;

                return (
                  <div
                    key={user.id}
                    className="rounded-lg border border-slate-200 p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {user.fullName}
                          </span>
                          {isLastActiveSuper && (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              <Lock className="h-3 w-3" />
                              Protected Primary Super Admin
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-slate-600">{user.email}</p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          user.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {user.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span>Roles: {user.roles.join(', ') || 'Custom'}</span>
                      <span>·</span>
                      <span>{effectiveCount} effective permissions</span>
                      {user.lastLoginAt && (
                        <>
                          <span>·</span>
                          <span>Last login: {user.lastLoginAt.slice(0, 16).replace('T', ' ')}</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!canManageUsers}
                        onClick={() => startEdit(user)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canManageUsers || isLastActiveSuper}
                        title={
                          isLastActiveSuper
                            ? 'Last active Super Administrator cannot be deactivated'
                            : undefined
                        }
                        onClick={() => handleToggleActive(user.id)}
                        className="rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {user.isActive ? 'Deactivate' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        disabled={!canManageUsers || isLastActiveSuper}
                        title={
                          isLastActiveSuper
                            ? 'Last active Super Administrator cannot be deleted'
                            : undefined
                        }
                        onClick={() => handleDeleteUser(user.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Sessions Registry */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold">Staff Login Sessions</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Session ID</th>
                    <th className="px-3 py-2">Staff Email</th>
                    <th className="px-3 py-2">Issued</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {ecosystemState.sessions.slice(0, 12).map((sess) => {
                    const active = !sess.revokedAt && Date.parse(sess.expiresAt) > Date.now();
                    return (
                      <tr key={sess.sessionId}>
                        <td className="px-3 py-2 font-mono">{sess.sessionId}</td>
                        <td className="px-3 py-2">{sess.email}</td>
                        <td className="px-3 py-2 text-slate-500">
                          {sess.issuedAt.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="px-3 py-2">
                          {sess.revokedAt ? 'Revoked' : active ? 'Active' : 'Expired'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {active && canRevokeSessions && (
                            <button
                              type="button"
                              onClick={() => handleRevokeSession(sess.sessionId)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-red-700 hover:bg-red-50"
                            >
                              <XCircle className="h-3 w-3" />
                              <span>Revoke</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
