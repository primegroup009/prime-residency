import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { OFFICIAL_PER_LOGO_PATH } from '../../../../shared/data/initialInventory';
import type { CmsMediaItem, CmsSiteConfig } from '../../../../shared/types';
import { ApiClientError, apiClient } from '../../../../shared/services/apiClient';
import { isValidMediaUrl } from '../../../../shared/services/rbacEnforcement';

interface MediaLibraryManagerProps {
  draftCms: CmsSiteConfig;
  mediaItems: CmsMediaItem[];
  canEditCms: boolean;
  onChangeDraft: (next: CmsSiteConfig) => void;
  onPublishMediaNow: (next: CmsSiteConfig, summary: string) => Promise<void>;
  onMediaChanged: () => Promise<void>;
}

export const MediaLibraryManager: React.FC<MediaLibraryManagerProps> = ({
  draftCms,
  mediaItems,
  canEditCms,
  onChangeDraft,
  onPublishMediaNow,
  onMediaChanged,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [altText, setAltText] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleServerFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'library' | 'logo' | 'favicon'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setError(null);
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }

    setBusy(true);
    try {
      const uploaded = await apiClient.uploadFile(file, 'cms_media', 'cms_brand', target);
      if (target === 'logo') {
        onChangeDraft({ ...draftCms, officialLogoPath: uploaded.downloadUrl });
        setNotice(`Uploaded ${uploaded.originalName} to server storage. Click Publish Media & Brand Live to apply.`);
      } else if (target === 'favicon') {
        onChangeDraft({ ...draftCms, faviconPath: uploaded.downloadUrl });
        setNotice(`Uploaded favicon ${uploaded.originalName}. Click Publish Media & Brand Live to apply.`);
      } else {
        setUrl(uploaded.downloadUrl);
        if (!title.trim()) {
          setTitle(uploaded.originalName.replace(/\.[^.]+$/, ''));
        }
        setNotice(`Uploaded ${uploaded.originalName} to server storage. Review details and click Add Media Asset.`);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'File upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }
    if (!title.trim() || !isValidMediaUrl(url)) {
      setError('Valid title and media URL (/assets/..., /api/..., or https://...) are required.');
      return;
    }

    const nextSort = mediaItems.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;
    setBusy(true);
    try {
      await apiClient.addCmsMedia({
        title: title.trim(),
        url: url.trim(),
        mediaType,
        altText: altText.trim() || `${title.trim()} — Prime Executive Residency`,
        description: description.trim(),
        isCover: mediaItems.length === 0,
        isPublic,
        sortOrder: nextSort,
      });
      await onMediaChanged();
      setTitle('');
      setUrl('');
      setAltText('');
      setDescription('');
      setNotice('Media asset saved to MySQL media library.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save media asset.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateItem = async (item: CmsMediaItem, patch: Partial<CmsMediaItem>) => {
    setNotice(null);
    setError(null);
    if (!canEditCms) return;
    setBusy(true);
    try {
      if (patch.isCover) {
        const previousCover = mediaItems.find((m) => m.isCover && m.id !== item.id);
        if (previousCover) {
          await apiClient.updateCmsMedia(previousCover.id, { ...previousCover, isCover: false });
        }
      }
      await apiClient.updateCmsMedia(item.id, { ...item, ...patch });
      await onMediaChanged();
      setNotice('Media library updated.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update media item.');
    } finally {
      setBusy(false);
    }
  };

  const handleMoveItem = async (index: number, delta: -1 | 1) => {
    const sorted = [...mediaItems].sort((a, b) => a.sortOrder - b.sortOrder);
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const current = sorted[index];
    const neighbor = sorted[swapIdx];

    setBusy(true);
    setError(null);
    try {
      await apiClient.updateCmsMedia(current.id, { ...current, sortOrder: neighbor.sortOrder });
      await apiClient.updateCmsMedia(neighbor.id, { ...neighbor, sortOrder: current.sortOrder });
      await onMediaChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reorder media items.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setNotice(null);
    setError(null);
    if (!canEditCms) return;
    setBusy(true);
    try {
      await apiClient.deleteCmsMedia(id);
      await onMediaChanged();
      setNotice('Media asset removed.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete media asset.');
    } finally {
      setBusy(false);
    }
  };

  const sortedMedia = [...mediaItems].sort((a, b) => a.sortOrder - b.sortOrder);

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

      {/* Logo & Favicon Controls */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Website Logo</h3>
            <button
              type="button"
              disabled={!canEditCms || busy}
              onClick={() =>
                onChangeDraft({ ...draftCms, officialLogoPath: OFFICIAL_PER_LOGO_PATH })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7C5A18] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore Official PER Logo</span>
            </button>
          </div>
          <div className="flex items-center gap-4">
            <img
              src={draftCms.officialLogoPath}
              alt="Current Official Logo"
              className="h-16 w-auto rounded border border-slate-200 bg-white p-1.5 object-contain"
            />
            <div className="flex-1 space-y-2">
              <input
                type="text"
                disabled={!canEditCms || busy}
                value={draftCms.officialLogoPath}
                onChange={(e) => onChangeDraft({ ...draftCms, officialLogoPath: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Logo File</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  disabled={!canEditCms || busy}
                  onChange={(e) => void handleServerFileUpload(e, 'logo')}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold">Browser Tab Favicon</h3>
          <div className="flex items-center gap-4">
            <img
              src={draftCms.faviconPath}
              alt="Favicon Preview"
              className="h-12 w-12 rounded border border-slate-200 bg-white p-1 object-contain"
            />
            <div className="flex-1 space-y-2">
              <input
                type="text"
                disabled={!canEditCms || busy}
                value={draftCms.faviconPath}
                onChange={(e) => onChangeDraft({ ...draftCms, faviconPath: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Favicon</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  disabled={!canEditCms || busy}
                  onChange={(e) => void handleServerFileUpload(e, 'favicon')}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Add Media Form + Gallery Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddMedia}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-4"
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Plus className="h-4 w-4 text-[#B6862C]" />
            <span>Add Property Photo or Video</span>
          </h3>

          <div>
            <label htmlFor="med-title" className="block text-xs font-medium text-slate-600 mb-1">
              Title *
            </label>
            <input
              id="med-title"
              type="text"
              required
              disabled={!canEditCms || busy}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Apartment 2 Living Suite"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="med-type" className="block text-xs font-medium text-slate-600 mb-1">
              Media Type
            </label>
            <select
              id="med-type"
              disabled={!canEditCms || busy}
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as 'image' | 'video')}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="image">Image</option>
              <option value="video">Video (MP4 / WebM URL)</option>
            </select>
          </div>

          <div>
            <label htmlFor="med-url" className="block text-xs font-medium text-slate-600 mb-1">
              Media URL or Upload *
            </label>
            <div className="flex gap-2">
              <input
                id="med-url"
                type="text"
                required
                disabled={!canEditCms || busy}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="/assets/images/..."
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
              {mediaType === 'image' && (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium hover:bg-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    disabled={!canEditCms || busy}
                    onChange={(e) => void handleServerFileUpload(e, 'library')}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="med-alt" className="block text-xs font-medium text-slate-600 mb-1">
              SEO Alt Text
            </label>
            <input
              id="med-alt"
              type="text"
              disabled={!canEditCms || busy}
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="Descriptive accessibility alt text"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="med-desc" className="block text-xs font-medium text-slate-600 mb-1">
              Caption / Description
            </label>
            <textarea
              id="med-desc"
              rows={2}
              disabled={!canEditCms || busy}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
            />
            <span>Publish to Public Website Gallery</span>
          </label>

          <button
            type="submit"
            disabled={!canEditCms || busy}
            className="w-full rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Add Media Asset'}
          </button>
        </form>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <ImageIcon className="h-4 w-4 text-[#B6862C]" />
              <span>Managed Media Library ({sortedMedia.length})</span>
            </h3>
            <button
              type="button"
              disabled={!canEditCms || busy}
              onClick={() =>
                void onPublishMediaNow(draftCms, 'Published updated logo and brand configuration')
              }
              className="rounded-md bg-[#B6862C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#996D1E] disabled:opacity-50"
            >
              Publish Brand &amp; Logo Live
            </button>
          </div>

          {sortedMedia.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No custom media assets added yet. Add a photo or upload a server asset using the form.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sortedMedia.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 p-3 space-y-2.5 text-xs"
                >
                  <div className="relative aspect-[16/10] overflow-hidden rounded bg-slate-100">
                    {item.mediaType === 'video' ? (
                      <video src={item.url} controls className="h-full w-full object-cover" />
                    ) : (
                      <img
                        src={item.url}
                        alt={item.altText}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                    {item.isCover && (
                      <span className="absolute left-2 top-2 rounded bg-[#B6862C] px-2 py-0.5 text-[10px] font-semibold text-white">
                        Cover Image
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="font-semibold text-slate-900 truncate">{item.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{item.altText}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!canEditCms || busy || idx === 0}
                        onClick={() => void handleMoveItem(idx, -1)}
                        aria-label="Move earlier"
                        className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEditCms || busy || idx === sortedMedia.length - 1}
                        onClick={() => void handleMoveItem(idx, 1)}
                        aria-label="Move later"
                        className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEditCms || busy}
                        onClick={() => void handleUpdateItem(item, { isCover: true })}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${
                          item.isCover
                            ? 'border-[#B6862C] bg-[#B6862C]/10 text-[#7C5A18]'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Star className="h-3 w-3" />
                        <span>Cover</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!canEditCms || busy}
                        onClick={() => void handleUpdateItem(item, { isPublic: !item.isPublic })}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${
                          item.isPublic
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.isPublic ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        <span>{item.isPublic ? 'Published' : 'Hidden'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canEditCms || busy}
                        onClick={() => void handleDeleteItem(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
