import test from 'node:test';
import assert from 'node:assert/strict';
import type { SeasonalOfferRecord } from '../types';
import {
  computeOfferDiscountPkr,
  isOfferCurrentlyActive,
  isOfferEligibleForBooking,
  resolveBestQualifyingOffer,
} from './offers';

const baseOffer: SeasonalOfferRecord = {
  id: 1,
  slug: 'winter-executive-special',
  title: 'Winter Special Offer',
  description: 'Seasonal stay discount on furnished apartments.',
  bannerImageUrl: '',
  applicablePropertyIds: [1, 2],
  discountType: 'percentage',
  discountValue: 15,
  promoPricePkr: null,
  startDate: '2026-12-01',
  expiryDate: '2026-12-31',
  termsText: 'Valid for check-ins within December 2026.',
  isEnabled: true,
  isPublished: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

test('expired offers are automatically excluded from active display and booking eligibility', () => {
  const expired: SeasonalOfferRecord = { ...baseOffer, expiryDate: '2026-11-30' };
  assert.equal(isOfferCurrentlyActive(expired, '2026-12-04'), false);
  assert.equal(isOfferEligibleForBooking(expired, 1, '2026-12-10', '2026-12-04'), false);
});

test('offers do not apply before start date, after expiry date, or for non-matching properties', () => {
  assert.equal(isOfferEligibleForBooking(baseOffer, 1, '2026-11-29', '2026-12-04'), false);
  assert.equal(isOfferEligibleForBooking(baseOffer, 1, '2027-01-02', '2026-12-04'), false);
  assert.equal(isOfferEligibleForBooking(baseOffer, 12, '2026-12-15', '2026-12-04'), false);
  assert.equal(isOfferEligibleForBooking(baseOffer, 1, '2026-12-15', '2026-12-04'), true);
});

test('percentage, fixed, and promotional price override compute accurate PKR discounts', () => {
  assert.equal(computeOfferDiscountPkr(baseOffer, 20000), 3000);

  const fixedOffer: SeasonalOfferRecord = {
    ...baseOffer,
    discountType: 'fixed',
    discountValue: 2500,
  };
  assert.equal(computeOfferDiscountPkr(fixedOffer, 20000), 2500);

  const promoOffer: SeasonalOfferRecord = {
    ...baseOffer,
    promoPricePkr: 14000,
  };
  assert.equal(computeOfferDiscountPkr(promoOffer, 20000), 6000);
});

test('resolveBestQualifyingOffer respects requestedOfferId and rejects unpublished/disabled offers', () => {
  const disabled: SeasonalOfferRecord = { ...baseOffer, id: 2, isEnabled: false, discountValue: 50 };
  const result = resolveBestQualifyingOffer({
    offers: [baseOffer, disabled],
    propertyId: 1,
    checkInDate: '2026-12-15',
    baseRentPkr: 20000,
    todayIso: '2026-12-04',
  });
  assert.equal(result?.offer.id, 1);
  assert.equal(result?.discountPkr, 3000);

  const blocked = resolveBestQualifyingOffer({
    offers: [baseOffer, disabled],
    propertyId: 1,
    checkInDate: '2026-12-15',
    baseRentPkr: 20000,
    todayIso: '2026-12-04',
    requestedOfferId: 2,
  });
  assert.equal(blocked, null);
});
