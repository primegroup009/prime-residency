import React, { useState } from 'react';
import { Building2 } from 'lucide-react';
import type { PropertyRecord } from '../../../../shared/types';
import { formatPkr } from '../../../../shared/utilities/pricing';

interface PropertyCardProps {
  property: PropertyRecord;
  onViewDetails: (slug: string) => void;
  onQuickBook: (propertyId: number) => void;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  onViewDetails,
  onQuickBook,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const primaryRateLabel =
    property.minDailyRatePkr !== null
      ? `${formatPkr(property.minDailyRatePkr)} / day`
      : `${formatPkr(property.minMonthlyRatePkr ?? 15000)} / person · mo`;

  const wingLabel =
    property.genderPolicy === 'female'
      ? 'Female Wing'
      : property.genderPolicy === 'male'
      ? 'Male Wing'
      : 'All Guests';

  const modeLabel =
    property.bookingMode === 'instant' ? 'Instant Booking' : 'Approval Required';

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-[#E5E0D5] bg-white transition-colors hover:border-[#CBBBA0]">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3F1EC]">
        {!imgFailed ? (
          <img
            src={property.heroImage}
            alt={`${property.name} interior at Prime Executive Residency`}
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F3F1EC] to-[#E7E1D5] text-[#525866]">
            <Building2 className="h-8 w-8 text-[#B6862C]" />
            <span className="text-sm font-medium">{property.name}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-6">
        <div className="space-y-3">
          {/* Quiet unboxed metadata line (Zero-Pill Discipline) */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
            <span>{property.floorLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{wingLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{modeLabel}</span>
          </div>

          <div className="flex items-baseline justify-between gap-4">
            <h3
              className="text-2xl font-semibold text-[#14171F]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {property.name}
            </h3>
            <span className="whitespace-nowrap font-mono text-sm font-semibold text-[#14171F] tabular-nums">
              {primaryRateLabel}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[#525866]">{property.summary}</p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-[#525866] tabular-nums">
            <span>
              Capacity: {property.maxOccupants}{' '}
              {property.maxOccupants === 1 ? 'guest' : 'occupants'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Available beds:{' '}
              {Math.max(0, property.maxOccupants - property.currentOccupancy)}
            </span>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3 border-t border-[#EFECE4] pt-4">
          <button
            type="button"
            onClick={() => onViewDetails(property.slug)}
            className="flex-1 rounded-lg border border-[#D4C5A3] bg-white px-4 py-2 text-sm font-medium text-[#14171F] transition-colors hover:bg-[#F7F5F0]"
          >
            View Details
          </button>
          <button
            type="button"
            onClick={() => onQuickBook(property.id)}
            className="flex-1 rounded-lg bg-[#14171F] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#282E3D]"
          >
            Reserve
          </button>
        </div>
      </div>
    </article>
  );
};
