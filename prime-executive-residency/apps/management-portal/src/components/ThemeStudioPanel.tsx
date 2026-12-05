import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  ShieldAlert,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import { INITIAL_THEME_CONFIG } from '../../../../shared/data/initialInventory';
import type { CmsSiteConfig, CmsThemeConfig } from '../../../../shared/types';
import { ApiClientError, apiClient } from '../../../../shared/services/apiClient';
import { computeThemeCssVars } from '../../../../shared/services/rbacEnforcement';

export interface ThemeVersionRecord {
  versionId: string;
  label: string;
  theme: CmsThemeConfig;
  isPublished: boolean;
  isDraft: boolean;
  createdAt: string;
}

interface ThemeStudioPanelProps {
  cmsConfig: CmsSiteConfig;
  publishedTheme: CmsThemeConfig;
  themeVersions: ThemeVersionRecord[];
  canManageTheme: boolean;
  onThemesChanged: () => Promise<void>;
}

const DARK_PRESET: CmsThemeConfig = {
  ...INITIAL_THEME_CONFIG,
  appearanceMode: 'dark',
  primaryColor: '#F3F4F6',
  secondaryColor: '#1E2430',
  accentColor: '#D4A84F',
  backgroundColor: '#0F131A',
  surfaceColor: '#171C26',
  textColor: '#F3F4F6',
  mutedTextColor: '#9CA3AF',
  buttonBgColor: '#D4A84F',
  buttonTextColor: '#0F131A',
  headerBgColor: '#141923',
  headerTextColor: '#F3F4F6',
  footerBgColor: '#141923',
  footerTextColor: '#9CA3AF',
};

const COLOR_FIELDS: Array<{ key: keyof CmsThemeConfig; label: string }> = [
  { key: 'primaryColor', label: 'Primary Color' },
  { key: 'secondaryColor', label: 'Secondary Surface' },
  { key: 'accentColor', label: 'Accent Gold / Brand' },
  { key: 'backgroundColor', label: 'Page Background' },
  { key: 'surfaceColor', label: 'Card Surface' },
  { key: 'textColor', label: 'Body Text Color' },
  { key: 'mutedTextColor', label: 'Muted Text Color' },
  { key: 'buttonBgColor', label: 'Primary Button Bg' },
  { key: 'buttonTextColor', label: 'Primary Button Text' },
  { key: 'headerBgColor', label: 'Header Background' },
  { key: 'headerTextColor', label: 'Header Text' },
  { key: 'footerBgColor', label: 'Footer Background' },
  { key: 'footerTextColor', label: 'Footer Text' },
];

export const ThemeStudioPanel: React.FC<ThemeStudioPanelProps> = ({
  cmsConfig,
  publishedTheme,
  themeVersions,
  canManageTheme,
  onThemesChanged,
}) => {
  const [draft, setDraft] = useState<CmsThemeConfig>(publishedTheme);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [publishLabel, setPublishLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(publishedTheme);
  }, [publishedTheme]);

  const cssVars = computeThemeCssVars(draft);

  const handleSaveTheme = async (publishNow: boolean, themeToSave: CmsThemeConfig = draft, label?: string) => {
    setNotice(null);
    setError(null);
    if (!canManageTheme) {
      setError('Forbidden: requires theme.manage permission.');
      return;
    }
    setSaving(true);
    try {
      const lbl = label || publishLabel || `${themeToSave.appearanceMode} Theme ${publishNow ? 'Release' : 'Draft'}`;
      const res = await apiClient.saveTheme(themeToSave, lbl, publishNow);
      await onThemesChanged();
      if (publishNow) {
        setPublishLabel('');
        setNotice(`Theme ${res.versionId} published live to the Public Booking Website.`);
      } else {
        setNotice(`Theme draft ${res.versionId} saved (not yet published publicly).`);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save theme configuration.');
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (mode: 'light' | 'dark') => {
    setDraft(mode === 'light' ? INITIAL_THEME_CONFIG : DARK_PRESET);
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

      {!canManageTheme && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Read-only view: your assigned role does not include <code className="font-mono">theme.manage</code>.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 xl:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Palette className="h-4 w-4 text-[#B6862C]" />
              <span>Theme Colors, Typography &amp; Layout</span>
            </h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!canManageTheme || saving}
                onClick={() => applyPreset('light')}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                Light Mode Preset
              </button>
              <button
                type="button"
                disabled={!canManageTheme || saving}
                onClick={() => applyPreset('dark')}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                Dark Mode Preset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {COLOR_FIELDS.map((field) => {
              const val = String(draft[field.key]);
              return (
                <div key={field.key} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2">
                  <label htmlFor={`thm-${field.key}`} className="text-xs font-medium text-slate-700">
                    {field.label}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id={`thm-${field.key}`}
                      type="color"
                      disabled={!canManageTheme || saving}
                      value={val}
                      onChange={(e) => setDraft((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="h-6 w-7 cursor-pointer rounded border border-slate-300 p-0"
                    />
                    <span className="font-mono text-[11px] text-slate-500">{val}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="thm-hfont" className="block text-xs font-medium text-slate-600 mb-1">
                Heading Font
              </label>
              <select
                id="thm-hfont"
                disabled={!canManageTheme || saving}
                value={draft.headingFont}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    headingFont: e.target.value as CmsThemeConfig['headingFont'],
                  }))
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Cormorant Garamond">Cormorant Garamond</option>
                <option value="Playfair Display">Playfair Display</option>
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Inter">Inter</option>
              </select>
            </div>

            <div>
              <label htmlFor="thm-bfont" className="block text-xs font-medium text-slate-600 mb-1">
                Body Font
              </label>
              <select
                id="thm-bfont"
                disabled={!canManageTheme || saving}
                value={draft.bodyFont}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    bodyFont: e.target.value as CmsThemeConfig['bodyFont'],
                  }))
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Inter">Inter</option>
                <option value="Georgia">Georgia</option>
                <option value="system-ui">System UI</option>
              </select>
            </div>

            <div>
              <label htmlFor="thm-hscale" className="block text-xs font-medium text-slate-600 mb-1">
                Heading Scale &amp; Weight
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="thm-hscale"
                  disabled={!canManageTheme || saving}
                  value={draft.headingScale}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      headingScale: e.target.value as CmsThemeConfig['headingScale'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="compact">Compact</option>
                  <option value="standard">Standard</option>
                  <option value="editorial">Editorial</option>
                </select>
                <select
                  aria-label="Heading weight"
                  disabled={!canManageTheme || saving}
                  value={draft.headingWeight}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      headingWeight: e.target.value as CmsThemeConfig['headingWeight'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="500">Medium (500)</option>
                  <option value="600">Semibold (600)</option>
                  <option value="700">Bold (700)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="thm-bsize" className="block text-xs font-medium text-slate-600 mb-1">
                Base Font Size &amp; Radius
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="thm-bsize"
                  disabled={!canManageTheme || saving}
                  value={draft.bodySizePx}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      bodySizePx: Number(e.target.value) as CmsThemeConfig['bodySizePx'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value={14}>14px</option>
                  <option value={15}>15px</option>
                  <option value={16}>16px</option>
                  <option value={17}>17px</option>
                </select>
                <select
                  aria-label="Border radius"
                  disabled={!canManageTheme || saving}
                  value={draft.borderRadius}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      borderRadius: e.target.value as CmsThemeConfig['borderRadius'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="none">Square (0px)</option>
                  <option value="sm">Subtle (4px)</option>
                  <option value="md">Medium (8px)</option>
                  <option value="lg">Soft (14px)</option>
                  <option value="xl">Rounded (22px)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="thm-btn" className="block text-xs font-medium text-slate-600 mb-1">
                Button &amp; Card Style
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="thm-btn"
                  disabled={!canManageTheme || saving}
                  value={draft.buttonStyle}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      buttonStyle: e.target.value as CmsThemeConfig['buttonStyle'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="solid">Solid Button</option>
                  <option value="outline">Outline Button</option>
                  <option value="soft">Soft Tinted</option>
                </select>
                <select
                  aria-label="Card style"
                  disabled={!canManageTheme || saving}
                  value={draft.cardStyle}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      cardStyle: e.target.value as CmsThemeConfig['cardStyle'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="bordered">Bordered Cards</option>
                  <option value="elevated">Elevated Shadow</option>
                  <option value="flat">Flat Surface</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="thm-hdr" className="block text-xs font-medium text-slate-600 mb-1">
                Header, Footer &amp; Spacing
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  id="thm-hdr"
                  disabled={!canManageTheme || saving}
                  value={draft.headerLayout}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      headerLayout: e.target.value as CmsThemeConfig['headerLayout'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="standard">Header Std</option>
                  <option value="centered">Header Ctr</option>
                </select>
                <select
                  aria-label="Footer layout"
                  disabled={!canManageTheme || saving}
                  value={draft.footerLayout}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      footerLayout: e.target.value as CmsThemeConfig['footerLayout'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="three_column">Footer 3-Col</option>
                  <option value="minimal">Footer Min</option>
                </select>
                <select
                  aria-label="Section spacing"
                  disabled={!canManageTheme || saving}
                  value={draft.sectionSpacing}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      sectionSpacing: e.target.value as CmsThemeConfig['sectionSpacing'],
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="compact">Compact</option>
                  <option value="comfortable">Normal</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <input
              type="text"
              disabled={!canManageTheme || saving}
              value={publishLabel}
              onChange={(e) => setPublishLabel(e.target.value)}
              placeholder="Optional theme release label (e.g., Autumn Gold Palette)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canManageTheme || saving}
                onClick={() => void handleSaveTheme(false)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                disabled={!canManageTheme || saving}
                onClick={() => void handleSaveTheme(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:bg-slate-300"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>Publish Theme Live</span>
              </button>
              <button
                type="button"
                onClick={() => setDraft(publishedTheme)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Revert to Published</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Desktop & Mobile Preview + Version History */}
        <div className="space-y-5 xl:col-span-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Live Website Theme Preview</h3>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                    previewDevice === 'desktop' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                    previewDevice === 'mobile' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>

            <div className="flex justify-center rounded-lg border border-slate-200 bg-slate-100 p-4">
              <div
                style={{
                  ...(cssVars as React.CSSProperties),
                  backgroundColor: draft.backgroundColor,
                  color: draft.textColor,
                  fontFamily: `var(--per-font-body)`,
                  borderRadius: `var(--per-radius)`,
                }}
                className={`overflow-hidden border border-slate-300 shadow-sm transition-all ${
                  previewDevice === 'mobile' ? 'w-[340px]' : 'w-full'
                }`}
              >
                <div
                  style={{
                    backgroundColor: draft.headerBgColor,
                    color: draft.headerTextColor,
                  }}
                  className={`flex items-center border-b border-black/10 px-4 py-3 ${
                    draft.headerLayout === 'centered' ? 'flex-col gap-1 text-center' : 'justify-between'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <img
                      src={cmsConfig.officialLogoPath}
                      alt="Logo Preview"
                      className="h-8 w-auto object-contain"
                    />
                    <div className="text-left">
                      <p className="text-xs font-semibold leading-none">{cmsConfig.siteName}</p>
                      <p style={{ color: draft.accentColor }} className="text-[10px]">
                        {cmsConfig.tagline}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] opacity-80">Home · Apartments · Rooms · Contact Us</span>
                </div>

                <div className="p-4 space-y-3">
                  <p style={{ color: draft.accentColor }} className="text-[10px] font-semibold uppercase tracking-widest">
                    Commercial Market Satellite Town, Rawalpindi
                  </p>
                  <h4
                    style={{
                      fontFamily: `var(--per-font-display)`,
                      fontWeight: Number(draft.headingWeight),
                      color: draft.primaryColor,
                    }}
                    className="text-lg leading-snug"
                  >
                    {cmsConfig.heroTitle}
                  </h4>
                  <p style={{ color: draft.mutedTextColor }} className="text-xs">
                    {cmsConfig.heroSubtitle.slice(0, 110)}...
                  </p>

                  <div
                    style={{
                      backgroundColor: draft.surfaceColor,
                      borderRadius: `var(--per-radius)`,
                    }}
                    className={`p-3 space-y-2 ${
                      draft.cardStyle === 'elevated'
                        ? 'shadow-md'
                        : draft.cardStyle === 'bordered'
                        ? 'border border-black/10'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">Apartment 1</span>
                      <span style={{ color: draft.accentColor }} className="font-mono font-semibold">
                        PKR 5,000 / day
                      </span>
                    </div>
                    <button
                      type="button"
                      style={{
                        backgroundColor:
                          draft.buttonStyle === 'outline'
                            ? 'transparent'
                            : draft.buttonStyle === 'soft'
                            ? draft.secondaryColor
                            : draft.buttonBgColor,
                        color:
                          draft.buttonStyle === 'outline' || draft.buttonStyle === 'soft'
                            ? draft.primaryColor
                            : draft.buttonTextColor,
                        border:
                          draft.buttonStyle === 'outline'
                            ? `1px solid ${draft.buttonBgColor}`
                            : 'none',
                        borderRadius: `var(--per-radius)`,
                      }}
                      className="px-3 py-1.5 text-xs font-semibold"
                    >
                      {cmsConfig.heroBannerCtaLabel}
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: draft.footerBgColor,
                    color: draft.footerTextColor,
                  }}
                  className="border-t border-black/10 px-4 py-2.5 text-[10px]"
                >
                  {cmsConfig.contactPhone} · {cmsConfig.contactEmail}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold">Theme Version History</h3>
            <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
              {themeVersions.map((snap) => (
                <div
                  key={snap.versionId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{snap.versionId}</span>
                    <span className="ml-2 text-slate-700">{snap.label}</span>
                    {snap.isPublished && (
                      <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                        Live
                      </span>
                    )}
                    <span className="block text-[11px] text-slate-500">
                      {snap.createdAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!canManageTheme || saving}
                    onClick={() =>
                      void handleSaveTheme(true, snap.theme, `Restored ${snap.versionId}`)
                    }
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50"
                  >
                    Restore Live
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
