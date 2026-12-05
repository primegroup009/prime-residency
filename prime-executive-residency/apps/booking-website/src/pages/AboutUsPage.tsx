import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Lock,
  PhoneCall,
  Shield,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react';
import type { CmsFacilityItem, CmsSiteConfig } from '../../../../shared/types';

interface AboutUsPageProps {
  cmsConfig: CmsSiteConfig;
  onNavigate: (path: string) => void;
}

const FACILITY_ICONS: Record<CmsFacilityItem['iconKey'], React.ComponentType<{ className?: string }>> = {
  power: Zap,
  wifi: Wifi,
  security: Lock,
  accounting: Shield,
  housekeeping: Sparkles,
  study: BookOpen,
};

export const AboutUsPage: React.FC<AboutUsPageProps> = ({ cmsConfig, onNavigate }) => {
  const { aboutContent } = cmsConfig;

  return (
    <div className="bg-[#FAFAF9]">
      {/* 1. Introduction & Official Brand Identity */}
      <section className="border-b border-[#E5E0D5] bg-white">
        <div className="mx-auto max-w-7xl px-6 py-14 lg:py-18">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <p className="text-xs font-medium tracking-wide text-[#B6862C]">
                {aboutContent.heroKicker}
              </p>
              <h1
                className="text-3xl font-semibold leading-tight text-[#14171F] sm:text-5xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {aboutContent.heroTitle}
              </h1>
              <p className="max-w-3xl text-base leading-relaxed text-[#374151]">
                {aboutContent.introParagraph}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E0D5] bg-[#FAFAF9] p-6 lg:col-span-4 flex flex-col items-center text-center space-y-3">
              <img
                src={cmsConfig.officialLogoPath}
                alt="Prime Executive Residency Official Logo"
                className="h-24 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
              <div>
                <p
                  className="text-base font-bold tracking-wide text-[#14171F]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {cmsConfig.siteName}
                </p>
                <p className="text-xs font-medium text-[#7C5A18]">{cmsConfig.tagline}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2, 3, 4. Company Overview, Hospitality Approach & Comfort Commitment */}
      <section className="mx-auto max-w-7xl px-6 py-14">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <article className="rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-3">
            <p className="text-xs font-medium text-[#B6862C]">01 · Company Overview</p>
            <h2
              className="text-2xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Disciplined Residency Governance
            </h2>
            <p className="text-sm leading-relaxed text-[#525866]">{aboutContent.companyOverview}</p>
          </article>

          <article className="rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-3">
            <p className="text-xs font-medium text-[#B6862C]">02 · Hospitality Approach</p>
            <h2
              className="text-2xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Thoughtful Daily &amp; Long-Stay Care
            </h2>
            <p className="text-sm leading-relaxed text-[#525866]">
              {aboutContent.hospitalityApproach}
            </p>
          </article>

          <article className="rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-3">
            <p className="text-xs font-medium text-[#B6862C]">03 · Guest Comfort</p>
            <h2
              className="text-2xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {cmsConfig.tagline}
            </h2>
            <p className="text-sm leading-relaxed text-[#525866]">
              {aboutContent.comfortCommitment}
            </p>
          </article>
        </div>
      </section>

      {/* 5. Why Choose Prime Executive Residency */}
      <section className="border-t border-[#E5E0D5] bg-[#F3F1EC]">
        <div className="mx-auto max-w-7xl px-6 py-14 space-y-8">
          <div className="space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-[#B6862C]">Key Advantages</p>
            <h2
              className="text-3xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Why Choose Prime Executive Residency
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {aboutContent.whyChoosePoints.map((point) => (
              <div
                key={point.title}
                className="flex items-start gap-4 rounded-xl border border-[#E5E0D5] bg-white p-6"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#B6862C]" />
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-[#14171F]">{point.title}</h3>
                  <p className="text-sm leading-relaxed text-[#525866]">{point.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Property & Accommodation Overview */}
      <section className="border-t border-[#E5E0D5] bg-white">
        <div className="mx-auto max-w-7xl px-6 py-14">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <p className="text-xs font-medium tracking-wide text-[#B6862C]">
                Property Portfolio
              </p>
              <h2
                className="text-3xl font-semibold text-[#14171F]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Apartments, Segregated Wings &amp; Attached-Bath Suites
              </h2>
              <p className="text-sm leading-relaxed text-[#525866]">
                {aboutContent.propertyOverviewText}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/apartments')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#14171F] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#282E3D]"
                >
                  <Building2 className="h-4 w-4" />
                  <span>Browse Apartments (1–11)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/rooms')}
                  className="rounded-lg border border-[#D4C5A3] bg-white px-4 py-2.5 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
                >
                  View Single Rooms (804 &amp; 999)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 lg:col-span-5 tabular-nums">
              {[
                { label: 'Furnished Apartments', value: 'Units 1–3', sub: 'From PKR 5,000/day' },
                { label: 'Female Residency Wing', value: 'Units 4–6', sub: 'From PKR 15,000/mo' },
                { label: 'Male Residency Wing', value: 'Units 7–11', sub: 'From PKR 16,500/mo' },
                { label: 'Single Private Rooms', value: '804 & 999', sub: 'PKR 4,000–6,000/day' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-[#E5E0D5] bg-[#FAFAF9] p-4 space-y-1"
                >
                  <p className="text-xs text-[#6B7280]">{item.label}</p>
                  <p className="font-mono text-lg font-semibold text-[#14171F]">{item.value}</p>
                  <p className="text-xs font-medium text-[#7C5A18]">{item.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 7. Merged Facilities & Amenities (CMS-Managed) */}
      <section className="border-t border-[#E5E0D5] bg-[#FAFAF9]">
        <div className="mx-auto max-w-7xl px-6 py-16 space-y-10">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-[#B6862C]">
                Residency Infrastructure
              </p>
              <h2
                className="text-3xl font-semibold text-[#14171F] sm:text-4xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Facilities &amp; Resident Amenities
              </h2>
              <p className="text-sm leading-relaxed text-[#525866]">
                {aboutContent.facilitiesLead}
              </p>
            </div>
            {aboutContent.facilitiesImage && (
              <div className="overflow-hidden rounded-xl border border-[#E5E0D5] bg-white lg:col-span-6">
                <img
                  src={aboutContent.facilitiesImage}
                  alt="Prime Executive Residency reception and facilities lounge"
                  className="aspect-[16/9] w-full object-cover"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {aboutContent.facilities.map((facility) => {
              const Icon = FACILITY_ICONS[facility.iconKey] ?? Shield;
              return (
                <article
                  key={facility.id}
                  className="rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-3"
                >
                  <Icon className="h-6 w-6 text-[#B6862C]" />
                  <h3 className="text-lg font-semibold text-[#14171F]">{facility.title}</h3>
                  <p className="text-sm leading-relaxed text-[#525866]">
                    {facility.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Guest Experience & Service Standards */}
      <section className="border-t border-[#E5E0D5] bg-white">
        <div className="mx-auto max-w-7xl px-6 py-14">
          <div className="rounded-xl border border-[#E5E0D5] bg-[#F3F1EC] p-8 md:p-10 space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#B6862C]">
              Guest Experience &amp; Service Standards
            </p>
            <h2
              className="text-3xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Accountable Check-In, Support &amp; Refund Standards
            </h2>
            <p className="max-w-4xl text-sm leading-relaxed text-[#374151]">
              {aboutContent.serviceStandards}
            </p>
          </div>
        </div>
      </section>

      {/* 9. Contact & Booking Call to Action */}
      <section className="border-t border-[#E5E0D5] bg-[#14171F] text-white">
        <div className="mx-auto max-w-7xl px-6 py-14 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium tracking-wide text-[#E6C578]">
              {cmsConfig.siteName} · {cmsConfig.tagline}
            </p>
            <h2
              className="text-3xl font-semibold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {aboutContent.ctaHeading}
            </h2>
            <p className="text-sm text-[#D8DCE3]">{aboutContent.ctaDescription}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/online-booking')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#B6862C] px-5 py-3 text-sm font-semibold text-white hover:bg-[#9E7322]"
            >
              <span>Book Online Now</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact-us')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-5 py-3 text-sm font-medium text-white hover:bg-white/20"
            >
              <PhoneCall className="h-4 w-4" />
              <span>Contact Desk</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
