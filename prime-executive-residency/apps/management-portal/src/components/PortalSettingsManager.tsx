import React, { useState } from 'react';
import { CheckCircle2, Copy, Download, KeyRound, ShieldAlert } from 'lucide-react';
import {
  updateSystemSettingsInState,
  type ResidencyEcosystemState,
} from '../../../../shared/services/residencyStore';

interface PortalSettingsManagerProps {
  ecosystemState: ResidencyEcosystemState;
  authenticatedEmail: string | null;
  canManageSettings: boolean;
  canManageBackups: boolean;
  onUpdateState: (updater: (prev: ResidencyEcosystemState) => ResidencyEcosystemState) => void;
  onPortalSlugChanged: (nextSlug: string) => void;
}

export const PortalSettingsManager: React.FC<PortalSettingsManagerProps> = ({
  ecosystemState,
  authenticatedEmail,
  canManageSettings,
  canManageBackups,
  onUpdateState,
  onPortalSlugChanged,
}) => {
  const [slugDraft, setSlugDraft] = useState(ecosystemState.systemSettings.portalRouteSlug);
  const [ttlMinutes, setTtlMinutes] = useState(ecosystemState.systemSettings.sessionTtlMinutes);
  const [maxFailed, setMaxFailed] = useState(ecosystemState.systemSettings.maxFailedLoginAttempts);
  const [lockoutMins, setLockoutMins] = useState(ecosystemState.systemSettings.lockoutMinutes);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shareableUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/#${ecosystemState.systemSettings.portalRouteSlug}`
      : `#${ecosystemState.systemSettings.portalRouteSlug}`;

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);

    const res = updateSystemSettingsInState(ecosystemState, authenticatedEmail, {
      portalRouteSlug: slugDraft,
      sessionTtlMinutes: ttlMinutes,
      maxFailedLoginAttempts: maxFailed,
      lockoutMinutes: lockoutMins,
    });

    if (!res.ok) {
      setError(res.message);
      return;
    }

    onUpdateState(() => res.nextState);
    const updatedSlug = res.nextState.systemSettings.portalRouteSlug;
    setSlugDraft(updatedSlug);
    onPortalSlugChanged(updatedSlug);
    setNotice(`Settings saved. Private portal route is now ${updatedSlug}.`);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setNotice('Private portal link copied to clipboard.');
    } catch {
      setNotice(`Shareable private URL: ${shareableUrl}`);
    }
  };

  const handleExportBackup = () => {
    if (!canManageBackups) {
      setError('Forbidden: requires backups.manage permission.');
      return;
    }
    const safeSnapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: authenticatedEmail,
      properties: ecosystemState.properties,
      customers: ecosystemState.customers,
      bookings: ecosystemState.bookings,
      accounts: ecosystemState.accounts,
      ledger: ecosystemState.ledger,
      securityDeposits: ecosystemState.securityDeposits,
      cmsConfig: ecosystemState.cmsConfig,
      publishedTheme: ecosystemState.publishedTheme,
      reviews: ecosystemState.reviews,
      seasonalOffers: ecosystemState.seasonalOffers,
      systemSettings: ecosystemState.systemSettings,
    };

    const blob = new Blob([JSON.stringify(safeSnapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `per-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Complete operations, finance, and CMS backup exported.');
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
              disabled={!canManageSettings}
              value={slugDraft}
              onChange={(e) => setSlugDraft(e.target.value)}
              placeholder="/per-management-access"
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="sec-ttl" className="block text-xs font-medium text-slate-600 mb-1">
                Session Expiry (Mins)
              </label>
              <input
                id="sec-ttl"
                type="number"
                min={30}
                max={1440}
                disabled={!canManageSettings}
                value={ttlMinutes}
                onChange={(e) => setTtlMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sec-maxf" className="block text-xs font-medium text-slate-600 mb-1">
                Max Failed Attempts
              </label>
              <input
                id="sec-maxf"
                type="number"
                min={3}
                max={12}
                disabled={!canManageSettings}
                value={maxFailed}
                onChange={(e) => setMaxFailed(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sec-lock" className="block text-xs font-medium text-slate-600 mb-1">
                Lockout Window (Mins)
              </label>
              <input
                id="sec-lock"
                type="number"
                min={5}
                max={120}
                disabled={!canManageSettings}
                value={lockoutMins}
                onChange={(e) => setLockoutMins(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!canManageSettings}
            className="rounded-md bg-[#0F172A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:bg-slate-300"
          >
            Save Portal Route &amp; Security Policy
          </button>
        </form>

        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4 lg:col-span-5">
          <h3 className="text-base font-semibold">Backups &amp; Disaster Recovery</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Download a complete snapshot of property configurations, bookings, customer records,
            financial ledger entries, security deposit liabilities, CMS pages, and published theme
            settings. Password hashes and active session secrets are excluded from backup archives.
          </p>
          <button
            type="button"
            disabled={!canManageBackups}
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 rounded-md border border-[#B6862C] bg-[#B6862C]/10 px-4 py-2.5 text-xs font-semibold text-[#7C5A18] hover:bg-[#B6862C]/20 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Export Full Ecosystem Backup (.json)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
