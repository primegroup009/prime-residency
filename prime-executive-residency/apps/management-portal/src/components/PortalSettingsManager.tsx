import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import type { SystemSettings } from '../../../../shared/types';
import { ApiClientError, apiClient } from '../../../../shared/services/apiClient';
import { sanitizePortalSlug } from '../../../../shared/services/rbacEnforcement';
import { validatePasswordStrength } from '../../../../shared/validation/validators';

interface PortalSettingsManagerProps {
  systemSettings: SystemSettings;
  authenticatedEmail: string | null;
  canManageSettings: boolean;
  canManageBackups: boolean;
  onSettingsUpdated: (next: SystemSettings) => void;
  onPortalSlugChanged: (nextSlug: string) => void;
}

export const PortalSettingsManager: React.FC<PortalSettingsManagerProps> = ({
  systemSettings,
  authenticatedEmail,
  canManageSettings,
  canManageBackups,
  onSettingsUpdated,
  onPortalSlugChanged,
}) => {
  const [slugDraft, setSlugDraft] = useState(systemSettings.portalRouteSlug);
  const [ttlMinutes, setTtlMinutes] = useState(systemSettings.sessionTtlMinutes);
  const [idleMinutes, setIdleMinutes] = useState(systemSettings.idleTimeoutMinutes ?? 60);
  const [maxFailed, setMaxFailed] = useState(systemSettings.maxFailedLoginAttempts);
  const [lockoutMins, setLockoutMins] = useState(systemSettings.lockoutMinutes);
  const [savingSettings, setSavingSettings] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlugDraft(systemSettings.portalRouteSlug);
    setTtlMinutes(systemSettings.sessionTtlMinutes);
    setIdleMinutes(systemSettings.idleTimeoutMinutes ?? 60);
    setMaxFailed(systemSettings.maxFailedLoginAttempts);
    setLockoutMins(systemSettings.lockoutMinutes);
  }, [systemSettings]);

  const shareableUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${systemSettings.portalRouteSlug}`
      : systemSettings.portalRouteSlug;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);

    if (!canManageSettings) {
      setError('Forbidden: requires settings.manage permission.');
      return;
    }

    const slugCheck = sanitizePortalSlug(slugDraft);
    if (!slugCheck.ok) {
      setError(slugCheck.message);
      return;
    }

    setSavingSettings(true);
    try {
      const saved = await apiClient.updatePortalSettings({
        portalRouteSlug: slugCheck.slug,
        sessionTtlMinutes: ttlMinutes,
        idleTimeoutMinutes: idleMinutes,
        maxFailedLoginAttempts: maxFailed,
        lockoutMinutes: lockoutMins,
      });
      onSettingsUpdated(saved);
      setSlugDraft(saved.portalRouteSlug);
      if (saved.portalRouteSlug !== systemSettings.portalRouteSlug) {
        onPortalSlugChanged(saved.portalRouteSlug);
      }
      setNotice(`Security policy saved. Private portal route is ${saved.portalRouteSlug}.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save portal settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      setError(strength.reason ?? 'New password does not meet strength requirements.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setChangingPass(true);
    try {
      await apiClient.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setNotice('Password updated. Other active sessions for your account have been revoked.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to change password.');
    } finally {
      setChangingPass(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setNotice('Private portal link copied to clipboard.');
    } catch {
      setNotice(`Shareable private URL: ${shareableUrl}`);
    }
  };

  const handleExportBackup = async () => {
    setNotice(null);
    setError(null);
    if (!canManageBackups) {
      setError('Forbidden: requires backups.manage permission.');
      return;
    }
    setExportingBackup(true);
    try {
      const snapshot = await apiClient.exportBackup();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `per-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Production backup snapshot exported by ${authenticatedEmail ?? 'staff'}.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to export server backup.');
    } finally {
      setExportingBackup(false);
    }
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveSettings}
          className="rounded-lg border border-slate-200 bg-white p-6 space-y-5 lg:col-span-7"
        >
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="h-4 w-4 text-[#B6862C]" />
              <span>Private Portal Route &amp; Authentication Policy</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              The Management Portal is completely hidden from public menus, footers, and search
              indexes. Share this private link only with authorized staff members.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <p className="text-xs font-medium text-slate-600">Current Private Direct-Access Link</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900">
                {shareableUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Link</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="portal-slug-input" className="block text-xs font-medium text-slate-600 mb-1">
              Configurable Portal URL Slug (6–60 lowercase letters, numbers, hyphens)
            </label>
            <input
              id="portal-slug-input"
              type="text"
              required
              disabled={!canManageSettings || savingSettings}
              value={slugDraft}
              onChange={(e) => setSlugDraft(e.target.value)}
              placeholder="/per-management-access"
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="sec-ttl" className="block text-xs font-medium text-slate-600 mb-1">
                Session TTL (Mins)
              </label>
              <input
                id="sec-ttl"
                type="number"
                min={30}
                max={1440}
                disabled={!canManageSettings || savingSettings}
                value={ttlMinutes}
                onChange={(e) => setTtlMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sec-idle" className="block text-xs font-medium text-slate-600 mb-1">
                Idle Timeout (Mins)
              </label>
              <input
                id="sec-idle"
                type="number"
                min={15}
                max={240}
                disabled={!canManageSettings || savingSettings}
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sec-maxf" className="block text-xs font-medium text-slate-600 mb-1">
                Max Failed Logins
              </label>
              <input
                id="sec-maxf"
                type="number"
                min={3}
                max={12}
                disabled={!canManageSettings || savingSettings}
                value={maxFailed}
                onChange={(e) => setMaxFailed(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sec-lock" className="block text-xs font-medium text-slate-600 mb-1">
                Lockout (Mins)
              </label>
              <input
                id="sec-lock"
                type="number"
                min={5}
                max={120}
                disabled={!canManageSettings || savingSettings}
                value={lockoutMins}
                onChange={(e) => setLockoutMins(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!canManageSettings || savingSettings}
            className="rounded-md bg-[#0F172A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:bg-slate-300"
          >
            {savingSettings ? 'Saving Policy...' : 'Save Portal Route & Security Policy'}
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="text-base font-semibold">Backups &amp; Disaster Recovery</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Download a live database snapshot of property configurations, bookings, customer
              records, financial accounts, security deposit liabilities, CMS pages, and published
              theme settings. Password hashes and session tokens are excluded.
            </p>
            <button
              type="button"
              disabled={!canManageBackups || exportingBackup}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 rounded-md border border-[#B6862C] bg-[#B6862C]/10 px-4 py-2.5 text-xs font-semibold text-[#7C5A18] hover:bg-[#B6862C]/20 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{exportingBackup ? 'Exporting Snapshot...' : 'Export Full Ecosystem Backup (.json)'}</span>
            </button>
          </div>

          <form
            onSubmit={handleChangePassword}
            className="rounded-lg border border-slate-200 bg-white p-6 space-y-3"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Lock className="h-4 w-4 text-[#B6862C]" />
              <span>Change Your Account Password</span>
            </h3>
            <div>
              <label htmlFor="cur-pw" className="block text-xs font-medium text-slate-600 mb-1">
                Current Password
              </label>
              <input
                id="cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="new-pw" className="block text-xs font-medium text-slate-600 mb-1">
                New Password (12+ chars, upper/lower/digit)
              </label>
              <input
                id="new-pw"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="conf-pw" className="block text-xs font-medium text-slate-600 mb-1">
                Confirm New Password
              </label>
              <input
                id="conf-pw"
                type="password"
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={changingPass}
              className="rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
            >
              {changingPass ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
