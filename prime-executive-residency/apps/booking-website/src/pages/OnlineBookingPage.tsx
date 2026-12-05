import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Printer, Tag, Upload } from 'lucide-react';
import type {
  CmsSiteConfig,
  PropertyRecord,
  PublicBookingRequestPayload,
  SeasonalOfferRecord,
  StayDuration,
} from '../../../../shared/types';
import {
  apiClient,
  ApiClientError,
  type PublicBookingCreatedResult,
} from '../../../../shared/services/apiClient';
import { resolveBestQualifyingOffer } from '../../../../shared/utilities/offers';
import {
  calculateBookingPrice,
  computeDurationUnits,
  countNights,
  formatPkr,
  getUnitRatePkr,
} from '../../../../shared/utilities/pricing';

export interface ConfirmedBookingViewModel {
  result: PublicBookingCreatedResult;
  propertyName: string;
  guestName: string;
  guestPhone: string;
  checkInDate: string;
  checkOutDate: string;
  occupants: number;
  advanceDeclaredPkr: number;
  receiptFileUploaded: boolean;
  receiptUploadWarning?: string | null;
}

interface OnlineBookingPageProps {
  properties: PropertyRecord[];
  seasonalOffers: SeasonalOfferRecord[];
  cmsConfig: CmsSiteConfig;
  initialSelection?: {
    propertyId?: number;
    offerId?: number;
    checkInDate?: string;
    checkOutDate?: string;
    durationType?: StayDuration;
    occupants?: number;
  };
  confirmedBooking: ConfirmedBookingViewModel | null;
  onBookingConfirmed: (summary: ConfirmedBookingViewModel) => void;
  onNavigate: (path: string) => void;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export const OnlineBookingPage: React.FC<OnlineBookingPageProps> = ({
  properties,
  seasonalOffers,
  cmsConfig,
  initialSelection,
  confirmedBooking,
  onBookingConfirmed,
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
    initialSelection?.checkInDate ?? addDaysIso(1)
  );
  const [checkOutDate, setCheckOutDate] = useState(
    initialSelection?.checkOutDate ??
      addDaysIso(selectedProperty?.supportedDurations.includes('daily') ? 4 : 31)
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
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availNotice, setAvailNotice] = useState<string | null>(null);
  const [availability, setAvailability] = useState<{
    available: boolean;
    remainingCapacity: number;
    reason: string;
  }>({
    available: Boolean(selectedProperty?.isActive),
    remainingCapacity: selectedProperty
      ? Math.max(0, selectedProperty.maxOccupants - selectedProperty.currentOccupancy)
      : 0,
    reason: 'Checking availability...',
  });

  useEffect(() => {
    if (initialSelection?.propertyId) {
      setPropertyId(initialSelection.propertyId);
    }
    if (initialSelection?.offerId !== undefined) {
      setSelectedOfferId(initialSelection.offerId ?? null);
    }
    if (initialSelection?.checkInDate) setCheckInDate(initialSelection.checkInDate);
    if (initialSelection?.checkOutDate) setCheckOutDate(initialSelection.checkOutDate);
    if (initialSelection?.durationType) setDurationType(initialSelection.durationType);
    if (initialSelection?.occupants) setOccupants(initialSelection.occupants);
  }, [initialSelection]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedProperty) {
      setAvailability({ available: false, remainingCapacity: 0, reason: 'No property selected.' });
      return;
    }
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
      setAvailability({
        available: false,
        remainingCapacity: 0,
        reason: 'Check-out date must be after check-in date.',
      });
      setAvailNotice(null);
      return;
    }

    const fallbackCap =
      selectedProperty.pricingModel === 'per_person'
        ? Math.max(0, selectedProperty.maxOccupants - selectedProperty.currentOccupancy)
        : selectedProperty.maxOccupants;

    setCheckingAvail(true);
    setAvailNotice(null);

    apiClient
      .checkPublicAvailability({
        propertyId: selectedProperty.id,
        checkInDate,
        checkOutDate,
        occupants,
      })
      .then((res) => {
        if (!cancelled) {
          setAvailability(res);
          setCheckingAvail(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setCheckingAvail(false);
        if (err instanceof ApiClientError && !err.isNetworkError) {
          setAvailability({ available: false, remainingCapacity: 0, reason: err.message });
        } else {
          setAvailability({
            available: occupants <= fallbackCap,
            remainingCapacity: fallbackCap,
            reason:
              occupants <= fallbackCap
                ? 'Unit meets catalog capacity requirements.'
                : `Maximum available capacity is ${fallbackCap}.`,
          });
          setAvailNotice('Live backend availability check unavailable in static preview.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProperty, checkInDate, checkOutDate, occupants]);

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
      offers: seasonalOffers,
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
    seasonalOffers,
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
  }, [
    selectedProperty,
    durationType,
    checkInDate,
    checkOutDate,
    occupants,
    qualifyingOffer,
    advanceAmountPkr,
  ]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const fieldErrors: Record<string, string> = {};

    if (!selectedProperty) {
      fieldErrors.propertyId = 'Please select an active property.';
    }
    if (!selectedProperty?.supportedDurations.includes(durationType)) {
      fieldErrors.durationType = 'Selected duration is not supported for this unit.';
    }
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
      fieldErrors.checkOutDate = 'Check-out date must be after check-in date.';
    }
    if (selectedProperty?.genderPolicy === 'female' && gender === 'male') {
      fieldErrors.gender = 'This residency floor is designated strictly for female accommodation.';
    }
    if (selectedProperty?.genderPolicy === 'male' && gender === 'female') {
      fieldErrors.gender = 'This residency floor is designated strictly for male accommodation.';
    }
    if (fullName.trim().length < 2) {
      fieldErrors.fullName = 'Primary guest full name is required.';
    }
    if (!/^[+\d\s()-]{7,24}$/.test(phone.trim())) {
      fieldErrors.phone = 'Valid phone or WhatsApp number is required.';
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      fieldErrors.email = 'Please enter a valid email address.';
    }
    if (receiptFile && receiptFile.size > 5 * 1024 * 1024) {
      fieldErrors.receiptFile = 'Receipt file must be 5 MB or smaller.';
    }

    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    const payload: PublicBookingRequestPayload = {
      propertyId,
      durationType,
      checkInDate,
      checkOutDate,
      occupants,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      cnicOrPassport: cnicOrPassport.trim() || undefined,
      gender,
      requestedOfferId: qualifyingOffer?.offer.id ?? null,
      advanceAmountPkr,
      receiptReference: receiptReference.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    try {
      const created = await apiClient.submitPublicBooking(payload);
      let receiptFileUploaded = false;
      let receiptUploadWarning: string | null = null;

      if (receiptFile && created.receiptUploadToken) {
        try {
          await apiClient.uploadPublicReceipt({
            bookingCode: created.bookingCode,
            token: created.receiptUploadToken,
            file: receiptFile,
            receiptReference: receiptReference.trim() || undefined,
          });
          receiptFileUploaded = true;
        } catch (uploadErr) {
          receiptUploadWarning =
            uploadErr instanceof ApiClientError
              ? `Booking was created (${created.bookingCode}), but receipt upload failed: ${uploadErr.message}. Please send your receipt on WhatsApp ${cmsConfig.contactWhatsApp}.`
              : `Booking was created (${created.bookingCode}), but receipt upload failed. Please send your receipt on WhatsApp ${cmsConfig.contactWhatsApp}.`;
        }
      }

      onBookingConfirmed({
        result: created,
        propertyName: selectedProperty?.name ?? 'Residency Unit',
        guestName: fullName.trim(),
        guestPhone: phone.trim(),
        checkInDate,
        checkOutDate,
        occupants,
        advanceDeclaredPkr: advanceAmountPkr,
        receiptFileUploaded,
        receiptUploadWarning,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(
          err.isNetworkError
            ? `Unable to reach the reservations backend server. Please verify PHP API connectivity or contact Reservations Desk at ${cmsConfig.contactPhone}.`
            : err.message
        );
      } else {
        setSubmitError(
          `Unable to submit your reservation right now. Please call ${cmsConfig.contactPhone}.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedBooking) {
    const { result } = confirmedBooking;
    return (
      <div className="mx-auto max-w-3xl px-6 py-14">
        <div className="rounded-xl border border-[#E5E0D5] bg-white p-8 space-y-6">
          <div className="flex items-start gap-4 border-b border-[#EFECE4] pb-6">
            <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <p className="text-xs font-medium text-emerald-700">
                {result.status === 'confirmed'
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
                Sequential reference identifiers have been issued by the central MySQL ledger.
              </p>
            </div>
          </div>

          {confirmedBooking.receiptUploadWarning && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900"
            >
              {confirmedBooking.receiptUploadWarning}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-lg border border-[#EFECE4] bg-[#FAFAF9] p-4 font-mono text-sm tabular-nums">
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Booking ID</span>
              <span className="font-semibold text-[#14171F]">{result.bookingCode}</span>
            </div>
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Customer ID</span>
              <span className="font-semibold text-[#14171F]">{result.customerCode}</span>
            </div>
            <div>
              <span className="block font-sans text-xs text-[#6B7280]">Security Deposit ID</span>
              <span className="font-semibold text-[#14171F]">
                {result.securityCode ?? 'N/A'}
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
                {confirmedBooking.guestName} ({confirmedBooking.guestPhone})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Stay Dates</dt>
              <dd className="font-medium text-[#14171F]">
                {confirmedBooking.checkInDate} to {confirmedBooking.checkOutDate} (
                {confirmedBooking.occupants} occupant(s))
              </dd>
            </div>
            {result.discountPkr > 0 && (
              <div>
                <dt className="text-xs text-[#6B7280]">Applied Seasonal Offer</dt>
                <dd className="font-medium text-emerald-800">
                  {result.appliedOfferTitle ?? 'Seasonal Offer'} (-{formatPkr(result.discountPkr)})
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-[#6B7280]">Total Payable (incl. Security Liability)</dt>
              <dd className="font-mono font-semibold text-[#14171F]">
                {formatPkr(result.totalPayablePkr)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Advance Declared / Verification</dt>
              <dd className="font-mono font-medium text-[#14171F]">
                {formatPkr(confirmedBooking.advanceDeclaredPkr)}{' '}
                <span className="font-sans text-xs text-[#6B7280]">
                  (
                  {confirmedBooking.receiptFileUploaded
                    ? 'Receipt attached · Pending staff verification'
                    : 'Pending staff payment verification'}
                  )
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Unverified Payable Balance</dt>
              <dd className="font-mono font-semibold text-[#B6862C]">
                {formatPkr(result.outstandingBalancePkr)}
              </dd>
            </div>
          </dl>

          <div className="rounded-lg border border-[#EFECE4] bg-[#FAFAF9] p-4 text-xs text-[#525866]">
            Questions or arrival coordination? Call Reservations Desk at{' '}
            <a
              href={`tel:${cmsConfig.contactPhone}`}
              className="font-semibold text-[#14171F] underline"
            >
              {cmsConfig.contactPhone}
            </a>{' '}
            or email{' '}
            <a
              href={`mailto:${cmsConfig.contactEmail}`}
              className="font-semibold text-[#14171F] underline"
            >
              {cmsConfig.contactEmail}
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
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-xl border border-[#E5E0D5] bg-white p-6 lg:col-span-7"
        >
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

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
                placeholder="03077861687"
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
                Advance Transfer Amount (PKR)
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
            <label htmlFor="bkg-receipt-file" className="block text-xs font-medium text-[#525866] mb-1.5">
              Attach Payment Receipt Slip (Optional · JPG, PNG, WebP, or PDF up to 5 MB)
            </label>
            <label
              htmlFor="bkg-receipt-file"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-[#D4C5A3] bg-[#FAFAF9] px-4 py-3 text-xs text-[#525866] hover:bg-[#F3F1EC]"
            >
              <span className="inline-flex items-center gap-2">
                <Upload className="h-4 w-4 text-[#B6862C]" />
                <span>
                  {receiptFile
                    ? `${receiptFile.name} (${(receiptFile.size / 1024).toFixed(0)} KB)`
                    : 'Choose bank transfer receipt screenshot or PDF'}
                </span>
              </span>
              {receiptFile && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.preventDefault();
                    setReceiptFile(null);
                  }}
                  className="font-medium text-red-700 hover:underline"
                >
                  Remove
                </button>
              )}
              <input
                id="bkg-receipt-file"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
            {errors.receiptFile && <p className="mt-1 text-xs text-red-700">{errors.receiptFile}</p>}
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
            disabled={!availability.available || checkingAvail || submitting}
            className="w-full rounded-lg bg-[#14171F] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#282E3D] disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
          >
            {submitting
              ? 'Submitting Reservation...'
              : selectedProperty?.bookingMode === 'instant'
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
                checkingAvail
                  ? 'border-[#E5E0D5] bg-[#FAFAF9] text-[#525866]'
                  : availability.available
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {checkingAvail
                ? 'Checking real-time availability...'
                : availability.available
                ? `Available · ${
                    selectedProperty?.bookingMode === 'instant'
                      ? 'Instant Confirmation'
                      : 'Management Approval Workflow'
                  }`
                : availability.reason}
            </div>

            {availNotice && (
              <p className="text-[11px] text-[#6B7280]">{availNotice}</p>
            )}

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
                  <span>Advance Declared (Unverified)</span>
                  <span className="font-mono">{formatPkr(breakdown.advancePaidPkr)}</span>
                </div>
                <div className="flex justify-between py-2.5 font-semibold text-[#B6862C]">
                  <span>Estimated Balance After Verification</span>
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
