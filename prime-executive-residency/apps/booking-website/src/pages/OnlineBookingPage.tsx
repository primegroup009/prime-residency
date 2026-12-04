import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Printer, Tag } from 'lucide-react';
import type {
  BookingRecord,
  PropertyRecord,
  PublicBookingRequestPayload,
  StayDuration,
} from '../../../../shared/types';
import { resolveBestQualifyingOffer } from '../../../../shared/utilities/offers';
import {
  calculateBookingPrice,
  computeDurationUnits,
  countNights,
  formatPkr,
  getUnitRatePkr,
} from '../../../../shared/utilities/pricing';
import type { ResidencyEcosystemState } from '../../../../shared/services/residencyStore';
import { checkAvailability } from '../../../../shared/services/residencyStore';

interface OnlineBookingPageProps {
  properties: PropertyRecord[];
  ecosystemState: ResidencyEcosystemState;
  initialSelection?: {
    propertyId?: number;
    offerId?: number;
    checkInDate?: string;
    checkOutDate?: string;
    durationType?: StayDuration;
    occupants?: number;
  };
  confirmedBooking: BookingRecord | null;
  onSubmitBooking: (
    payload: PublicBookingRequestPayload
  ) => { ok: true; booking: BookingRecord } | { ok: false; errors: Record<string, string> };
  onNavigate: (path: string) => void;
}

export const OnlineBookingPage: React.FC<OnlineBookingPageProps> = ({
  properties,
  ecosystemState,
  initialSelection,
  confirmedBooking,
  onSubmitBooking,
  onNavigate,
}) => {
  const activeProperties = properties.filter((p) => p.isActive);
  const [propertyId, setPropertyId] = useState<number>(
    initialSelection?.propertyId ?? activeProperties[0]?.id ?? 1
  );
  const [selectedOfferId, setSelectedOfferId] = useState<number | null>(
    initialSelection?.offerId ?? null
  );
  const selectedProperty =
    activeProperties.find((p) => p.id === propertyId) ?? activeProperties[0];

  const [durationType, setDurationType] = useState<StayDuration>(
    initialSelection?.durationType &&
      selectedProperty?.supportedDurations.includes(initialSelection.durationType)
      ? initialSelection.durationType
      : selectedProperty?.supportedDurations[0] ?? 'daily'
  );
  const [checkInDate, setCheckInDate] = useState(
    initialSelection?.checkInDate ?? '2026-12-22'
  );
  const [checkOutDate, setCheckOutDate] = useState(
    initialSelection?.checkOutDate ?? '2026-12-25'
  );
  const [occupants, setOccupants] = useState(initialSelection?.occupants ?? 1);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cnicOrPassport, setCnicOrPassport] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'unspecified'>(
    selectedProperty?.genderPolicy === 'female'
      ? 'female'
      : selectedProperty?.genderPolicy === 'male'
      ? 'male'
      : 'unspecified'
  );
  const [advanceAmountPkr, setAdvanceAmountPkr] = useState<number>(0);
  const [receiptReference, setReceiptReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialSelection?.propertyId) {
      setPropertyId(initialSelection.propertyId);
    }
    if (initialSelection?.offerId !== undefined) {
      setSelectedOfferId(initialSelection.offerId ?? null);
    }
  }, [initialSelection?.propertyId, initialSelection?.offerId]);

  const availability = useMemo(() => {
    if (!selectedProperty) {
      return { available: false, remainingCapacity: 0, reason: 'No property selected.' };
    }
    return checkAvailability(ecosystemState, selectedProperty.id, checkInDate, checkOutDate, occupants);
  }, [ecosystemState, selectedProperty, checkInDate, checkOutDate, occupants]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const qualifyingOffer = useMemo(() => {
    if (!selectedProperty) return null;
    const nights = countNights(checkInDate, checkOutDate);
    const units = computeDurationUnits(durationType, nights);
    const safeOccupants = Math.max(1, Math.min(occupants, selectedProperty.maxOccupants));
    const preDiscountBaseRent =
      units *
      getUnitRatePkr(selectedProperty, durationType) *
      (selectedProperty.pricingModel === 'per_person' ? safeOccupants : 1);

    return resolveBestQualifyingOffer({
      offers: ecosystemState.seasonalOffers,
      propertyId: selectedProperty.id,
      checkInDate,
      baseRentPkr: preDiscountBaseRent,
      todayIso,
      requestedOfferId: selectedOfferId,
    });
  }, [
    selectedProperty,
    checkInDate,
    checkOutDate,
    durationType,
    occupants,
    ecosystemState.seasonalOffers,
    todayIso,
    selectedOfferId,
  ]);

  const breakdown = useMemo(() => {
    if (!selectedProperty) return null;
    return calculateBookingPrice({
      property: selectedProperty,
      durationType,
      checkInDate,
      checkOutDate,
      occupants,
      discountPkr: qualifyingOffer?.discountPkr ?? 0,
      appliedOfferId: qualifyingOffer?.offer.id ?? null,
      appliedOfferTitle: qualifyingOffer?.offer.title ?? null,
      advancePaidPkr: advanceAmountPkr,
    });
  }, [selectedProperty, durationType, checkInDate, checkOutDate, occupants, qualifyingOffer, advanceAmountPkr]);

  const handlePropertyChange = (nextId: number) => {
    setPropertyId(nextId);
    const prop = activeProperties.find((p) => p.id === nextId);
    if (prop) {
      if (!prop.supportedDurations.includes(durationType)) {
        setDurationType(prop.supportedDurations[0]);
      }
      if (prop.genderPolicy === 'female') setGender('female');
      if (prop.genderPolicy === 'male') setGender('male');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSubmitBooking({
      propertyId,
      durationType,
      checkInDate,
      checkOutDate,
      occupants,
      fullName,
      phone,
      email,
      cnicOrPassport,
      gender,
      requestedOfferId: qualifyingOffer?.offer.id ?? null,
      advanceAmountPkr,
      receiptReference,
      notes,
    });
    if (!res.ok) {
      setErrors(res.errors);
    } else {
      setErrors({});
    }
  };

  if (confirmedBooking) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-14">
        <div className="rounded-xl border border-[#E5E0D5] bg-white p-8 space-y-6">
          <div className="flex items-start gap-4 border-b border-[#EFECE4] pb-6">
            <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <p className="text-xs font-medium text-emerald-700">
                {confirmedBooking.status === 'confirmed'
                  ? 'Instant Reservation Confirmed'
                  : 'Booking Request Submitted for Management Review'}
              </p>
              <h1
                className="text-3xl font-semibold text-[#14171F]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Reservation Summary
              </h1>
              <p className="text-sm text-[#525866]">
                Sequential reference identifiers have been generated by the booking ledger.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-lg border border-[#EFECE4] bg-[#FAFAF9] p-4 font-mono text-sm tabular-nums">
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Booking ID</span>
              <span className="font-semibold text-[#14171F]">{confirmedBooking.bookingCode}</span>
            </div>
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Customer ID</span>
              <span className="font-semibold text-[#14171F]">{confirmedBooking.customerCode}</span>
            </div>
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Security Deposit ID</span>
              <span className="font-semibold text-[#14171F]">
                {confirmedBooking.securityCode ?? 'N/A'}
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 tabular-nums">
            <div>
              <dt className="text-xs text-[#6B7280]">Property</dt>
              <dd className="font-medium text-[#14171F]">{confirmedBooking.propertyName}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Primary Guest</dt>
              <dd className="font-medium text-[#14171F]">
                {confirmedBooking.customerName} ({confirmedBooking.customerPhone})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Stay Dates</dt>
              <dd className="font-medium text-[#14171F]">
                {confirmedBooking.checkInDate} to {confirmedBooking.checkOutDate} (
                {confirmedBooking.occupants} occupant(s))
              </dd>
            </div>
            {confirmedBooking.pricing.discountPkr > 0 && (
              <div>
                <dt className="text-xs text-[#6B7280]">Applied Seasonal Offer</dt>
                <dd className="font-medium text-emerald-800">
                  {confirmedBooking.pricing.appliedOfferTitle ?? 'Seasonal Offer'} (-
                  {formatPkr(confirmedBooking.pricing.discountPkr)})
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-[#6B7280]">Total Payable (incl. Security Liability)</dt>
              <dd className="font-mono font-semibold text-[#14171F]">
                {formatPkr(confirmedBooking.pricing.totalPayablePkr)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Advance Declared</dt>
              <dd className="font-mono font-medium text-[#14171F]">
                {formatPkr(confirmedBooking.pricing.advancePaidPkr)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Outstanding Balance</dt>
              <dd className="font-mono font-semibold text-[#B6862C]">
                {formatPkr(confirmedBooking.pricing.outstandingBalancePkr)}
              </dd>
            </div>
          </dl>

          <div className="rounded-lg border border-[#EFECE4] bg-[#FAFAF9] p-4 text-xs text-[#525866]">
            Questions or arrival coordination? Call Reservations Desk at{' '}
            <a
              href={`tel:${ecosystemState.cmsConfig.contactPhone}`}
              className="font-semibold text-[#14171F] underline"
            >
              {ecosystemState.cmsConfig.contactPhone}
            </a>{' '}
            or email{' '}
            <a
              href={`mailto:${ecosystemState.cmsConfig.contactEmail}`}
              className="font-semibold text-[#14171F] underline"
            >
              {ecosystemState.cmsConfig.contactEmail}
            </a>
            .
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EFECE4] pt-6">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4C5A3] bg-white px-4 py-2 text-sm font-medium text-[#14171F] hover:bg-[#F3F1EC]"
            >
              <Printer className="h-4 w-4" />
              <span>Print Receipt</span>
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="rounded-lg bg-[#14171F] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#282E3D]"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <div className="mb-8 space-y-2">
        <p className="text-xs font-medium text-[#B6862C]">Online Reservation Intake</p>
        <h1
          className="text-3xl font-semibold text-[#14171F] sm:text-4xl"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Book Your Residence
        </h1>
        <p className="max-w-2xl text-sm text-[#525866]">
          Guest bookings do not require creating an account. Instant-enabled units confirm upon
          availability validation; approval-required units route directly to management.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="space-y-6 rounded-xl border border-[#E5E0D5] bg-white p-6 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bkg-property" className="block text-xs font-medium text-[#525866] mb-1.5">
                Select Property
              </label>
              <select
                id="bkg-property"
                value={propertyId}
                onChange={(e) => handlePropertyChange(Number(e.target.value))}
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm"
              >
                {activeProperties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.bookingMode === 'instant' ? 'Instant' : 'Approval'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bkg-duration" className="block text-xs font-medium text-[#525866] mb-1.5">
                Stay Plan
              </label>
              <select
                id="bkg-duration"
                value={durationType}
                onChange={(e) => setDurationType(e.target.value as StayDuration)}
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm capitalize"
              >
                {selectedProperty?.supportedDurations.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              {errors.durationType && <p className="mt-1 text-xs text-red-700">{errors.durationType}</p>}
            </div>

            <div>
              <label htmlFor="bkg-checkin" className="block text-xs font-medium text-[#525866] mb-1.5">
                Check-in Date
              </label>
              <input
                id="bkg-checkin"
                type="date"
                value={checkInDate}
                onChange={(e) => setCheckInDate(e.target.value)}
                required
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
              {errors.checkInDate && <p className="mt-1 text-xs text-red-700">{errors.checkInDate}</p>}
            </div>

            <div>
              <label htmlFor="bkg-checkout" className="block text-xs font-medium text-[#525866] mb-1.5">
                Check-out Date
              </label>
              <input
                id="bkg-checkout"
                type="date"
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                required
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
              {errors.checkOutDate && <p className="mt-1 text-xs text-red-700">{errors.checkOutDate}</p>}
            </div>

            <div>
              <label htmlFor="bkg-occupants" className="block text-xs font-medium text-[#525866] mb-1.5">
                Occupants
              </label>
              <input
                id="bkg-occupants"
                type="number"
                min={1}
                max={selectedProperty?.maxOccupants ?? 8}
                value={occupants}
                onChange={(e) => setOccupants(Math.max(1, Number(e.target.value)))}
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
              {errors.occupants && <p className="mt-1 text-xs text-red-700">{errors.occupants}</p>}
            </div>

            <div>
              <label htmlFor="bkg-gender" className="block text-xs font-medium text-[#525866] mb-1.5">
                Guest Gender Policy Alignment
              </label>
              <select
                id="bkg-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'unspecified')}
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="unspecified">Family / Mixed Group</option>
              </select>
              {errors.gender && <p className="mt-1 text-xs text-red-700">{errors.gender}</p>}
            </div>
          </div>

          <hr className="border-[#EFECE4]" />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bkg-fullname" className="block text-xs font-medium text-[#525866] mb-1.5">
                Primary Guest Full Name *
              </label>
              <input
                id="bkg-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Ayesha Siddiqui"
                required
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm"
              />
              {errors.fullName && <p className="mt-1 text-xs text-red-700">{errors.fullName}</p>}
            </div>

            <div>
              <label htmlFor="bkg-phone" className="block text-xs font-medium text-[#525866] mb-1.5">
                Contact Phone / WhatsApp *
              </label>
              <input
                id="bkg-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92 300 1234567"
                required
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
              {errors.phone && <p className="mt-1 text-xs text-red-700">{errors.phone}</p>}
            </div>

            <div>
              <label htmlFor="bkg-email" className="block text-xs font-medium text-[#525866] mb-1.5">
                Email Address (Optional)
              </label>
              <input
                id="bkg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guest@example.com"
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm"
              />
              {errors.email && <p className="mt-1 text-xs text-red-700">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="bkg-cnic" className="block text-xs font-medium text-[#525866] mb-1.5">
                CNIC or Passport Number
              </label>
              <input
                id="bkg-cnic"
                type="text"
                value={cnicOrPassport}
                onChange={(e) => setCnicOrPassport(e.target.value)}
                placeholder="61101-1234567-1"
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="bkg-advance" className="block text-xs font-medium text-[#525866] mb-1.5">
                Advance Payment Amount (PKR)
              </label>
              <input
                id="bkg-advance"
                type="number"
                min={0}
                value={advanceAmountPkr}
                onChange={(e) => setAdvanceAmountPkr(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="bkg-receipt" className="block text-xs font-medium text-[#525866] mb-1.5">
                Bank Transfer / Receipt Reference
              </label>
              <input
                id="bkg-receipt"
                type="text"
                value={receiptReference}
                onChange={(e) => setReceiptReference(e.target.value)}
                placeholder="e.g., MZN-994210"
                className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bkg-notes" className="block text-xs font-medium text-[#525866] mb-1.5">
              Arrival Notes or Special Requests
            </label>
            <textarea
              id="bkg-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!availability.available}
            className="w-full rounded-lg bg-[#14171F] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#282E3D] disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
          >
            {selectedProperty?.bookingMode === 'instant'
              ? 'Confirm Instant Reservation'
              : 'Submit Reservation Request'}
          </button>
        </form>

        <aside className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-5">
            <h2
              className="text-2xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Price &amp; Security Breakdown
            </h2>

            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                availability.available
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {availability.available
                ? `Available · ${selectedProperty?.bookingMode === 'instant' ? 'Instant Confirmation' : 'Management Approval Workflow'}`
                : availability.reason}
            </div>

            {qualifyingOffer ? (
              <div className="rounded-lg border border-[#D4C5A3] bg-[#FDFBF6] p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2 font-semibold text-[#7C5A18]">
                  <span className="inline-flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5" />
                    <span>Offer Applied: {qualifyingOffer.offer.title}</span>
                  </span>
                  {selectedOfferId !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedOfferId(null)}
                      className="text-[11px] underline hover:text-[#14171F]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <p className="text-[#525866] tabular-nums">
                  Saving {formatPkr(qualifyingOffer.discountPkr)} · Valid{' '}
                  {qualifyingOffer.offer.startDate} to {qualifyingOffer.offer.expiryDate}
                </p>
              </div>
            ) : selectedOfferId !== null ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-2">
                <span>
                  Selected offer is not eligible for this unit or check-in date. Standard pricing
                  applies.
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedOfferId(null)}
                  className="shrink-0 font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {breakdown && (
              <div className="divide-y divide-[#EFECE4] text-sm tabular-nums">
                <div className="flex justify-between py-2.5">
                  <span className="text-[#525866]">
                    Unit Rate ({breakdown.unitsCount} {durationType} unit(s))
                  </span>
                  <span className="font-mono text-[#14171F]">{formatPkr(breakdown.unitRatePkr)}</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#525866]">
                    {breakdown.discountPkr > 0
                      ? 'Original Accommodation Rent'
                      : 'Base Accommodation Rent'}
                  </span>
                  <span
                    className={`font-mono ${
                      breakdown.discountPkr > 0
                        ? 'text-[#6B7280] line-through'
                        : 'text-[#14171F]'
                    }`}
                  >
                    {formatPkr(breakdown.baseRentPkr)}
                  </span>
                </div>
                {breakdown.discountPkr > 0 && (
                  <>
                    <div className="flex justify-between py-2.5 text-emerald-800">
                      <span>Seasonal Offer Discount</span>
                      <span className="font-mono font-medium">
                        -{formatPkr(breakdown.discountPkr)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2.5 font-medium text-[#14171F]">
                      <span>Discounted Net Rent</span>
                      <span className="font-mono">{formatPkr(breakdown.netRentPkr)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between py-2.5">
                  <span className="text-[#525866]">Refundable Security Deposit (Liability)</span>
                  <span className="font-mono text-[#14171F]">
                    {formatPkr(breakdown.securityDepositPkr)}
                  </span>
                </div>
                <div className="flex justify-between py-3 font-semibold text-[#14171F]">
                  <span>Total Payable</span>
                  <span className="font-mono">{formatPkr(breakdown.totalPayablePkr)}</span>
                </div>
                <div className="flex justify-between py-2.5 text-xs text-[#525866]">
                  <span>Advance Declared</span>
                  <span className="font-mono">{formatPkr(breakdown.advancePaidPkr)}</span>
                </div>
                <div className="flex justify-between py-2.5 font-semibold text-[#B6862C]">
                  <span>Outstanding Balance</span>
                  <span className="font-mono">{formatPkr(breakdown.outstandingBalancePkr)}</span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
