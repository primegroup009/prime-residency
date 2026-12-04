import type { SeasonalOfferRecord } from '../types';

export function isOfferCurrentlyActive(
  offer: SeasonalOfferRecord,
  referenceDateIso: string
): boolean {
  if (!offer.isEnabled || !offer.isPublished) return false;
  if (!offer.startDate || !offer.expiryDate) return false;
  return referenceDateIso >= offer.startDate && referenceDateIso <= offer.expiryDate;
}

export function isOfferEligibleForBooking(
  offer: SeasonalOfferRecord,
  propertyId: number,
  checkInDate: string,
  todayIso: string
): boolean {
  if (!offer.isEnabled || !offer.isPublished) return false;
  if (offer.expiryDate < todayIso) return false;
  if (!offer.applicablePropertyIds.includes(propertyId)) return false;
  return checkInDate >= offer.startDate && checkInDate <= offer.expiryDate;
}

export function computeOfferDiscountPkr(
  offer: SeasonalOfferRecord,
  baseRentPkr: number
): number {
  if (baseRentPkr <= 0) return 0;

  if (offer.promoPricePkr !== null && offer.promoPricePkr > 0 && offer.promoPricePkr < baseRentPkr) {
    return Math.round(baseRentPkr - offer.promoPricePkr);
  }

  if (offer.discountType === 'percentage') {
    const clampedPct = Math.max(0, Math.min(100, offer.discountValue));
    return Math.round(baseRentPkr * (clampedPct / 100));
  }

  return Math.round(Math.min(baseRentPkr, Math.max(0, offer.discountValue)));
}

export function resolveBestQualifyingOffer(params: {
  offers: SeasonalOfferRecord[];
  propertyId: number;
  checkInDate: string;
  baseRentPkr: number;
  todayIso: string;
  requestedOfferId?: number | null;
}): { offer: SeasonalOfferRecord; discountPkr: number } | null {
  const { offers, propertyId, checkInDate, baseRentPkr, todayIso, requestedOfferId } = params;

  const eligible = offers.filter((offer) => {
    if (requestedOfferId !== undefined && requestedOfferId !== null && offer.id !== requestedOfferId) {
      return false;
    }
    return isOfferEligibleForBooking(offer, propertyId, checkInDate, todayIso);
  });

  let best: { offer: SeasonalOfferRecord; discountPkr: number } | null = null;
  for (const offer of eligible) {
    const discountPkr = computeOfferDiscountPkr(offer, baseRentPkr);
    if (discountPkr > 0 && (!best || discountPkr > best.discountPkr)) {
      best = { offer, discountPkr };
    }
  }

  return best;
}
