import React from 'react';
import { Calendar, Tag } from 'lucide-react';
import type { PropertyRecord, SeasonalOfferRecord } from '../../../../shared/types';
import { isOfferCurrentlyActive } from '../../../../shared/utilities/offers';
import { formatPkr } from '../../../../shared/utilities/pricing';

interface SpecialOffersPageProps {
  offers: SeasonalOfferRecord[];
  properties: PropertyRecord[];
  onBookOffer: (propertyId: number, offerId: number) => void;
  onNavigate: (path: string) => void;
}

export function isSafeOfferImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

export const SpecialOffersPage: React.FC<SpecialOffersPageProps> = ({
  offers,
  properties,
  onBookOffer,
  onNavigate,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const activeOffers = offers.filter((offer) => isOfferCurrentlyActive(offer, todayIso));
  const activeProperties = properties.filter((p) => p.isActive);

  return (
    <div className="mx-auto max-w-7xl px-6 py-12 space-y-10">
      <div className="flex flex-col gap-3 border-b border-[#E5E0D5] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-[#B6862C]">
            Verified Residency Promotions
          </p>
          <h1
            className="text-4xl font-semibold text-[#14171F]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Seasonal &amp; Limited-Time Offers
          </h1>
          <p className="max-w-2xl text-sm text-[#525866]">
            Published offers automatically validate property eligibility and stay dates at booking
            checkout. Expired or unpublished promotions are automatically removed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/apartments')}
          className="self-start rounded-lg border border-[#D4C5A3] bg-white px-4 py-2 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
        >
          Browse Standard Rates
        </button>
      </div>

      {activeOffers.length === 0 ? (
        <div className="rounded-xl border border-[#E5E0D5] bg-white p-12 text-center space-y-3">
          <Tag className="mx-auto h-7 w-7 text-[#B6862C]" />
          <h2
            className="text-2xl font-semibold text-[#14171F]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            No Active Seasonal Offers Right Now
          </h2>
          <p className="mx-auto max-w-md text-sm text-[#525866]">
            Management has not published any active limited-time promotions for today&apos;s dates.
            All apartments and private rooms remain available at transparent standard rates.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/online-booking')}
              className="rounded-lg bg-[#14171F] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#282E3D]"
            >
              Proceed to Standard Booking
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          {activeOffers.map((offer) => {
            const applicableProps = activeProperties.filter((p) =>
              offer.applicablePropertyIds.includes(p.id)
            );
            const targetPropId = applicableProps[0]?.id ?? activeProperties[0]?.id ?? 1;
            const discountSummary =
              offer.promoPricePkr !== null && offer.promoPricePkr > 0
                ? `Promotional Rate: ${formatPkr(offer.promoPricePkr)}`
                : offer.discountType === 'percentage'
                ? `${offer.discountValue}% Seasonal Discount`
                : `${formatPkr(offer.discountValue)} Fixed Discount`;

            return (
              <article
                key={offer.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#E5E0D5] bg-white"
              >
                {isSafeOfferImageUrl(offer.bannerImageUrl) && (
                  <div className="aspect-[16/7] w-full overflow-hidden bg-[#F3F1EC]">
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

                <div className="flex flex-1 flex-col justify-between p-6 space-y-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium tabular-nums">
                      <span className="text-[#7C5A18]">{discountSummary}</span>
                      <span className="inline-flex items-center gap-1 text-[#6B7280]">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>
                          {offer.startDate} to {offer.expiryDate}
                        </span>
                      </span>
                    </div>

                    <h2
                      className="text-2xl font-semibold text-[#14171F]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {offer.title}
                    </h2>

                    <p className="text-sm leading-relaxed text-[#525866]">{offer.description}</p>

                    <div className="rounded-lg border border-[#EFECE4] bg-[#FAFAF9] p-3.5 space-y-1.5 text-xs">
                      <p className="font-semibold text-[#14171F]">Eligible Properties:</p>
                      <p className="text-[#525866]">
                        {applicableProps.length > 0
                          ? applicableProps.map((p) => p.name).join(' · ')
                          : 'No active units matched'}
                      </p>
                      {offer.termsText && (
                        <p className="pt-1 text-[#6B7280]">Terms: {offer.termsText}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EFECE4]">
                    <button
                      type="button"
                      disabled={applicableProps.length === 0}
                      onClick={() => onBookOffer(targetPropId, offer.id)}
                      className="rounded-lg bg-[#14171F] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#282E3D] disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      Book Now
                    </button>
                    {applicableProps.length > 1 && (
                      <span className="text-xs text-[#6B7280]">
                        Or select a specific unit in checkout
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
