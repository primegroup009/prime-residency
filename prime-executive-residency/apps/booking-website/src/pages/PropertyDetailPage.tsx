import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, ShieldCheck } from 'lucide-react';
import type { PropertyRecord } from '../../../../shared/types';
import { apiClient, ApiClientError } from '../../../../shared/services/apiClient';
import { formatPkr } from '../../../../shared/utilities/pricing';

interface PropertyDetailPageProps {
  property: PropertyRecord;
  onNavigate: (path: string) => void;
  onProceedToBook: (propertyId: number, checkIn: string, checkOut: string, occupants: number) => void;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export const PropertyDetailPage: React.FC<PropertyDetailPageProps> = ({
  property,
  onNavigate,
  onProceedToBook,
}) => {
  const [checkIn, setCheckIn] = useState(() => addDaysIso(1));
  const [checkOut, setCheckOut] = useState(() =>
    addDaysIso(property.supportedDurations.includes('daily') ? 4 : 31)
  );
  const [occupants, setOccupants] = useState(property.minOccupants || 1);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availNotice, setAvailNotice] = useState<string | null>(null);
  const [avail, setAvail] = useState<{
    available: boolean;
    reason: string;
    remainingCapacity: number;
  }>({
    available: property.isActive,
    reason: 'Checking availability...',
    remainingCapacity: Math.max(0, property.maxOccupants - property.currentOccupancy),
  });

  useEffect(() => {
    let cancelled = false;
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setAvail({
        available: false,
        reason: 'Check-out date must be after check-in date.',
        remainingCapacity: 0,
      });
      setAvailNotice(null);
      return;
    }

    const fallbackCap =
      property.pricingModel === 'per_person'
        ? Math.max(0, property.maxOccupants - property.currentOccupancy)
        : property.maxOccupants;

    setCheckingAvail(true);
    setAvailNotice(null);

    apiClient
      .checkPublicAvailability({
        propertyId: property.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        occupants,
      })
      .then((res) => {
        if (!cancelled) {
          setAvail(res);
          setCheckingAvail(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setCheckingAvail(false);
        if (err instanceof ApiClientError && !err.isNetworkError) {
          setAvail({ available: false, reason: err.message, remainingCapacity: 0 });
        } else {
          setAvail({
            available: occupants <= fallbackCap,
            reason:
              occupants <= fallbackCap
                ? 'Unit meets catalog capacity requirements.'
                : `Maximum available capacity is ${fallbackCap}.`,
            remainingCapacity: fallbackCap,
          });
          setAvailNotice(
            'Live date conflict check could not reach the PHP server; final confirmation runs on booking submission.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [property.id, property.pricingModel, property.maxOccupants, property.currentOccupancy, checkIn, checkOut, occupants]);

  const categoryPath = property.category === 'single_room' ? '/rooms' : '/apartments';
  const categoryLabel = property.category === 'single_room' ? 'Rooms' : 'Apartments';

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-[#6B7280]">
        <a
          href="/"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              onNavigate('/');
            }
          }}
          className="hover:text-[#14171F] hover:underline"
        >
          Home
        </a>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <a
          href={categoryPath}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              onNavigate(categoryPath);
            }
          }}
          className="hover:text-[#14171F] hover:underline"
        >
          {categoryLabel}
        </a>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-medium text-[#14171F]">{property.name}</span>
      </nav>

      <button
        type="button"
        onClick={() => onNavigate(categoryPath)}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#525866] hover:text-[#14171F]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to {categoryLabel}</span>
      </button>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-[#E5E0D5] bg-[#F3F1EC]">
            <img
              src={property.heroImage}
              alt={`${property.name} showcase at Prime Executive Residency Rawalpindi`}
              className="aspect-[16/10] w-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
              <span>{property.code}</span>
              <span aria-hidden="true">·</span>
              <span>{property.floorLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {property.genderPolicy === 'female'
                  ? 'Female Accommodation'
                  : property.genderPolicy === 'male'
                  ? 'Male Accommodation'
                  : 'All Guests'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {property.bookingMode === 'instant' ? 'Instant Booking' : 'Approval Required'}
              </span>
            </div>

            <h1
              className="text-4xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {property.name}
            </h1>
            <p className="text-base leading-relaxed text-[#525866]">{property.description}</p>
          </div>

          <div className="border-t border-[#E5E0D5] pt-6">
            <h2 className="mb-4 text-lg font-semibold text-[#14171F]">Included Amenities</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {property.amenities.map((amenity) => (
                <div key={amenity} className="flex items-center gap-2.5 text-sm text-[#374151]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#B6862C]" />
                  <span>{amenity}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-xl border border-[#E5E0D5] bg-white p-6 space-y-6">
            <div>
              <h2
                className="text-2xl font-semibold text-[#14171F]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Rates &amp; Availability
              </h2>
              <p className="mt-1 text-xs text-[#6B7280]">
                {property.pricingModel === 'per_person'
                  ? 'Rates billed per person monthly.'
                  : 'Rates billed per entire unit.'}
              </p>
            </div>

            <div className="divide-y divide-[#EFECE4] rounded-lg border border-[#EFECE4] bg-[#FAFAF9] px-4 text-sm tabular-nums">
              {property.minDailyRatePkr !== null && (
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#525866]">Daily Rate</span>
                  <span className="font-mono font-semibold text-[#14171F]">
                    {formatPkr(property.minDailyRatePkr)}
                    {property.maxDailyRatePkr ? ` – ${formatPkr(property.maxDailyRatePkr)}` : ''}
                  </span>
                </div>
              )}
              {property.defaultWeeklyRatePkr !== null && (
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#525866]">Weekly Stay</span>
                  <span className="font-mono font-semibold text-[#14171F]">
                    {formatPkr(property.defaultWeeklyRatePkr)}
                  </span>
                </div>
              )}
              {property.minMonthlyRatePkr !== null && (
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#525866]">
                    Monthly Rate {property.pricingModel === 'per_person' ? '(per person)' : ''}
                  </span>
                  <span className="font-mono font-semibold text-[#14171F]">
                    {formatPkr(property.minMonthlyRatePkr)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between py-3">
                <span className="text-[#525866]">Refundable Security Deposit</span>
                <span className="font-mono font-semibold text-[#14171F]">
                  {formatPkr(property.securityDepositPkr)}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="detail-checkin" className="block text-xs font-medium text-[#525866] mb-1">
                    Check-in
                  </label>
                  <input
                    id="detail-checkin"
                    type="date"
                    value={checkIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="detail-checkout" className="block text-xs font-medium text-[#525866] mb-1">
                    Check-out
                  </label>
                  <input
                    id="detail-checkout"
                    type="date"
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="detail-occ" className="block text-xs font-medium text-[#525866] mb-1">
                  Occupants (Max {property.maxOccupants})
                </label>
                <input
                  id="detail-occ"
                  type="number"
                  min={property.minOccupants}
                  max={property.maxOccupants}
                  value={occupants}
                  onChange={(e) =>
                    setOccupants(
                      Math.max(property.minOccupants, Math.min(property.maxOccupants, Number(e.target.value)))
                    )
                  }
                  className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  checkingAvail
                    ? 'border-[#E5E0D5] bg-[#FAFAF9] text-[#525866]'
                    : avail.available
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {checkingAvail
                  ? 'Checking real-time availability...'
                  : avail.available
                  ? `Available for selected dates · Remaining capacity: ${avail.remainingCapacity}`
                  : avail.reason}
              </div>

              {availNotice && (
                <p className="text-[11px] leading-relaxed text-[#6B7280]">{availNotice}</p>
              )}

              <button
                type="button"
                disabled={!avail.available || checkingAvail}
                onClick={() => onProceedToBook(property.id, checkIn, checkOut, occupants)}
                className="w-full rounded-lg bg-[#14171F] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#282E3D] disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
              >
                {property.bookingMode === 'instant'
                  ? 'Proceed to Instant Booking'
                  : 'Request Reservation'}
              </button>

              <p className="flex items-center gap-2 text-xs text-[#6B7280]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#B6862C]" />
                <span>Guest checkout supported. No account creation required.</span>
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
