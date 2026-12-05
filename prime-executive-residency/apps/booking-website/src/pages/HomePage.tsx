import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import type {
  CmsSiteConfig,
  CmsThemeConfig,
  GuestReviewRecord,
  HomepageSectionKey,
  PropertyRecord,
  SeasonalOfferRecord,
  StayDuration,
} from '../../../../shared/types';
import { isOfferCurrentlyActive } from '../../../../shared/utilities/offers';
import { formatPkr } from '../../../../shared/utilities/pricing';
import { PropertyCard } from '../components/PropertyCard';

interface HomePageProps {
  cmsConfig: CmsSiteConfig;
  theme: CmsThemeConfig;
  properties: PropertyRecord[];
  reviews: GuestReviewRecord[];
  seasonalOffers: SeasonalOfferRecord[];
  onNavigate: (path: string) => void;
  onSearchAvailability: (params: {
    checkInDate: string;
    checkOutDate: string;
    durationType: StayDuration;
    occupants: number;
  }) => void;
  onQuickBook: (propertyId: number, offerId?: number) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  cmsConfig,
  theme,
  properties,
  reviews,
  seasonalOffers,
  onNavigate,
  onSearchAvailability,
  onQuickBook,
}) => {
  const [checkInDate, setCheckInDate] = useState('2026-12-22');
  const [checkOutDate, setCheckOutDate] = useState('2026-12-25');
  const [durationType, setDurationType] = useState<StayDuration>('daily');
  const [occupants, setOccupants] = useState(1);
  const [openFaqId, setOpenFaqId] = useState<string | null>(cmsConfig.faqs[0]?.id ?? null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const activeOffers = seasonalOffers.filter((offer) =>
    isOfferCurrentlyActive(offer, todayIso)
  );
  const publishedReviews = reviews.filter((r) => r.isPublished && r.isApproved);
  const publishedFaqs = cmsConfig.faqs.filter((f) => f.isPublished);
  const publishedCustomSections = cmsConfig.customSections.filter((s) => s.isPublished);

  const activeProperties = properties.filter((p) => p.isActive);
  const featured = [
    activeProperties.find((p) => p.slug === 'apartment-1'),
    activeProperties.find((p) => p.slug === 'apartment-4'),
    activeProperties.find((p) => p.slug === 'apartment-7'),
    activeProperties.find((p) => p.slug === 'room-804'),
    activeProperties.find((p) => p.slug === 'room-999'),
    activeProperties.find((p) => p.slug === 'apartment-2'),
  ].filter((p): p is PropertyRecord => Boolean(p));

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchAvailability({ checkInDate, checkOutDate, durationType, occupants });
  };

  const primaryButtonStyle: React.CSSProperties = {
    backgroundColor:
      theme.buttonStyle === 'outline'
        ? 'transparent'
        : theme.buttonStyle === 'soft'
        ? theme.secondaryColor
        : theme.buttonBgColor,
    color:
      theme.buttonStyle === 'outline' || theme.buttonStyle === 'soft'
        ? theme.primaryColor
        : theme.buttonTextColor,
    border: theme.buttonStyle === 'outline' ? `1px solid ${theme.buttonBgColor}` : 'none',
    borderRadius: 'var(--per-radius)',
  };

  const cardSurfaceStyle: React.CSSProperties = {
    backgroundColor: theme.surfaceColor,
    borderRadius: 'var(--per-radius)',
    border: theme.cardStyle === 'bordered' ? '1px solid rgba(20, 23, 31, 0.12)' : 'none',
    boxShadow: theme.cardStyle === 'elevated' ? '0 10px 28px rgba(0, 0, 0, 0.08)' : 'none',
  };

  const sectionOrder: HomepageSectionKey[] =
    cmsConfig.homepageSectionOrder && cmsConfig.homepageSectionOrder.length > 0
      ? cmsConfig.homepageSectionOrder
      : [
          'hero',
          'search',
          'featured_units',
          'offers',
          'facilities_preview',
          'reviews',
          'faqs',
          'custom_sections',
        ];

  const renderSection = (key: HomepageSectionKey) => {
    switch (key) {
      case 'hero':
        return (
          <section key="hero" className="relative overflow-hidden bg-[#12161E] text-white">
            <div className="absolute inset-0">
              <img
                src={
                  cmsConfig.heroBannerImage ||
                  '/assets/images/hero-exterior-rawalpindi.jpg'
                }
                alt={cmsConfig.seo.defaultImageAlt || 'Prime Executive Residency exterior architectural view'}
                width={1600}
                height={900}
                fetchPriority="high"
                className="h-full w-full object-cover opacity-55"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#12161E] via-[#12161E]/65 to-[#12161E]/40" />
            </div>

            <div className="relative mx-auto max-w-7xl px-6 py-20 lg:py-28">
              <div className="max-w-3xl space-y-6">
                <p className="text-sm font-medium tracking-wide" style={{ color: theme.accentColor }}>
                  {cmsConfig.siteName} · {cmsConfig.tagline}
                </p>
                <h1
                  className="text-4xl leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl"
                  style={{
                    fontFamily: 'var(--per-font-display)',
                    fontWeight: Number(theme.headingWeight),
                  }}
                >
                  {cmsConfig.heroTitle}
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-[#D8DCE3] sm:text-lg">
                  {cmsConfig.heroSubtitle}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/online-booking')}
                    style={{
                      backgroundColor: theme.accentColor,
                      color: '#FFFFFF',
                      borderRadius: 'var(--per-radius)',
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                  >
                    <span>{cmsConfig.heroBannerCtaLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/apartments')}
                    style={{ borderRadius: 'var(--per-radius)' }}
                    className="border border-white/30 bg-white/10 px-6 py-3 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                  >
                    Explore Apartments
                  </button>
                </div>
              </div>
            </div>
          </section>
        );

      case 'search':
        return (
          <section
            key="search"
            style={{ backgroundColor: theme.surfaceColor }}
            className="border-b border-black/10"
          >
            <div className="mx-auto max-w-7xl px-6 py-6">
              <form
                onSubmit={handleSearchSubmit}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
              >
                <div>
                  <label htmlFor="home-checkin" className="block text-xs font-medium mb-1.5" style={{ color: theme.mutedTextColor }}>
                    Check-in Date
                  </label>
                  <input
                    id="home-checkin"
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-black/20 bg-white px-3 py-2.5 text-sm text-[#14171F] tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="home-checkout" className="block text-xs font-medium mb-1.5" style={{ color: theme.mutedTextColor }}>
                    Check-out Date
                  </label>
                  <input
                    id="home-checkout"
                    type="date"
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-black/20 bg-white px-3 py-2.5 text-sm text-[#14171F] tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="home-duration" className="block text-xs font-medium mb-1.5" style={{ color: theme.mutedTextColor }}>
                    Stay Plan
                  </label>
                  <select
                    id="home-duration"
                    value={durationType}
                    onChange={(e) => setDurationType(e.target.value as StayDuration)}
                    className="w-full rounded-lg border border-black/20 bg-white px-3 py-2.5 text-sm text-[#14171F]"
                  >
                    <option value="daily">Daily Stay</option>
                    <option value="weekly">Weekly Stay</option>
                    <option value="monthly">Monthly Residency</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="home-occupants" className="block text-xs font-medium mb-1.5" style={{ color: theme.mutedTextColor }}>
                    Occupants
                  </label>
                  <input
                    id="home-occupants"
                    type="number"
                    min={1}
                    max={8}
                    value={occupants}
                    onChange={(e) => setOccupants(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-black/20 bg-white px-3 py-2.5 text-sm text-[#14171F] tabular-nums"
                  />
                </div>

                <button
                  type="submit"
                  style={primaryButtonStyle}
                  className="h-[42px] px-5 text-sm font-medium transition-opacity hover:opacity-90"
                >
                  Search Availability
                </button>
              </form>
            </div>
          </section>
        );

      case 'featured_units':
        return (
          <section
            key="featured_units"
            style={{ paddingTop: 'var(--per-section-py)', paddingBottom: 'var(--per-section-py)' }}
            className="mx-auto max-w-7xl px-6"
          >
            <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <p className="text-xs font-medium tracking-wide" style={{ color: theme.accentColor }}>
                  Accommodations · {activeProperties.length} Configurable Units
                </p>
                <h2
                  className="text-3xl sm:text-4xl"
                  style={{
                    fontFamily: 'var(--per-font-display)',
                    fontWeight: Number(theme.headingWeight),
                    color: theme.primaryColor,
                  }}
                >
                  Executive Suites, Wings &amp; Private Rooms
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/apartments')}
                  style={{ borderRadius: 'var(--per-radius)' }}
                  className="border border-black/15 bg-white px-4 py-2 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
                >
                  All Apartments
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/rooms')}
                  style={{ borderRadius: 'var(--per-radius)' }}
                  className="border border-black/15 bg-white px-4 py-2 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
                >
                  Single Rooms
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {featured.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  onViewDetails={(slug) => onNavigate(`/properties/${slug}`)}
                  onQuickBook={(id) => onQuickBook(id)}
                />
              ))}
            </div>
          </section>
        );

      case 'offers':
        return (
          <section
            key="offers"
            style={{
              backgroundColor: theme.surfaceColor,
              paddingTop: 'var(--per-section-py)',
              paddingBottom: 'var(--per-section-py)',
            }}
            className="border-t border-black/10"
          >
            <div className="mx-auto max-w-7xl px-6">
              <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium tracking-wide" style={{ color: theme.accentColor }}>
                    Promotions &amp; Packages
                  </p>
                  <h2
                    className="text-3xl sm:text-4xl"
                    style={{
                      fontFamily: 'var(--per-font-display)',
                      fontWeight: Number(theme.headingWeight),
                      color: theme.primaryColor,
                    }}
                  >
                    Seasonal &amp; Limited-Time Offers
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/special-offers')}
                  style={{ borderRadius: 'var(--per-radius)' }}
                  className="self-start border border-black/15 bg-white px-4 py-2 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
                >
                  View All Offers
                </button>
              </div>

              {activeOffers.length === 0 ? (
                <div style={cardSurfaceStyle} className="p-8 text-center space-y-2">
                  <Tag className="mx-auto h-6 w-6" style={{ color: theme.accentColor }} />
                  <p className="text-sm font-medium" style={{ color: theme.primaryColor }}>
                    No seasonal promotions are currently active.
                  </p>
                  <p className="text-xs" style={{ color: theme.mutedTextColor }}>
                    Standard published daily, weekly, and monthly rates apply across all residences.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {activeOffers.map((offer) => {
                    const matchedProps = properties.filter((p) =>
                      offer.applicablePropertyIds.includes(p.id)
                    );
                    const firstPropId = matchedProps[0]?.id ?? activeProperties[0]?.id ?? 1;
                    const discountLabel =
                      offer.promoPricePkr !== null && offer.promoPricePkr > 0
                        ? `Promo Rate ${formatPkr(offer.promoPricePkr)}`
                        : offer.discountType === 'percentage'
                        ? `${offer.discountValue}% Off`
                        : `${formatPkr(offer.discountValue)} Off`;

                    return (
                      <article
                        key={offer.id}
                        style={cardSurfaceStyle}
                        className="flex flex-col overflow-hidden"
                      >
                        {offer.bannerImageUrl && (
                          <div className="aspect-[16/7] w-full overflow-hidden bg-[#EFECE4]">
                            <img
                              src={offer.bannerImageUrl}
                              alt={offer.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col justify-between p-6 space-y-4">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tabular-nums" style={{ color: theme.accentColor }}>
                              <span>{discountLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Valid {offer.startDate} to {offer.expiryDate}
                              </span>
                            </div>
                            <h3
                              className="text-2xl font-semibold"
                              style={{
                                fontFamily: 'var(--per-font-display)',
                                color: theme.primaryColor,
                              }}
                            >
                              {offer.title}
                            </h3>
                            <p className="text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
                              {offer.description}
                            </p>
                            <p className="text-xs" style={{ color: theme.mutedTextColor }}>
                              Applies to:{' '}
                              {matchedProps.length > 0
                                ? matchedProps.map((p) => p.name).join(', ')
                                : 'Selected Units'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onQuickBook(firstPropId, offer.id)}
                            style={primaryButtonStyle}
                            className="self-start px-5 py-2.5 text-sm font-medium hover:opacity-90"
                          >
                            Book Now
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );

      case 'facilities_preview':
        return (
          <section
            key="facilities_preview"
            style={{
              backgroundColor: theme.secondaryColor,
              paddingTop: 'var(--per-section-py)',
              paddingBottom: 'var(--per-section-py)',
            }}
            className="border-t border-black/10"
          >
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
                <div
                  style={{ borderRadius: 'var(--per-radius)' }}
                  className="overflow-hidden border border-black/10 bg-white lg:col-span-6"
                >
                  <img
                    src={cmsConfig.aboutContent.facilitiesImage}
                    alt="Prime Executive Residency reception and study lounge"
                    loading="lazy"
                    decoding="async"
                    className="h-full min-h-[280px] w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="flex flex-col justify-center space-y-6 lg:col-span-6">
                  <div className="space-y-2">
                    <p className="text-xs font-medium" style={{ color: theme.accentColor }}>
                      Standards &amp; Facilities
                    </p>
                    <h2
                      className="text-3xl sm:text-4xl"
                      style={{
                        fontFamily: 'var(--per-font-display)',
                        fontWeight: Number(theme.headingWeight),
                        color: theme.primaryColor,
                      }}
                    >
                      Managed Comfort with Segregated Security Accounting
                    </h2>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-start gap-4">
                      <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0" style={{ color: theme.accentColor }} />
                      <div>
                        <h3 className="text-base font-semibold" style={{ color: theme.primaryColor }}>
                          01. Flexible Daily, Weekly &amp; Monthly Plans
                        </h3>
                        <p className="mt-1 text-sm" style={{ color: theme.mutedTextColor }}>
                          Furnished apartments start from PKR 5,000/day, single attached-bath rooms
                          range PKR 4,000–6,000/day, and managed male/female residencies start from
                          PKR 15,000 per person monthly.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" style={{ color: theme.accentColor }} />
                      <div>
                        <h3 className="text-base font-semibold" style={{ color: theme.primaryColor }}>
                          02. Verified Security Deposit Liability Ledger
                        </h3>
                        <p className="mt-1 text-sm" style={{ color: theme.mutedTextColor }}>
                          Every security deposit is issued a sequential tracking ID (PER-SEC-2026-...)
                          and recorded strictly in an auditable liability account, never treated as
                          operating income.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <Sparkles className="mt-0.5 h-5 w-5 shrink-0" style={{ color: theme.accentColor }} />
                      <div>
                        <h3 className="text-base font-semibold" style={{ color: theme.primaryColor }}>
                          03. Complete About Us &amp; Facilities Overview
                        </h3>
                        <p className="mt-1 text-sm" style={{ color: theme.mutedTextColor }}>
                          Explore our full company standards, backup power, fiber connectivity, and
                          security systems on the About Us page.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('/about-us')}
                          className="mt-2 text-xs font-semibold hover:underline"
                          style={{ color: theme.accentColor }}
                        >
                          Read About Us &amp; Facilities →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 'reviews':
        return (
          <section
            key="reviews"
            style={{
              backgroundColor: theme.surfaceColor,
              paddingTop: 'var(--per-section-py)',
              paddingBottom: 'var(--per-section-py)',
            }}
            className="border-t border-black/10"
          >
            <div className="mx-auto max-w-7xl px-6">
              <div className="mb-8 space-y-1.5">
                <p className="text-xs font-medium tracking-wide" style={{ color: theme.accentColor }}>
                  Verified Feedback
                </p>
                <h2
                  className="text-3xl sm:text-4xl"
                  style={{
                    fontFamily: 'var(--per-font-display)',
                    fontWeight: Number(theme.headingWeight),
                    color: theme.primaryColor,
                  }}
                >
                  What Our Guests Say
                </h2>
              </div>

              {publishedReviews.length === 0 ? (
                <div style={cardSurfaceStyle} className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium" style={{ color: theme.primaryColor }}>
                    Verified resident reviews will appear here once approved and published by management.
                  </p>
                  <p className="text-xs" style={{ color: theme.mutedTextColor }}>
                    Only genuine, management-approved guest reviews are displayed publicly.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {publishedReviews.map((review) => (
                    <article
                      key={review.id}
                      style={cardSurfaceStyle}
                      className="flex flex-col justify-between p-6 space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1" aria-label={`Rated ${review.rating} out of 5`}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-4 w-4 ${
                                  star <= review.rating ? 'fill-[#B6862C] text-[#B6862C]' : 'text-gray-300'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-xs tabular-nums" style={{ color: theme.mutedTextColor }}>
                            {review.rating}/5
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed" style={{ color: theme.textColor }}>
                          &ldquo;{review.reviewText}&rdquo;
                        </p>
                      </div>

                      <div className="border-t border-black/10 pt-3 text-xs flex items-center justify-between gap-3 tabular-nums" style={{ color: theme.mutedTextColor }}>
                        <div className="min-w-0">
                          <span className="font-semibold" style={{ color: theme.primaryColor }}>
                            {review.guestName}
                          </span>
                          {review.stayUnitLabel && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{review.stayUnitLabel}</span>
                            </>
                          )}
                        </div>
                        {review.reviewDate && (
                          <span className="shrink-0 whitespace-nowrap text-right">
                            {review.reviewDate}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        );

      case 'faqs':
        if (publishedFaqs.length === 0) return null;
        return (
          <section
            key="faqs"
            style={{
              backgroundColor: theme.backgroundColor,
              paddingTop: 'var(--per-section-py)',
              paddingBottom: 'var(--per-section-py)',
            }}
            className="border-t border-black/10"
          >
            <div className="mx-auto max-w-4xl px-6 space-y-6">
              <div className="space-y-1.5 text-center">
                <p className="text-xs font-medium tracking-wide" style={{ color: theme.accentColor }}>
                  Guest Answers
                </p>
                <h2
                  className="text-3xl sm:text-4xl"
                  style={{
                    fontFamily: 'var(--per-font-display)',
                    fontWeight: Number(theme.headingWeight),
                    color: theme.primaryColor,
                  }}
                >
                  Frequently Asked Questions
                </h2>
              </div>

              <div className="space-y-3">
                {publishedFaqs.map((faq) => {
                  const isOpen = openFaqId === faq.id;
                  return (
                    <div key={faq.id} style={cardSurfaceStyle} className="overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold"
                        style={{ color: theme.primaryColor }}
                      >
                        <span>{faq.question}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div
                          className="border-t border-black/10 px-5 py-3.5 text-sm leading-relaxed"
                          style={{ color: theme.mutedTextColor }}
                        >
                          {faq.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );

      case 'custom_sections':
        if (publishedCustomSections.length === 0) return null;
        return (
          <section
            key="custom_sections"
            style={{
              backgroundColor: theme.surfaceColor,
              paddingTop: 'var(--per-section-py)',
              paddingBottom: 'var(--per-section-py)',
            }}
            className="border-t border-black/10"
          >
            <div className="mx-auto max-w-7xl px-6 space-y-8">
              {publishedCustomSections.map((sec) => (
                <div key={sec.id} style={cardSurfaceStyle} className="p-8 space-y-3">
                  {sec.kicker && (
                    <p className="text-xs font-medium tracking-wide" style={{ color: theme.accentColor }}>
                      {sec.kicker}
                    </p>
                  )}
                  <h2
                    className="text-2xl sm:text-3xl"
                    style={{
                      fontFamily: 'var(--per-font-display)',
                      fontWeight: Number(theme.headingWeight),
                      color: theme.primaryColor,
                    }}
                  >
                    {sec.heading}
                  </h2>
                  <p className="max-w-3xl text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
                    {sec.body}
                  </p>
                  {sec.ctaLabel && (
                    <button
                      type="button"
                      onClick={() => onNavigate(sec.ctaPath || '/online-booking')}
                      style={primaryButtonStyle}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium hover:opacity-90"
                    >
                      <span>{sec.ctaLabel}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
    }
  };

  return <div>{sectionOrder.map((key) => renderSection(key))}</div>;
};
