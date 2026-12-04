export interface CmsNavItem {
  label: string;
  path: string;
  visible: boolean;
}

export interface GuestReviewRecord {
  id: number;
  guestName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  reviewText: string;
  stayUnitLabel: string;
  reviewDate: string;
  isApproved: boolean;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OfferDiscountType = 'percentage' | 'fixed';

export interface SeasonalOfferRecord {
  id: number;
  slug: string;
  title: string;
  description: string;
  bannerImageUrl: string;
  applicablePropertyIds: number[];
  discountType: OfferDiscountType;
  discountValue: number;
  promoPricePkr: number | null;
  startDate: string;
  expiryDate: string;
  termsText: string;
  isEnabled: boolean;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CmsFacilityItem {
  id: string;
  iconKey: 'power' | 'wifi' | 'security' | 'accounting' | 'housekeeping' | 'study';
  title: string;
  description: string;
}

export interface CmsAboutContent {
  heroKicker: string;
  heroTitle: string;
  introParagraph: string;
  companyOverview: string;
  hospitalityApproach: string;
  comfortCommitment: string;
  whyChoosePoints: Array<{ title: string; detail: string }>;
  propertyOverviewText: string;
  facilitiesLead: string;
  facilitiesImage: string;
  facilities: CmsFacilityItem[];
  serviceStandards: string;
  ctaHeading: string;
  ctaDescription: string;
}

export interface CmsFaqItem {
  id: string;
  question: string;
  answer: string;
  isPublished: boolean;
}

export interface CmsCustomSection {
  id: string;
  kicker: string;
  heading: string;
  body: string;
  ctaLabel: string;
  ctaPath: string;
  isPublished: boolean;
}

export interface CmsMediaItem {
  id: string;
  title: string;
  url: string;
  mediaType: 'image' | 'video';
  altText: string;
  description: string;
  isCover: boolean;
  isPublic: boolean;
  sortOrder: number;
  createdAt: string;
}

export type HomepageSectionKey =
  | 'hero'
  | 'search'
  | 'featured_units'
  | 'offers'
  | 'facilities_preview'
  | 'reviews'
  | 'faqs'
  | 'custom_sections';

export interface CmsPageSeoConfig {
  routePath: string;
  slug: string;
  title: string;
  metaDescription: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  noIndex: boolean;
}

export interface CmsRedirectRule {
  id: string;
  fromPath: string;
  toPath: string;
}

export interface CmsSeoSettings {
  sitemapEnabled: boolean;
  defaultImageAlt: string;
  globalNoIndex: boolean;
  pages: CmsPageSeoConfig[];
  redirects: CmsRedirectRule[];
}

export interface CmsThemeConfig {
  appearanceMode: 'light' | 'dark';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
  headerBgColor: string;
  headerTextColor: string;
  footerBgColor: string;
  footerTextColor: string;
  headingFont: 'Cormorant Garamond' | 'Playfair Display' | 'Plus Jakarta Sans' | 'Inter';
  bodyFont: 'Plus Jakarta Sans' | 'Inter' | 'Georgia' | 'system-ui';
  headingScale: 'compact' | 'standard' | 'editorial';
  headingWeight: '500' | '600' | '700';
  bodySizePx: 14 | 15 | 16 | 17;
  borderRadius: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  buttonStyle: 'solid' | 'outline' | 'soft';
  cardStyle: 'bordered' | 'elevated' | 'flat';
  sectionSpacing: 'compact' | 'comfortable' | 'spacious';
  headerLayout: 'standard' | 'centered';
  footerLayout: 'three_column' | 'minimal';
}

export interface ThemeVersionSnapshot {
  versionId: string;
  label: string;
  theme: CmsThemeConfig;
  publishedByEmail: string;
  publishedAt: string;
}

export interface CmsContentVersionSnapshot {
  versionId: string;
  summary: string;
  cmsConfig: CmsSiteConfig;
  publishedByEmail: string;
  publishedAt: string;
}

export interface CmsPageContent {
  id: string;
  slug: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  headline: string;
  subheadline: string;
  bodySections: Array<{
    heading: string;
    body: string;
  }>;
  updatedAt: string;
}

export interface CmsSiteConfig {
  siteName: string;
  tagline: string;
  officialLogoPath: string;
  faviconPath: string;
  contactPhone: string;
  contactWhatsApp: string;
  contactEmail: string;
  addressLine: string;
  cityCountry: string;
  heroTitle: string;
  heroSubtitle: string;
  heroBannerImage: string;
  heroBannerCtaLabel: string;
  headerNav: CmsNavItem[];
  footerLinks: CmsNavItem[];
  socialLinks: Array<{ platform: string; url: string }>;
  homepageSectionOrder: HomepageSectionKey[];
  termsUpdatedDate: string;
  termsContent: string[];
  aboutContent: CmsAboutContent;
  faqs: CmsFaqItem[];
  customSections: CmsCustomSection[];
  mediaLibrary: CmsMediaItem[];
  seo: CmsSeoSettings;
}

export interface DeploymentRelease {
  versionTag: string;
  manifestHashSha256: string;
  method: 'zip_upload' | 'direct_api';
  publishedByEmail: string;
  summary: string;
  filesCount: number;
  backupArchiveRef: string;
  status: 'active' | 'superseded' | 'rolled_back';
  publishedAt: string;
}
