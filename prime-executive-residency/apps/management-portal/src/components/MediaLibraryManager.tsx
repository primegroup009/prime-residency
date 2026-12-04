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
import { isValidMediaUrl } from '../../../../shared/services/rbacEnforcement';

interface MediaLibraryManagerProps {
  draftCms: CmsSiteConfig;
  canEditCms: boolean;
  onChangeDraft: (next: CmsSiteConfig) => void;
  onPublishMediaNow: (next: CmsSiteConfig, summary: string) => void;
}

export const MediaLibraryManager: React.FC<MediaLibraryManagerProps> = ({
  draftCms,
  canEditCms,
  onChangeDraft,
  onPublishMediaNow,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [altText, setAltText] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'library' | 'logo' | 'favicon') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      if (target === 'logo') {
        onChangeDraft({ ...draftCms, officialLogoPath: reader.result });
        setNotice('Uploaded new website logo to draft. Click Publish Media & Brand to apply live.');
      } else if (target === 'favicon') {
        onChangeDraft({ ...draftCms, faviconPath: reader.result });
        setNotice('Uploaded new favicon to draft.');
      } else {
        setUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddMedia = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }
    if (!title.trim() || !isValidMediaUrl(url)) {
      setError('Valid title and media URL (https://, http://, /, or uploaded file) are required.');
      return;
    }

    const nextSort =
      draftCms.mediaLibrary.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;
    const item: CmsMediaItem = {
      id: `media-${Date.now()}`,
      title: title.trim(),
      url: url.trim(),
      mediaType,
      altText: altText.trim() || `${title.trim()} — Prime Executive Residency`,
      description: description.trim(),
      isCover: draftCms.mediaLibrary.length === 0,
      isPublic,
      sortOrder: nextSort,
      createdAt: new Date().toISOString(),
    };

    const updated: CmsSiteConfig = {
      ...draftCms,
      mediaLibrary: [...draftCms.mediaLibrary, item],
    };
    onChangeDraft(updated);
    setTitle('');
    setUrl('');
    setAltText('');
    setDescription('');
    setNotice('Media item added to draft gallery.');
  };

  const updateItem = (id: string, patch: Partial<CmsMediaItem>) => {
    const nextMedia = draftCms.mediaLibrary.map((m) => {
      if (patch.isCover) {
        return m.id === id ? { ...m, ...patch, isCover: true } : { ...m, isCover: false };
      }
      return m.id === id ? { ...m, ...patch } : m;
    });
    onChangeDraft({ ...draftCms, mediaLibrary: nextMedia });
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const sorted = [...draftCms.mediaLibrary].sort((a, b) => a.sortOrder - b.sortOrder);
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[index];
    sorted[index] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reindexed = sorted.map((m, idx) => ({ ...m, sortOrder: idx + 1 }));
    onChangeDraft({ ...draftCms, mediaLibrary: reindexed });
  };

  const deleteItem = (id: string) => {
    onChangeDraft({
      ...draftCms,
      mediaLibrary: draftCms.mediaLibrary.filter((m) => m.id !== id),
    });
  };

  const sortedMedia = [...draftCms.mediaLibrary].sort((a, b) => a.sortOrder - b.sortOrder);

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
              disabled={!canEditCms}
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
                disabled={!canEditCms}
                value={draftCms.officialLogoPath}
                onChange={(e) => onChangeDraft({ ...draftCms, officialLogoPath: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Logo File</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!canEditCms}
                  onChange={(e) => handleFileUpload(e, 'logo')}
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
                disabled={!canEditCms}
                value={draftCms.faviconPath}
                onChange={(e) => onChangeDraft({ ...draftCms, faviconPath: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Favicon</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!canEditCms}
                  onChange={(e) => handleFileUpload(e, 'favicon')}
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
              disabled={!canEditCms}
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
              disabled={!canEditCms}
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as 'image' | 'video')}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="image">Image</option>
              <option value="video">Video (MP4 / WebM)</option>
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
                disabled={!canEditCms}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="/src/assets/images/..."
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                <input
                  type="file"
                  accept={mediaType === 'image' ? 'image/*' : 'video/*'}
                  disabled={!canEditCms}
                  onChange={(e) => handleFileUpload(e, 'library')}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="med-alt" className="block text-xs font-medium text-slate-600 mb-1">
              SEO Alt Text
            </label>
            <input
              id="med-alt"
              type="text"
              disabled={!canEditCms}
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
              disabled={!canEditCms}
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
            disabled={!canEditCms}
            className="w-full rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
          >
            Add Media Asset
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
              disabled={!canEditCms}
              onClick={() =>
                onPublishMediaNow(draftCms, 'Published updated logo and public media gallery')
              }
              className="rounded-md bg-[#B6862C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#996D1E]"
            >
              Publish Media &amp; Brand Live
            </button>
          </div>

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
                  <input
                    type="text"
                    disabled={!canEditCms}
                    value={item.title}
                    onChange={(e) => updateItem(item.id, { title: e.target.value })}
                    className="w-full rounded border border-slate-200 px-2 py-1 font-semibold text-slate-900"
                  />
                  <input
                    type="text"
                    disabled={!canEditCms}
                    value={item.altText}
                    onChange={(e) => updateItem(item.id, { altText: e.target.value })}
                    placeholder="Alt text"
                    className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!canEditCms || idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      aria-label="Move earlier"
                      className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={!canEditCms || idx === sortedMedia.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      aria-label="Move later"
                      className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={!canEditCms}
                      onClick={() => updateItem(item.id, { isCover: true })}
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
                      disabled={!canEditCms}
                      onClick={() => updateItem(item.id, { isPublic: !item.isPublic })}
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
                      disabled={!canEditCms}
                      onClick={() => deleteItem(item.id)}
                      aria-label="Delete media item"
                      className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
