import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
  UploadCloud,
} from 'lucide-react';
import type {
  CmsFacilityItem,
  CmsSiteConfig,
  GuestReviewRecord,
  HomepageSectionKey,
  OfferDiscountType,
  SeasonalOfferRecord,
} from '../../../../shared/types';
import { isOfferCurrentlyActive } from '../../../../shared/utilities/offers';
import { formatPkr } from '../../../../shared/utilities/pricing';
import {
  publishCmsConfigInState,
  restoreCmsVersionInState,
  saveCmsDraftInState,
  type ResidencyEcosystemState,
} from '../../../../shared/services/residencyStore';
import { ThemeStudioPanel } from './ThemeStudioPanel';
import { MediaLibraryManager } from './MediaLibraryManager';
import { NavigationSeoManager } from './NavigationSeoManager';

type ControlTab =
  | 'site_contact'
  | 'properties_copy'
  | 'about'
  | 'reviews_offers'
  | 'faqs_sections'
  | 'theme'
  | 'media'
  | 'nav_seo'
  | 'publish_versions';

interface WebsiteControlCenterProps {
  ecosystemState: ResidencyEcosystemState;
  authenticatedEmail: string | null;
  canEditCms: boolean;
  canManageTheme: boolean;
  canDeployCms: boolean;
  canRollbackCms: boolean;
  onUpdateState: (updater: (prev: ResidencyEcosystemState) => ResidencyEcosystemState) => void;
}

const SECTION_LABELS: Record<HomepageSectionKey, string> = {
  hero: 'Hero Banner & Brand Headline',
  search: 'Quick Availability Search',
  featured_units: 'Featured Apartments & Single Rooms',
  offers: 'Seasonal & Limited-Time Offers',
  facilities_preview: 'Residency Infrastructure Preview',
  reviews: 'Guest Reviews / Testimonials',
  faqs: 'Frequently Asked Questions',
  custom_sections: 'Custom Editorial Sections',
};

function sanitizeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return '';
}

export const WebsiteControlCenter: React.FC<WebsiteControlCenterProps> = ({
  ecosystemState,
  authenticatedEmail,
  canEditCms,
  canManageTheme,
  canDeployCms,
  canRollbackCms,
  onUpdateState,
}) => {
  const [tab, setTab] = useState<ControlTab>('site_contact');
  const [draftCms, setDraftCms] = useState<CmsSiteConfig>(ecosystemState.draftCmsConfig);
  const [publishSummary, setPublishSummary] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Guest Review Form State
  const [editingReviewId, setEditingReviewId] = useState<number | null>(null);
  const [revGuestName, setRevGuestName] = useState('');
  const [revRating, setRevRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [revStayUnit, setRevStayUnit] = useState('');
  const [revDate, setRevDate] = useState(new Date().toISOString().slice(0, 10));
  const [revText, setRevText] = useState('');
  const [revApproved, setRevApproved] = useState(true);
  const [revPublished, setRevPublished] = useState(true);

  // Seasonal Offer Form State
  const [editingOfferId, setEditingOfferId] = useState<number | null>(null);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerBannerUrl, setOfferBannerUrl] = useState('');
  const [offerPropIds, setOfferPropIds] = useState<number[]>(
    ecosystemState.properties[0] ? [ecosystemState.properties[0].id] : [1]
  );
  const [offerDiscountType, setOfferDiscountType] = useState<OfferDiscountType>('percentage');
  const [offerDiscountValue, setOfferDiscountValue] = useState<number>(10);
  const [offerPromoPrice, setOfferPromoPrice] = useState<string>('');
  const [offerStartDate, setOfferStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [offerExpiryDate, setOfferExpiryDate] = useState('2027-01-31');
  const [offerTerms, setOfferTerms] = useState('');
  const [offerEnabled, setOfferEnabled] = useState(true);
  const [offerPublished, setOfferPublished] = useState(true);

  // Facility add form
  const [newFacTitle, setNewFacTitle] = useState('');
  const [newFacIcon, setNewFacIcon] = useState<CmsFacilityItem['iconKey']>('study');
  const [newFacDesc, setNewFacDesc] = useState('');

  // FAQ & Custom section forms
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [custKicker, setCustKicker] = useState('');
  const [custHeading, setCustHeading] = useState('');
  const [custBody, setCustBody] = useState('');
  const [custCtaLabel, setCustCtaLabel] = useState('Check Availability');
  const [custCtaPath, setCustCtaPath] = useState('/booking');

  // Property copy editing state
  const [selectedPropId, setSelectedPropId] = useState<number>(
    ecosystemState.properties[0]?.id ?? 1
  );

  const actor = authenticatedEmail ?? 'staff';
  const todayIso = new Date().toISOString().slice(0, 10);

  const clearAlerts = () => {
    setNotice(null);
    setError(null);
  };

  const handleSaveDraft = (next: CmsSiteConfig = draftCms) => {
    clearAlerts();
    const res = saveCmsDraftInState(ecosystemState, authenticatedEmail, next);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setNotice('Website CMS draft saved (not yet published to public pages).');
  };

  const handlePublishLive = async (
    configToPublish: CmsSiteConfig = draftCms,
    summary = publishSummary || 'Published website control center updates',
    method: 'zip_upload' | 'direct_api' = 'direct_api'
  ) => {
    clearAlerts();
    const res = await publishCmsConfigInState(
      ecosystemState,
      authenticatedEmail,
      configToPublish,
      summary,
      method
    );
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setDraftCms(res.nextState.cmsConfig);
    setPublishSummary('');
    setNotice(
      `Release ${res.release.versionTag} published live with pre-deploy backup (${res.release.backupArchiveRef}).`
    );
  };

  const handleExportReleasePackage = async () => {
    clearAlerts();
    if (!canDeployCms && !canEditCms) {
      setError('Forbidden: requires cms.deploy or cms.edit permission.');
      return;
    }
    const pkg = {
      generatedAt: new Date().toISOString(),
      generatedBy: actor,
      versionTag: `v1.${ecosystemState.deployments.length + 1}.0-pkg`,
      cmsConfig: draftCms,
      publishedTheme: ecosystemState.publishedTheme,
      propertiesSummary: ecosystemState.properties.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        summary: p.summary,
        description: p.description,
        amenities: p.amenities,
      })),
    };
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `per-website-release-${pkg.versionTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await handlePublishLive(draftCms, `Exported & recorded release ${pkg.versionTag}`, 'zip_upload');
  };

  const handleRestoreVersion = (versionId: string) => {
    clearAlerts();
    const res = restoreCmsVersionInState(ecosystemState, authenticatedEmail, versionId);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onUpdateState(() => res.nextState);
    setDraftCms(res.nextState.cmsConfig);
    setNotice(`Rolled back website content to ${versionId}.`);
  };

  const moveHomepageSection = (index: number, delta: -1 | 1) => {
    const order = [...draftCms.homepageSectionOrder];
    const swap = index + delta;
    if (swap < 0 || swap >= order.length) return;
    const tmp = order[index];
    order[index] = order[swap];
    order[swap] = tmp;
    setDraftCms({ ...draftCms, homepageSectionOrder: order });
  };

  // Review CRUD
  const resetReviewForm = () => {
    setEditingReviewId(null);
    setRevGuestName('');
    setRevRating(5);
    setRevStayUnit('');
    setRevDate(new Date().toISOString().slice(0, 10));
    setRevText('');
    setRevApproved(true);
    setRevPublished(true);
  };

  const handleSaveReview = (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }
    if (!revGuestName.trim() || !revText.trim()) {
      setError('Guest name and review text are required.');
      return;
    }
    const nowIso = new Date().toISOString();
    onUpdateState((prev) => {
      if (editingReviewId !== null) {
        return {
          ...prev,
          reviews: prev.reviews.map((r) =>
            r.id === editingReviewId
              ? {
                  ...r,
                  guestName: revGuestName.trim(),
                  rating: revRating,
                  stayUnitLabel: revStayUnit.trim(),
                  reviewDate: revDate.trim(),
                  reviewText: revText.trim(),
                  isApproved: revApproved,
                  isPublished: revPublished,
                  updatedAt: nowIso,
                }
              : r
          ),
        };
      }
      const nextId = Math.max(0, ...prev.reviews.map((r) => r.id)) + 1;
      const created: GuestReviewRecord = {
        id: nextId,
        guestName: revGuestName.trim(),
        rating: revRating,
        reviewText: revText.trim(),
        stayUnitLabel: revStayUnit.trim(),
        reviewDate: revDate.trim(),
        isApproved: revApproved,
        isPublished: revPublished,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        ...prev,
        reviews: [created, ...prev.reviews],
      };
    });
    setNotice(editingReviewId !== null ? 'Guest review updated.' : 'Guest review saved.');
    resetReviewForm();
  };

  // Offer CRUD
  const resetOfferForm = () => {
    setEditingOfferId(null);
    setOfferTitle('');
    setOfferDesc('');
    setOfferBannerUrl('');
    setOfferPropIds(ecosystemState.properties[0] ? [ecosystemState.properties[0].id] : [1]);
    setOfferDiscountType('percentage');
    setOfferDiscountValue(10);
    setOfferPromoPrice('');
    setOfferStartDate(new Date().toISOString().slice(0, 10));
    setOfferExpiryDate('2027-01-31');
    setOfferTerms('');
    setOfferEnabled(true);
    setOfferPublished(true);
  };

  const handleSaveOffer = (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!canEditCms) {
      setError('Forbidden: requires cms.edit permission.');
      return;
    }
    if (!offerTitle.trim() || !offerDesc.trim() || offerPropIds.length === 0) {
      setError('Title, description, and at least one property are required.');
      return;
    }
    if (!offerStartDate || !offerExpiryDate || offerExpiryDate < offerStartDate) {
      setError('Expiry date must be on or after the start date.');
      return;
    }
    const parsedPromo = offerPromoPrice.trim() ? Number(offerPromoPrice) : null;
    const safeBanner = sanitizeImageUrl(offerBannerUrl);
    const nowIso = new Date().toISOString();
    const slugBase = offerTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    onUpdateState((prev) => {
      if (editingOfferId !== null) {
        return {
          ...prev,
          seasonalOffers: prev.seasonalOffers.map((o) =>
            o.id === editingOfferId
              ? {
                  ...o,
                  title: offerTitle.trim(),
                  description: offerDesc.trim(),
                  bannerImageUrl: safeBanner,
                  applicablePropertyIds: offerPropIds,
                  discountType: offerDiscountType,
                  discountValue: offerDiscountValue,
                  promoPricePkr: parsedPromo,
                  startDate: offerStartDate,
                  expiryDate: offerExpiryDate,
                  termsText: offerTerms.trim(),
                  isEnabled: offerEnabled,
                  isPublished: offerPublished,
                  updatedAt: nowIso,
                }
              : o
          ),
        };
      }
      const nextId = Math.max(0, ...prev.seasonalOffers.map((o) => o.id)) + 1;
      const created: SeasonalOfferRecord = {
        id: nextId,
        slug: `${slugBase || 'offer'}-${nextId}`,
        title: offerTitle.trim(),
        description: offerDesc.trim(),
        bannerImageUrl: safeBanner,
        applicablePropertyIds: offerPropIds,
        discountType: offerDiscountType,
        discountValue: offerDiscountValue,
        promoPricePkr: parsedPromo,
        startDate: offerStartDate,
        expiryDate: offerExpiryDate,
        termsText: offerTerms.trim(),
        isEnabled: offerEnabled,
        isPublished: offerPublished,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        ...prev,
        seasonalOffers: [created, ...prev.seasonalOffers],
      };
    });
    setNotice(editingOfferId !== null ? 'Seasonal offer updated.' : 'Seasonal offer created.');
    resetOfferForm();
  };

  const selectedProperty =
    ecosystemState.properties.find((p) => p.id === selectedPropId) ?? ecosystemState.properties[0];

  const tabs: Array<{ id: ControlTab; label: string }> = [
    { id: 'site_contact', label: 'Site, Hero & Contact' },
    { id: 'properties_copy', label: 'Properties Copy' },
    { id: 'about', label: 'About & Facilities' },
    { id: 'reviews_offers', label: 'Reviews & Offers' },
    { id: 'faqs_sections', label: 'FAQs & Sections' },
    { id: 'theme', label: 'Theme Studio' },
    { id: 'media', label: 'Logo & Media' },
    { id: 'nav_seo', label: 'Nav & SEO' },
    { id: 'publish_versions', label: 'Publish & Releases' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Website Control Center</h2>
          <p className="text-xs text-slate-500">
            Manage all public website pages, official contact details, property copy, theme design,
            media library, SEO, and versioned publishing without editing code.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canEditCms}
            onClick={() => handleSaveDraft(draftCms)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            disabled={!canEditCms && !canDeployCms}
            onClick={() => handlePublishLive(draftCms)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:bg-slate-300"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>Publish Changes Live</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              clearAlerts();
              setTab(t.id);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id ? 'bg-[#0F172A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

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

      {/* TAB 1: SITE IDENTITY, CONTACT & HOMEPAGE ORDER */}
      {tab === 'site_contact' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-7">
            <h3 className="text-sm font-semibold">Brand Identity, Hero &amp; Official Contact Details</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Website Brand Name</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.siteName}
                  onChange={(e) => setDraftCms({ ...draftCms, siteName: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Brand Tagline</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.tagline}
                  onChange={(e) => setDraftCms({ ...draftCms, tagline: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Contact Phone</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.contactPhone}
                  onChange={(e) => setDraftCms({ ...draftCms, contactPhone: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Official Contact Email</label>
                <input
                  type="email"
                  disabled={!canEditCms}
                  value={draftCms.contactEmail}
                  onChange={(e) => setDraftCms({ ...draftCms, contactEmail: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Street Address</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.addressLine}
                  onChange={(e) => setDraftCms({ ...draftCms, addressLine: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">City &amp; Country</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.cityCountry}
                  onChange={(e) => setDraftCms({ ...draftCms, cityCountry: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Hero Headline</label>
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={draftCms.heroTitle}
                  onChange={(e) => setDraftCms({ ...draftCms, heroTitle: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Hero Subheadline</label>
                <textarea
                  rows={2}
                  disabled={!canEditCms}
                  value={draftCms.heroSubtitle}
                  onChange={(e) => setDraftCms({ ...draftCms, heroSubtitle: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Hero CTA Button Text</label>
                  <input
                    type="text"
                    disabled={!canEditCms}
                    value={draftCms.heroBannerCtaLabel}
                    onChange={(e) =>
                      setDraftCms({ ...draftCms, heroBannerCtaLabel: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Hero Banner Image Path</label>
                  <input
                    type="text"
                    disabled={!canEditCms}
                    value={draftCms.heroBannerImage}
                    onChange={(e) =>
                      setDraftCms({ ...draftCms, heroBannerImage: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2 text-xs">
              <label className="block font-medium text-slate-600">
                Terms &amp; Conditions Clauses (one paragraph per line)
              </label>
              <textarea
                rows={4}
                disabled={!canEditCms}
                value={draftCms.termsContent.join('\n')}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    termsContent: e.target.value.split('\n').filter((line) => line.trim().length > 0),
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-5">
            <h3 className="text-sm font-semibold">Homepage Section Order</h3>
            <p className="text-xs text-slate-500">
              Reorder sections rendered on the public landing page, then Save Draft or Publish Live.
            </p>
            <div className="space-y-2">
              {draftCms.homepageSectionOrder.map((key, idx) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-800">
                    {idx + 1}. {SECTION_LABELS[key] ?? key}
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={!canEditCms || idx === 0}
                      onClick={() => moveHomepageSection(idx, -1)}
                      aria-label="Move section up"
                      className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canEditCms || idx === draftCms.homepageSectionOrder.length - 1}
                      onClick={() => moveHomepageSection(idx, 1)}
                      aria-label="Move section down"
                      className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROPERTY & ROOM COPY EDITOR */}
      {tab === 'properties_copy' && selectedProperty && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 lg:col-span-4">
            <h3 className="text-sm font-semibold">Select Apartment or Room</h3>
            <div className="max-h-96 overflow-y-auto space-y-1">
              {ecosystemState.properties.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPropId(p.id)}
                  className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs ${
                    selectedProperty.id === p.id
                      ? 'bg-[#0F172A] text-white'
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="font-mono opacity-75">{p.code}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-8 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Public Listing Copy: {selectedProperty.name} ({selectedProperty.code})
              </h3>
              <span className="text-slate-500">Changes update the public Apartments/Rooms pages</span>
            </div>

            <div>
              <label className="block font-medium text-slate-600 mb-1">Summary Line</label>
              <input
                type="text"
                disabled={!canEditCms}
                value={selectedProperty.summary}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    properties: prev.properties.map((p) =>
                      p.id === selectedProperty.id ? { ...p, summary: e.target.value } : p
                    ),
                  }))
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-600 mb-1">Full Public Description</label>
              <textarea
                rows={4}
                disabled={!canEditCms}
                value={selectedProperty.description}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    properties: prev.properties.map((p) =>
                      p.id === selectedProperty.id ? { ...p, description: e.target.value } : p
                    ),
                  }))
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-600 mb-1">
                Amenities (comma-separated)
              </label>
              <input
                type="text"
                disabled={!canEditCms}
                value={selectedProperty.amenities.join(', ')}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    properties: prev.properties.map((p) =>
                      p.id === selectedProperty.id
                        ? {
                            ...p,
                            amenities: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }
                        : p
                    ),
                  }))
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ABOUT US & MERGED FACILITIES */}
      {tab === 'about' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 rounded-lg border border-slate-200 bg-white p-5 lg:grid-cols-2 text-xs">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">About Us Narrative</h3>
              <input
                type="text"
                disabled={!canEditCms}
                value={draftCms.aboutContent.heroTitle}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, heroTitle: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={3}
                disabled={!canEditCms}
                value={draftCms.aboutContent.introParagraph}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, introParagraph: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={3}
                disabled={!canEditCms}
                value={draftCms.aboutContent.companyOverview}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, companyOverview: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Hospitality, Comfort &amp; CTA</h3>
              <textarea
                rows={3}
                disabled={!canEditCms}
                value={draftCms.aboutContent.hospitalityApproach}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, hospitalityApproach: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={3}
                disabled={!canEditCms}
                value={draftCms.aboutContent.comfortCommitment}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, comfortCommitment: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                disabled={!canEditCms}
                value={draftCms.aboutContent.ctaHeading}
                onChange={(e) =>
                  setDraftCms({
                    ...draftCms,
                    aboutContent: { ...draftCms.aboutContent, ctaHeading: e.target.value },
                  })
                }
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 text-xs">
            <h3 className="text-sm font-semibold">
              Merged Facilities Cards ({draftCms.aboutContent.facilities.length})
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {draftCms.aboutContent.facilities.map((fac) => (
                <div key={fac.id} className="rounded border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      disabled={!canEditCms}
                      value={fac.title}
                      onChange={(e) =>
                        setDraftCms({
                          ...draftCms,
                          aboutContent: {
                            ...draftCms.aboutContent,
                            facilities: draftCms.aboutContent.facilities.map((f) =>
                              f.id === fac.id ? { ...f, title: e.target.value } : f
                            ),
                          },
                        })
                      }
                      className="flex-1 rounded border border-slate-300 px-2 py-1 font-semibold"
                    />
                    <button
                      type="button"
                      disabled={!canEditCms}
                      onClick={() =>
                        setDraftCms({
                          ...draftCms,
                          aboutContent: {
                            ...draftCms.aboutContent,
                            facilities: draftCms.aboutContent.facilities.filter(
                              (f) => f.id !== fac.id
                            ),
                          },
                        })
                      }
                      className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    disabled={!canEditCms}
                    value={fac.description}
                    onChange={(e) =>
                      setDraftCms({
                        ...draftCms,
                        aboutContent: {
                          ...draftCms.aboutContent,
                          facilities: draftCms.aboutContent.facilities.map((f) =>
                            f.id === fac.id ? { ...f, description: e.target.value } : f
                          ),
                        },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2 py-1"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded border border-slate-200 bg-slate-50 p-3 md:grid-cols-4 md:items-end">
              <input
                type="text"
                disabled={!canEditCms}
                value={newFacTitle}
                onChange={(e) => setNewFacTitle(e.target.value)}
                placeholder="New Facility Title"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <select
                disabled={!canEditCms}
                value={newFacIcon}
                onChange={(e) => setNewFacIcon(e.target.value as CmsFacilityItem['iconKey'])}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              >
                <option value="power">Backup Power</option>
                <option value="wifi">Fiber Wi-Fi</option>
                <option value="security">Security</option>
                <option value="accounting">Accounting</option>
                <option value="housekeeping">Housekeeping</option>
                <option value="study">Study / Lounge</option>
              </select>
              <input
                type="text"
                disabled={!canEditCms}
                value={newFacDesc}
                onChange={(e) => setNewFacDesc(e.target.value)}
                placeholder="Short description"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <button
                type="button"
                disabled={!canEditCms}
                onClick={() => {
                  if (!newFacTitle.trim() || !newFacDesc.trim()) return;
                  setDraftCms({
                    ...draftCms,
                    aboutContent: {
                      ...draftCms.aboutContent,
                      facilities: [
                        ...draftCms.aboutContent.facilities,
                        {
                          id: `fac-${Date.now()}`,
                          iconKey: newFacIcon,
                          title: newFacTitle.trim(),
                          description: newFacDesc.trim(),
                        },
                      ],
                    },
                  });
                  setNewFacTitle('');
                  setNewFacDesc('');
                }}
                className="inline-flex items-center justify-center gap-1 rounded bg-[#0F172A] px-3 py-1.5 font-medium text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Facility</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GUEST REVIEWS & SEASONAL OFFERS */}
      {tab === 'reviews_offers' && (
        <div className="space-y-8">
          {/* Guest Reviews */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSaveReview}
              className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5 text-xs"
            >
              <h3 className="text-sm font-semibold">
                {editingReviewId !== null ? 'Edit Guest Review' : 'Add Genuine Guest Review'}
              </h3>
              <input
                type="text"
                required
                disabled={!canEditCms}
                value={revGuestName}
                onChange={(e) => setRevGuestName(e.target.value)}
                placeholder="Verified guest name *"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  disabled={!canEditCms}
                  value={revRating}
                  onChange={(e) => setRevRating(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-2"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} Star{n > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  disabled={!canEditCms}
                  value={revDate}
                  onChange={(e) => setRevDate(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-2"
                />
              </div>
              <input
                type="text"
                disabled={!canEditCms}
                value={revStayUnit}
                onChange={(e) => setRevStayUnit(e.target.value)}
                placeholder="Stay context (e.g., Apartment 1)"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={3}
                required
                disabled={!canEditCms}
                value={revText}
                onChange={(e) => setRevText(e.target.value)}
                placeholder="Guest testimonial *"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={revApproved}
                    onChange={(e) => setRevApproved(e.target.checked)}
                  />
                  <span>Approved</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={revPublished}
                    onChange={(e) => setRevPublished(e.target.checked)}
                  />
                  <span>Published</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={!canEditCms}
                className="w-full rounded bg-[#0F172A] px-4 py-2 font-semibold text-white"
              >
                {editingReviewId !== null ? 'Update Review' : 'Save Review'}
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 text-xs">
              <h3 className="text-sm font-semibold">
                Managed Reviews ({ecosystemState.reviews.length})
              </h3>
              {ecosystemState.reviews.length === 0 ? (
                <p className="py-6 text-center text-slate-500">
                  No genuine reviews added yet. Public homepage keeps reviews hidden until published.
                </p>
              ) : (
                ecosystemState.reviews.map((rev) => (
                  <div key={rev.id} className="rounded border border-slate-200 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {rev.guestName} · <Star className="inline h-3 w-3 fill-[#B6862C] text-[#B6862C]" /> {rev.rating}/5
                      </span>
                      <span className="text-slate-500">
                        {rev.isApproved && rev.isPublished ? 'Published Live' : 'Hidden'}
                      </span>
                    </div>
                    <p className="text-slate-700">&ldquo;{rev.reviewText}&rdquo;</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!canEditCms}
                        onClick={() =>
                          onUpdateState((p) => ({
                            ...p,
                            reviews: p.reviews.map((r) =>
                              r.id === rev.id ? { ...r, isPublished: !r.isPublished } : r
                            ),
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5"
                      >
                        {rev.isPublished ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        <span>{rev.isPublished ? 'Unpublish' : 'Publish'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canEditCms}
                        onClick={() => {
                          setEditingReviewId(rev.id);
                          setRevGuestName(rev.guestName);
                          setRevRating(rev.rating);
                          setRevStayUnit(rev.stayUnitLabel);
                          setRevDate(rev.reviewDate);
                          setRevText(rev.reviewText);
                          setRevApproved(rev.isApproved);
                          setRevPublished(rev.isPublished);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canEditCms}
                        onClick={() =>
                          onUpdateState((p) => ({
                            ...p,
                            reviews: p.reviews.filter((r) => r.id !== rev.id),
                          }))
                        }
                        className="rounded border border-red-200 px-2 py-0.5 text-red-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Seasonal Offers */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSaveOffer}
              className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5 text-xs"
            >
              <h3 className="text-sm font-semibold">
                {editingOfferId !== null ? 'Edit Seasonal Offer' : 'Create Seasonal Offer'}
              </h3>
              <input
                type="text"
                required
                disabled={!canEditCms}
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="Offer title *"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <textarea
                rows={2}
                required
                disabled={!canEditCms}
                value={offerDesc}
                onChange={(e) => setOfferDesc(e.target.value)}
                placeholder="Offer details *"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  disabled={!canEditCms}
                  value={offerBannerUrl}
                  onChange={(e) => setOfferBannerUrl(e.target.value)}
                  placeholder="Banner URL"
                  className="flex-1 rounded border border-slate-300 px-3 py-1.5"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5">
                  <Upload className="h-3 w-3" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') setOfferBannerUrl(reader.result);
                      };
                      reader.readAsDataURL(f);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={offerDiscountType}
                  onChange={(e) => setOfferDiscountType(e.target.value as OfferDiscountType)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-2"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (PKR)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={offerDiscountValue}
                  onChange={(e) => setOfferDiscountValue(Math.max(0, Number(e.target.value)))}
                  className="rounded border border-slate-300 px-2.5 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={offerStartDate}
                  onChange={(e) => setOfferStartDate(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="date"
                  required
                  value={offerExpiryDate}
                  onChange={(e) => setOfferExpiryDate(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-2"
                />
              </div>
              <div className="grid max-h-28 grid-cols-2 gap-1 overflow-y-auto rounded border border-slate-200 p-2">
                {ecosystemState.properties.map((p) => (
                  <label key={p.id} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={offerPropIds.includes(p.id)}
                      onChange={() =>
                        setOfferPropIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={offerEnabled}
                    onChange={(e) => setOfferEnabled(e.target.checked)}
                  />
                  <span>Enabled</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={offerPublished}
                    onChange={(e) => setOfferPublished(e.target.checked)}
                  />
                  <span>Published</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={!canEditCms}
                className="w-full rounded bg-[#0F172A] px-4 py-2 font-semibold text-white"
              >
                {editingOfferId !== null ? 'Update Offer' : 'Save Offer'}
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 text-xs">
              <h3 className="text-sm font-semibold">
                Seasonal Offers ({ecosystemState.seasonalOffers.length})
              </h3>
              {ecosystemState.seasonalOffers.length === 0 ? (
                <p className="py-6 text-center text-slate-500">
                  No seasonal offers configured yet.
                </p>
              ) : (
                ecosystemState.seasonalOffers.map((offer) => {
                  const active = isOfferCurrentlyActive(offer, todayIso);
                  return (
                    <div key={offer.id} className="rounded border border-slate-200 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">
                          {offer.title} ({offer.discountType === 'percentage' ? `${offer.discountValue}%` : formatPkr(offer.discountValue)})
                        </span>
                        <span className={active ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                          {active ? 'Active & Live' : 'Draft / Inactive'}
                        </span>
                      </div>
                      <p className="text-slate-600">{offer.description}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!canEditCms}
                          onClick={() =>
                            onUpdateState((p) => ({
                              ...p,
                              seasonalOffers: p.seasonalOffers.map((o) =>
                                o.id === offer.id ? { ...o, isPublished: !o.isPublished } : o
                              ),
                            }))
                          }
                          className="rounded border border-slate-300 px-2 py-0.5"
                        >
                          {offer.isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          disabled={!canEditCms}
                          onClick={() =>
                            onUpdateState((p) => ({
                              ...p,
                              seasonalOffers: p.seasonalOffers.filter((o) => o.id !== offer.id),
                            }))
                          }
                          className="rounded border border-red-200 px-2 py-0.5 text-red-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: FAQs & CUSTOM SECTIONS */}
      {tab === 'faqs_sections' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 text-xs">
          {/* FAQs */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold">Frequently Asked Questions ({draftCms.faqs.length})</h3>
            <div className="space-y-2">
              {draftCms.faqs.map((faq) => (
                <div key={faq.id} className="rounded border border-slate-200 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      disabled={!canEditCms}
                      value={faq.question}
                      onChange={(e) =>
                        setDraftCms({
                          ...draftCms,
                          faqs: draftCms.faqs.map((f) =>
                            f.id === faq.id ? { ...f, question: e.target.value } : f
                          ),
                        })
                      }
                      className="flex-1 rounded border border-slate-300 px-2 py-1 font-semibold"
                    />
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={faq.isPublished}
                        onChange={(e) =>
                          setDraftCms({
                            ...draftCms,
                            faqs: draftCms.faqs.map((f) =>
                              f.id === faq.id ? { ...f, isPublished: e.target.checked } : f
                            ),
                          })
                        }
                      />
                      <span>Pub</span>
                    </label>
                    <button
                      type="button"
                      disabled={!canEditCms}
                      onClick={() =>
                        setDraftCms({
                          ...draftCms,
                          faqs: draftCms.faqs.filter((f) => f.id !== faq.id),
                        })
                      }
                      className="text-red-700 hover:underline"
                    >
                      Del
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    disabled={!canEditCms}
                    value={faq.answer}
                    onChange={(e) =>
                      setDraftCms({
                        ...draftCms,
                        faqs: draftCms.faqs.map((f) =>
                          f.id === faq.id ? { ...f, answer: e.target.value } : f
                        ),
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2 py-1"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3">
              <input
                type="text"
                disabled={!canEditCms}
                value={faqQuestion}
                onChange={(e) => setFaqQuestion(e.target.value)}
                placeholder="New FAQ question"
                className="w-full rounded border border-slate-300 px-3 py-1.5"
              />
              <textarea
                rows={2}
                disabled={!canEditCms}
                value={faqAnswer}
                onChange={(e) => setFaqAnswer(e.target.value)}
                placeholder="FAQ answer"
                className="w-full rounded border border-slate-300 px-3 py-1.5"
              />
              <button
                type="button"
                disabled={!canEditCms}
                onClick={() => {
                  if (!faqQuestion.trim() || !faqAnswer.trim()) return;
                  setDraftCms({
                    ...draftCms,
                    faqs: [
                      ...draftCms.faqs,
                      {
                        id: `faq-${Date.now()}`,
                        question: faqQuestion.trim(),
                        answer: faqAnswer.trim(),
                        isPublished: true,
                      },
                    ],
                  });
                  setFaqQuestion('');
                  setFaqAnswer('');
                }}
                className="rounded bg-[#0F172A] px-3 py-1.5 font-semibold text-white"
              >
                Add FAQ Item
              </button>
            </div>
          </div>

          {/* Custom Sections */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold">
              Custom Homepage Sections ({draftCms.customSections.length})
            </h3>
            <div className="space-y-2">
              {draftCms.customSections.map((sec) => (
                <div key={sec.id} className="rounded border border-slate-200 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{sec.heading}</span>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={sec.isPublished}
                          onChange={(e) =>
                            setDraftCms({
                              ...draftCms,
                              customSections: draftCms.customSections.map((c) =>
                                c.id === sec.id ? { ...c, isPublished: e.target.checked } : c
                              ),
                            })
                          }
                        />
                        <span>Published</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftCms({
                            ...draftCms,
                            customSections: draftCms.customSections.filter((c) => c.id !== sec.id),
                          })
                        }
                        className="text-red-700 hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-600">{sec.body}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3">
              <input
                type="text"
                disabled={!canEditCms}
                value={custKicker}
                onChange={(e) => setCustKicker(e.target.value)}
                placeholder="Section kicker (e.g., Corporate Contracts)"
                className="w-full rounded border border-slate-300 px-3 py-1.5"
              />
              <input
                type="text"
                disabled={!canEditCms}
                value={custHeading}
                onChange={(e) => setCustHeading(e.target.value)}
                placeholder="Section heading *"
                className="w-full rounded border border-slate-300 px-3 py-1.5"
              />
              <textarea
                rows={2}
                disabled={!canEditCms}
                value={custBody}
                onChange={(e) => setCustBody(e.target.value)}
                placeholder="Section body text *"
                className="w-full rounded border border-slate-300 px-3 py-1.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={custCtaLabel}
                  onChange={(e) => setCustCtaLabel(e.target.value)}
                  placeholder="CTA button label"
                  className="rounded border border-slate-300 px-3 py-1.5"
                />
                <input
                  type="text"
                  value={custCtaPath}
                  onChange={(e) => setCustCtaPath(e.target.value)}
                  placeholder="/booking"
                  className="rounded border border-slate-300 px-3 py-1.5 font-mono"
                />
              </div>
              <button
                type="button"
                disabled={!canEditCms}
                onClick={() => {
                  if (!custHeading.trim() || !custBody.trim()) return;
                  setDraftCms({
                    ...draftCms,
                    customSections: [
                      ...draftCms.customSections,
                      {
                        id: `sec-${Date.now()}`,
                        kicker: custKicker.trim(),
                        heading: custHeading.trim(),
                        body: custBody.trim(),
                        ctaLabel: custCtaLabel.trim() || 'Learn More',
                        ctaPath: custCtaPath.trim() || '/booking',
                        isPublished: true,
                      },
                    ],
                  });
                  setCustKicker('');
                  setCustHeading('');
                  setCustBody('');
                }}
                className="rounded bg-[#0F172A] px-3 py-1.5 font-semibold text-white"
              >
                Add Custom Section
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: THEME STUDIO */}
      {tab === 'theme' && (
        <ThemeStudioPanel
          ecosystemState={ecosystemState}
          authenticatedEmail={authenticatedEmail}
          canManageTheme={canManageTheme}
          onUpdateState={onUpdateState}
        />
      )}

      {/* TAB 7: LOGO & MEDIA MANAGER */}
      {tab === 'media' && (
        <MediaLibraryManager
          draftCms={draftCms}
          canEditCms={canEditCms}
          onChangeDraft={setDraftCms}
          onPublishMediaNow={(next, msg) => handlePublishLive(next, msg)}
        />
      )}

      {/* TAB 8: NAVIGATION & SEO */}
      {tab === 'nav_seo' && (
        <NavigationSeoManager
          draftCms={draftCms}
          portalRouteSlug={ecosystemState.systemSettings.portalRouteSlug}
          canEditCms={canEditCms}
          onChangeDraft={setDraftCms}
          onPublishNavSeoNow={(next, msg) => handlePublishLive(next, msg)}
        />
      )}

      {/* TAB 9: PUBLISH, DEPLOYMENT PACKAGES & VERSION HISTORY */}
      {tab === 'publish_versions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 text-xs">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <FileCode2 className="h-4 w-4 text-[#B6862C]" />
              <span>Publish Live &amp; Package Deployment</span>
            </h3>
            <p className="text-slate-600 leading-relaxed">
              Every publish automatically creates a versioned CMS snapshot and pre-deployment
              backup without touching bookings, customers, accounts, or security deposits.
            </p>
            <input
              type="text"
              value={publishSummary}
              onChange={(e) => setPublishSummary(e.target.value)}
              placeholder="Release summary (e.g., Updated Rawalpindi FAQs & Offers)"
              className="w-full rounded border border-slate-300 px-3 py-2"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canEditCms && !canDeployCms}
                onClick={() => handlePublishLive(draftCms)}
                className="inline-flex items-center gap-1.5 rounded bg-[#0F172A] px-4 py-2 font-semibold text-white hover:bg-[#1E293B]"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>Direct Publish Live</span>
              </button>
              <button
                type="button"
                disabled={!canDeployCms && !canEditCms}
                onClick={handleExportReleasePackage}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 px-3.5 py-2 font-medium hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Release Package (.json)</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 lg:col-span-7">
            <h3 className="text-sm font-semibold">Published Content History &amp; Rollback</h3>
            <div className="space-y-2">
              {ecosystemState.cmsContentHistory.map((snap) => (
                <div
                  key={snap.versionId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2.5"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{snap.versionId}</span>
                    <span className="ml-2 text-slate-700">{snap.summary}</span>
                    <span className="block text-[11px] text-slate-500">
                      {snap.publishedAt.slice(0, 16).replace('T', ' ')} · {snap.publishedByEmail}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!canRollbackCms && !canEditCms}
                    onClick={() => handleRestoreVersion(snap.versionId)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Rollback</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
