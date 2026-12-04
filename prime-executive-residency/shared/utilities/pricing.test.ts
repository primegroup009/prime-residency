import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBookingPrice, computeDurationUnits, countNights } from './pricing';
import { formatSequentialCode, isValidSequentialCode } from './idFormat';
import { validateBookingRequest, validatePasswordStrength } from '../validation/validators';
import { INITIAL_PROPERTIES } from '../data/initialInventory';

test('countNights computes exact night count for ISO dates', () => {
  assert.equal(countNights('2026-12-10', '2026-12-15'), 5);
  assert.equal(countNights('2026-12-10', '2026-12-10'), 0);
});

test('computeDurationUnits handles daily, weekly, and monthly billing units', () => {
  assert.equal(computeDurationUnits('daily', 4), 4);
  assert.equal(computeDurationUnits('weekly', 7), 1);
  assert.equal(computeDurationUnits('weekly', 10), 2);
  assert.equal(computeDurationUnits('monthly', 30), 1);
});

test('furnished apartment daily booking computes per-unit total plus security liability', () => {
  const apt1 = INITIAL_PROPERTIES.find((p) => p.slug === 'apartment-1')!;
  const breakdown = calculateBookingPrice({
    property: apt1,
    durationType: 'daily',
    checkInDate: '2026-12-10',
    checkOutDate: '2026-12-13',
    occupants: 2,
    discountPkr: 1000,
    advancePaidPkr: 5000,
  });

  assert.equal(breakdown.unitsCount, 3);
  assert.equal(breakdown.baseRentPkr, 15000);
  assert.equal(breakdown.netRentPkr, 14000);
  assert.equal(breakdown.securityDepositPkr, 15000);
  assert.equal(breakdown.totalPayablePkr, 29000);
  assert.equal(breakdown.outstandingBalancePkr, 24000);
});

test('shared female apartment monthly booking scales per person', () => {
  const apt4 = INITIAL_PROPERTIES.find((p) => p.slug === 'apartment-4')!;
  const breakdown = calculateBookingPrice({
    property: apt4,
    durationType: 'monthly',
    checkInDate: '2026-12-01',
    checkOutDate: '2026-12-31',
    occupants: 2,
  });

  assert.equal(breakdown.unitRatePkr, 15000);
  assert.equal(breakdown.baseRentPkr, 30000);
  assert.equal(breakdown.securityDepositPkr, 30000);
  assert.equal(breakdown.totalPayablePkr, 60000);
});

test('sequential ID formatters match PER-CUS, PER-BKG, and PER-SEC requirements', () => {
  const cus = formatSequentialCode('PER-CUS', 2026, 1);
  const bkg = formatSequentialCode('PER-BKG', 2026, 42);
  const sec = formatSequentialCode('PER-SEC', 2026, 108);

  assert.equal(cus, 'PER-CUS-2026-00001');
  assert.equal(bkg, 'PER-BKG-2026-00042');
  assert.equal(sec, 'PER-SEC-2026-00108');
  assert.equal(isValidSequentialCode(cus, 'PER-CUS'), true);
  assert.equal(isValidSequentialCode('INVALID-01', 'PER-BKG'), false);
});

test('booking validator enforces gender wing policy and duration bounds', () => {
  const apt4 = INITIAL_PROPERTIES.find((p) => p.slug === 'apartment-4')!;
  const result = validateBookingRequest(
    {
      propertyId: apt4.id,
      durationType: 'monthly',
      checkInDate: '2026-12-01',
      checkOutDate: '2026-12-31',
      occupants: 1,
      fullName: 'Test Resident',
      phone: '+923001234567',
      gender: 'male',
    },
    apt4
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.gender);
});

test('password policy enforces 12+ chars with mixed case and digits', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('PrimeResidency2026').valid, true);
});
