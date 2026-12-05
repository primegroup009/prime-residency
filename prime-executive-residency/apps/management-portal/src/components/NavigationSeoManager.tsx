import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Globe,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { CmsNavItem, CmsPageSeoConfig, CmsSiteConfig, PropertyRecord } from '../../../../shared/types';
import { ApiClientError, apiClient } from '../../../../shared/services/apiClient';
import {
  buildSitemapXml,
  filterPublicNavLinks,
  sanitizeRedirectPath,
} from '../../../../shared/services/rbacEnforcement';

interface NavigationSeoManagerProps {
  draftCms: CmsSiteConfig;
  properties: PropertyRecord[];
  portalRouteSlug: string;
  canEditCms: boolean;
  onChangeDraft: (next: CmsSiteConfig) => void;
  onPublishNavSeoNow: (next: CmsSiteConfig, summary: string) => Promise<void>;
}

export const NavigationSeoManager: React.FC<NavigationSeoManagerProps> = ({
  draftCms,
  properties,
  portalRouteSlug,
  canEditCms,
  onChangeDraft,
  onPublishNavSeoNow,
}) => {
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('/');
  const [socialPlatform, setSocialPlatform] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [showSitemapXml, setShowSitemapXml] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const moveNav = (listKey: 'headerNav' | 'footerLinks', index: number, delta: -1 | 1) => {
    const items = [...draftCms[listKey]];
    const swap = index + delta;
    if (swap < 0 || swap >= items.length) return;
    const tmp = items[index];
    items[index] = items[swap];
    items[swap] = tmp;
    onChangeDraft({
      ...draftCms,
      [listKey]: filterPublicNavLinks(items, portalRouteSlug),
    });
  };

  const updateNavItem = (
    listKey: 'headerNav' | 'footerLinks',
    index: number,
    patch: Partial<CmsNavItem>
  ) => {
    const items = draftCms[listKey].map((item, idx) =>
      idx === index ? { ...item, ...patch } : item
    );
    onChangeDraft({
      ...draftCms,
      [listKey]: filterPublicNavLinks(items, portalRouteSlug),
    });
  };

  const updatePageSeo = (routePath: string, patch: Partial<CmsPageSeoConfig>) => {
    onChangeDraft({
      ...draftCms,
      seo: {
        ...draftCms.seo,
        pages: draftCms.seo.pages.map((p) =>
          p.routePath === routePath ? { ...p, ...patch } : p
        ),
      },
    });
  };

  const handleAddRedirect = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    const check = sanitizeRedirectPath(fromPath, toPath);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    if (draftCms.seo.redirects.some((r) => r.fromPath === check.fromPath)) {
      setError('A redirect rule for this source path already exists.');
      return;
    }
    onChangeDraft({
      ...draftCms,
      seo: {
        ...draftCms.seo,
        redirects: [
          ...draftCms.seo.redirects,
          { id: `redir-${Date.now()}`, fromPath: check.fromPath, toPath: check.toPath },
        ],
      },
    });
    setFromPath('');
    setToPath('/');
    setNotice(`Redirect rule added to draft: ${check.fromPath} → ${check.toPath}`);
  };

  const handleAddSocial = () => {
    if (!socialPlatform.trim() || !socialUrl.trim().startsWith('http')) {
      setError('Enter a social platform name and valid https:// URL.');
      return;
    }
    onChangeDraft({
      ...draftCms,
      socialLinks: [
        ...draftCms.socialLinks,
        { platform: socialPlatform.trim(), url: socialUrl.trim() },
      ],
    });
    setSocialPlatform('');
    setSocialUrl('');
  };

  const handlePublishNavSeo = async () => {
    setNotice(null);
    setError(null);
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.updateSeoRedirects(draftCms.seo.redirects);
      await onPublishNavSeoNow(draftCms, 'Published updated navigation, SEO metadata, and 301 redirects');
      setNotice('Navigation, SEO metadata, and 301 redirect rules published live.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to publish SEO settings.');
    } finally {
      setSaving(false);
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

      {/* Header & Footer Navigation Menus */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {(['headerNav', 'footerLinks'] as const).map((listKey) => (
          <div key={listKey} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Globe className="h-4 w-4 text-[#B6862C]" />
              <span>
                {listKey === 'headerNav' ? 'Public Header Navigation' : 'Public Footer Links'}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Private management links are automatically stripped from public menus.
            </p>
            <div className="space-y-2">
              {draftCms[listKey].map((item, idx) => (
                <div
                  key={`${listKey}-${item.path}`}
                  className="flex flex-wrap items-center gap-2 rounded border border-slate-200 p-2 text-xs"
                >
                  <input
                    type="text"
                    disabled={!canEditCms}
                    value={item.label}
                    onChange={(e) => updateNavItem(listKey, idx, { label: e.target.value })}
                    className="flex-1 min-w-[120px] rounded border border-slate-300 px-2.5 py-1"
                  />
                  <span className="font-mono text-slate-500">{item.path}</span>
                  <button
                    type="button"
                    disabled={!canEditCms || idx === 0}
                    onClick={() => moveNav(listKey, idx, -1)}
                    aria-label="Move up"
                    className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={!canEditCms || idx === draftCms[listKey].length - 1}
                    onClick={() => moveNav(listKey, idx, 1)}
                    aria-label="Move down"
                    className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={!canEditCms}
                      checked={item.visible}
                      onChange={(e) => updateNavItem(listKey, idx, { visible: e.target.checked })}
                    />
                    <span>Show</span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Social Links */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-semibold">Official Social Profile Links</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {draftCms.socialLinks.map((soc, idx) => (
            <div key={`${soc.platform}-${idx}`} className="flex items-center gap-2 text-xs">
              <span className="w-24 font-medium">{soc.platform}</span>
              <input
                type="url"
                disabled={!canEditCms}
                value={soc.url}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftCms,
                    socialLinks: draftCms.socialLinks.map((s, i) =>
                      i === idx ? { ...s, url: e.target.value } : s
                    ),
                  })
                }
                className="flex-1 rounded border border-slate-300 px-2.5 py-1.5"
              />
              <button
                type="button"
                disabled={!canEditCms}
                onClick={() =>
                  onChangeDraft({
                    ...draftCms,
                    socialLinks: draftCms.socialLinks.filter((_, i) => i !== idx),
                  })
                }
                aria-label="Delete social link"
                className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2 text-xs">
          <input
            type="text"
            disabled={!canEditCms}
            value={socialPlatform}
            onChange={(e) => setSocialPlatform(e.target.value)}
            placeholder="Platform (e.g. Facebook)"
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
          <input
            type="url"
            disabled={!canEditCms}
            value={socialUrl}
            onChange={(e) => setSocialUrl(e.target.value)}
            placeholder="https://..."
            className="flex-1 min-w-[200px] rounded border border-slate-300 px-2.5 py-1.5"
          />
          <button
            type="button"
            disabled={!canEditCms}
            onClick={handleAddSocial}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Social</span>
          </button>
        </div>
      </div>

      {/* SEO Settings, Sitemap & Redirects */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Search className="h-4 w-4 text-[#B6862C]" />
              <span>SEO, Metadata, Sitemap &amp; URL Redirects</span>
            </h3>
            <p className="text-xs text-slate-500">
              Control public search indexing, Open Graph tags, canonical URLs, and server-side 301 redirects.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSitemapXml((v) => !v)}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              {showSitemapXml ? 'Hide Sitemap Preview' : 'Preview sitemap.xml'}
            </button>
            <button
              type="button"
              disabled={!canEditCms || saving}
              onClick={() => void handlePublishNavSeo()}
              className="rounded bg-[#0F172A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
            >
              {saving ? 'Publishing...' : 'Publish Nav & SEO Live'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
          <label className="flex items-center gap-2 rounded border border-slate-200 p-3">
            <input
              type="checkbox"
              disabled={!canEditCms}
              checked={draftCms.seo.sitemapEnabled}
              onChange={(e) =>
                onChangeDraft({
                  ...draftCms,
                  seo: { ...draftCms.seo, sitemapEnabled: e.target.checked },
                })
              }
            />
            <span>Enable Public XML Sitemap</span>
          </label>
          <label className="flex items-center gap-2 rounded border border-slate-200 p-3">
            <input
              type="checkbox"
              disabled={!canEditCms}
              checked={draftCms.seo.globalNoIndex}
              onChange={(e) =>
                onChangeDraft({
                  ...draftCms,
                  seo: { ...draftCms.seo, globalNoIndex: e.target.checked },
                })
              }
            />
            <span>Global noindex (Search Block)</span>
          </label>
          <div>
            <label htmlFor="seo-def-alt" className="block font-medium text-slate-600 mb-1">
              Default Fallback Image Alt Text
            </label>
            <input
              id="seo-def-alt"
              type="text"
              disabled={!canEditCms}
              value={draftCms.seo.defaultImageAlt}
              onChange={(e) =>
                onChangeDraft({
                  ...draftCms,
                  seo: { ...draftCms.seo, defaultImageAlt: e.target.value },
                })
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </div>
        </div>

        {showSitemapXml && (
          <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
            {buildSitemapXml(
              draftCms,
              'https://primeexecutiveresidency.com',
              properties.filter((p) => p.isActive).map((p) => p.slug)
            )}
          </pre>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {draftCms.seo.pages.map((page) => (
            <div key={page.routePath} className="rounded-lg border border-slate-200 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-slate-900">{page.routePath}</span>
                <label className="flex items-center gap-1.5 text-[11px]">
                  <input
                    type="checkbox"
                    disabled={!canEditCms}
                    checked={page.noIndex}
                    onChange={(e) => updatePageSeo(page.routePath, { noIndex: e.target.checked })}
                  />
                  <span>noindex</span>
                </label>
              </div>
              <input
                type="text"
                disabled={!canEditCms}
                value={page.title}
                onChange={(e) => updatePageSeo(page.routePath, { title: e.target.value })}
                placeholder="SEO Page Title"
                className="w-full rounded border border-slate-300 px-2.5 py-1"
              />
              <textarea
                rows={2}
                disabled={!canEditCms}
                value={page.metaDescription}
                onChange={(e) => updatePageSeo(page.routePath, { metaDescription: e.target.value })}
                placeholder="Meta Description"
                className="w-full rounded border border-slate-300 px-2.5 py-1"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={page.canonicalUrl}
                  onChange={(e) => updatePageSeo(page.routePath, { canonicalUrl: e.target.value })}
                  placeholder="Canonical path"
                  className="rounded border border-slate-300 px-2 py-1 font-mono text-[11px]"
                />
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={page.ogTitle}
                  onChange={(e) => updatePageSeo(page.routePath, { ogTitle: e.target.value })}
                  placeholder="OpenGraph Title"
                  className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-3 text-xs">
          <h4 className="font-semibold">Validated Internal URL Redirect Rules</h4>
          <div className="space-y-1.5">
            {draftCms.seo.redirects.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5">
                <span className="font-mono">
                  {r.fromPath} → {r.toPath}
                </span>
                <button
                  type="button"
                  disabled={!canEditCms}
                  onClick={() =>
                    onChangeDraft({
                      ...draftCms,
                      seo: {
                        ...draftCms.seo,
                        redirects: draftCms.seo.redirects.filter((x) => x.id !== r.id),
                      },
                    })
                  }
                  className="text-red-700 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddRedirect} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              disabled={!canEditCms}
              value={fromPath}
              onChange={(e) => setFromPath(e.target.value)}
              placeholder="/old-path"
              className="rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
            <span>→</span>
            <input
              type="text"
              disabled={!canEditCms}
              value={toPath}
              onChange={(e) => setToPath(e.target.value)}
              placeholder="/about-us"
              className="rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
            <button
              type="submit"
              disabled={!canEditCms}
              className="rounded border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50"
            >
              Add Redirect Rule
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
