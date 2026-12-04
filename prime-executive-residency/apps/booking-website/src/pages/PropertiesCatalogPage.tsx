import React, { useState } from 'react';
import type { PropertyRecord, StayDuration } from '../../../../shared/types';
import { PropertyCard } from '../components/PropertyCard';

interface PropertiesCatalogPageProps {
  mode: 'apartments' | 'rooms';
  properties: PropertyRecord[];
  searchFilter?: {
    checkInDate: string;
    checkOutDate: string;
    durationType: StayDuration;
    occupants: number;
  } | null;
  onViewDetails: (slug: string) => void;
  onQuickBook: (propertyId: number) => void;
  onClearSearch?: () => void;
}

export const PropertiesCatalogPage: React.FC<PropertiesCatalogPageProps> = ({
  mode,
  properties,
  searchFilter,
  onViewDetails,
  onQuickBook,
  onClearSearch,
}) => {
  const [wingFilter, setWingFilter] = useState<'all' | 'furnished' | 'female' | 'male'>('all');

  const baseList = properties.filter((p) => {
    if (!p.isActive) return false;
    if (mode === 'rooms') return p.category === 'single_room';
    return p.category !== 'single_room';
  });

  const filtered = baseList.filter((p) => {
    if (mode === 'apartments') {
      if (wingFilter === 'furnished' && p.category !== 'furnished_apartment') return false;
      if (wingFilter === 'female' && p.genderPolicy !== 'female') return false;
      if (wingFilter === 'male' && p.genderPolicy !== 'male') return false;
    }
    if (searchFilter) {
      if (!p.supportedDurations.includes(searchFilter.durationType)) return false;
      if (searchFilter.occupants > p.maxOccupants - p.currentOccupancy) return false;
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <div className="mb-8 flex flex-col gap-6 border-b border-[#E5E0D5] pb-8 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#B6862C]">
            {mode === 'rooms' ? 'Single Executive Suites' : 'Managed Apartments 1 – 11'}
          </p>
          <h1
            className="text-3xl font-semibold text-[#14171F] sm:text-4xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {mode === 'rooms'
              ? 'Private Rooms with Attached Bathroom'
              : 'Furnished Apartments & Shared Residency Wings'}
          </h1>
          <p className="max-w-2xl text-sm text-[#525866]">
            {mode === 'rooms'
              ? 'Room 804 and Room 999 offer quiet single-occupancy suites with attached bathrooms on daily, weekly, and monthly terms.'
              : 'Select from Apartments 1–3 (furnished daily/weekly/monthly), Apartments 4–6 (female wing), or Apartments 7–11 (male wing).'}
          </p>
        </div>

        {mode === 'apartments' && (
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3F1EC] p-1">
            {[
              { id: 'all', label: 'All Apartments' },
              { id: 'furnished', label: 'Furnished (1–3)' },
              { id: 'female', label: 'Female Wing (4–6)' },
              { id: 'male', label: 'Male Wing (7–11)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setWingFilter(tab.id as typeof wingFilter)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  wingFilter === tab.id
                    ? 'bg-white text-[#14171F] shadow-sm'
                    : 'text-[#525866] hover:text-[#14171F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {searchFilter && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E5E0D5] bg-white px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-3 text-[#14171F] tabular-nums">
            <span className="font-medium">Availability filter:</span>
            <span>
              {searchFilter.checkInDate} to {searchFilter.checkOutDate}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{searchFilter.durationType} plan</span>
            <span aria-hidden="true">·</span>
            <span>{searchFilter.occupants} occupant(s)</span>
          </div>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="text-xs font-medium text-[#B6862C] hover:underline"
            >
              Reset Filter
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E5E0D5] bg-white p-12 text-center space-y-3">
          <p className="text-base font-medium text-[#14171F]">
            No residences match the selected criteria.
          </p>
          <p className="text-sm text-[#525866]">
            Try switching to a different stay duration or adjusting occupant count.
          </p>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="mt-2 rounded-lg bg-[#14171F] px-4 py-2 text-sm font-medium text-white"
            >
              Show All Properties
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((property) => (
            <PropertyCard
              key={property.id}
              property={property}
              onViewDetails={onViewDetails}
              onQuickBook={onQuickBook}
            />
          ))}
        </div>
      )}
    </div>
  );
};
