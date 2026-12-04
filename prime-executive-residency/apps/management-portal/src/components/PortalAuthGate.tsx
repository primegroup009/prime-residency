import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { OFFICIAL_PER_LOGO_PATH } from '../../../../shared/data/initialInventory';
import type { ResidencyEcosystemState } from '../../../../shared/services/residencyStore';

interface PortalAuthGateProps {
  ecosystemState: ResidencyEcosystemState;
  onClaimSuperAdmin: (email: string, password: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onLogin: (email: string, password: string) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export const PortalAuthGate: React.FC<PortalAuthGateProps> = ({
  ecosystemState,
  onClaimSuperAdmin,
  onLogin,
}) => {
  const canInitializeAdmin = ecosystemState.superAdminCredentialHash === null;
  const [setupMode, setSetupMode] = useState(false);

  // Strictly empty initial fields — never prefill any email or password
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid authorized staff email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    if (setupMode && canInitializeAdmin) {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await onClaimSuperAdmin(trimmedEmail, password);
      setSubmitting(false);
      if (!res.ok) setError(res.message);
      return;
    }

    setSubmitting(true);
    const res = await onLogin(trimmedEmail, password);
    setSubmitting(false);
    if (!res.ok) setError(res.message);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F4F6] px-6 py-12">
      <div className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-8 shadow-sm space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="rounded-lg bg-white p-1">
            <img
              src={ecosystemState.cmsConfig.officialLogoPath || OFFICIAL_PER_LOGO_PATH}
              alt="Prime Executive Residency Official Logo"
              className="h-20 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[#111827]">
              {setupMode && canInitializeAdmin
                ? 'Administrator Initialization'
                : 'Management Portal Sign In'}
            </h1>
            <p className="mt-1 text-xs text-[#6B7280]">
              {setupMode && canInitializeAdmin
                ? 'Set a strong initial administrator password (12+ characters with upper, lower, and digit).'
                : 'Private internal management access for authorized staff only.'}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="portal-email" className="block text-xs font-medium text-[#374151] mb-1">
              Email Address
            </label>
            <input
              id="portal-email"
              name="staff_email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter authorized staff email"
              className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-sm text-[#111827] focus:border-[#0F172A] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="portal-pass" className="block text-xs font-medium text-[#374151] mb-1">
              {setupMode && canInitializeAdmin ? 'New Password' : 'Password'}
            </label>
            <div className="relative">
              <input
                id="portal-pass"
                name="staff_password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-lg border border-[#D1D5DB] bg-white py-2.5 pl-3 pr-10 text-sm text-[#111827] focus:border-[#0F172A] focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {setupMode && canInitializeAdmin && (
            <div>
              <label htmlFor="portal-confirm" className="block text-xs font-medium text-[#374151] mb-1">
                Confirm Password
              </label>
              <input
                id="portal-confirm"
                name="staff_password_confirm"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-sm text-[#111827] focus:border-[#0F172A] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            <span>
              {submitting
                ? 'Verifying...'
                : setupMode && canInitializeAdmin
                ? 'Complete Administrator Setup'
                : 'Sign In'}
            </span>
          </button>
        </form>

        <div className="border-t border-[#E5E7EB] pt-4 text-center space-y-2 text-xs text-[#6B7280]">
          <p>Forgot your password or need access? Please contact your administrator.</p>
          {canInitializeAdmin && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setPassword('');
                setConfirmPassword('');
                setSetupMode((prev) => !prev);
              }}
              className="font-medium text-[#374151] underline hover:text-[#0F172A]"
            >
              {setupMode ? 'Back to Standard Sign In' : 'First-time administrator setup'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
