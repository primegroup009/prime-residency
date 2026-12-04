import type { BookingPriceBreakdown, PropertyRecord, StayDuration } from '../types';

export function countNights(checkInDate: string, checkOutDate: string): number {
  const start = new Date(`${checkInDate}T00:00:00Z`);
  const end = new Date(`${checkOutDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 0;
  }
  const diffMs = end.getTime() - start.getTime();
  return Math.max(0, Math.round(diffMs / (1000 * 60 * 60 * 24)));
}

export function computeDurationUnits(durationType: StayDuration, nights: number): number {
  if (nights <= 0) return 0;
  if (durationType === 'daily') return nights;
  if (durationType === 'weekly') return Math.max(1, Math.ceil(nights / 7));
  return Math.max(1, Math.ceil(nights / 30));
}

export function getUnitRatePkr(property: PropertyRecord, durationType: StayDuration): number {
  if (durationType === 'daily') {
    return property.minDailyRatePkr ?? 5000;
  }
  if (durationType === 'weekly') {
    if (property.defaultWeeklyRatePkr !== null) {
      return property.defaultWeeklyRatePkr;
    }
    return (property.minDailyRatePkr ?? 5000) * 6;
  }
  if (property.minMonthlyRatePkr !== null) {
    return property.minMonthlyRatePkr;
  }
  return (property.minDailyRatePkr ?? 5000) * 26;
}

export function calculateBookingPrice(params: {
  property: PropertyRecord;
  durationType: StayDuration;
  checkInDate: string;
  checkOutDate: string;
  occupants: number;
  discountPkr?: number;
  appliedOfferId?: number | null;
  appliedOfferTitle?: string | null;
  advancePaidPkr?: number;
}): BookingPriceBreakdown {
  const {
    property,
    durationType,
    checkInDate,
    checkOutDate,
    occupants,
    discountPkr = 0,
    appliedOfferId = null,
    appliedOfferTitle = null,
    advancePaidPkr = 0,
  } = params;

  const nights = countNights(checkInDate, checkOutDate);
  const unitsCount = computeDurationUnits(durationType, nights);
  const safeOccupants = Math.max(1, Math.min(occupants, property.maxOccupants));
  const unitRatePkr = getUnitRatePkr(property, durationType);

  const multiplier = property.pricingModel === 'per_person' ? safeOccupants : 1;
  const baseRentPkr = unitsCount * unitRatePkr * multiplier;
  const safeDiscount = Math.max(0, Math.min(discountPkr, baseRentPkr));
  const netRentPkr = baseRentPkr - safeDiscount;
  const securityDepositPkr =
    property.pricingModel === 'per_person'
      ? property.securityDepositPkr * safeOccupants
      : property.securityDepositPkr;

  const totalPayablePkr = netRentPkr + securityDepositPkr;
  const safeAdvance = Math.max(0, Math.min(advancePaidPkr, totalPayablePkr));
  const outstandingBalancePkr = Math.max(0, totalPayablePkr - safeAdvance);

  return {
    durationType,
    unitsCount,
    occupants: safeOccupants,
    unitRatePkr,
    baseRentPkr,
    discountPkr: safeDiscount,
    appliedOfferId,
    appliedOfferTitle,
    netRentPkr,
    securityDepositPkr,
    totalPayablePkr,
    advancePaidPkr: safeAdvance,
    outstandingBalancePkr,
  };
}

export function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString('en-US')}`;
}
