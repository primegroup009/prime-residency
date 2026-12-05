export type PropertyCategory = 'furnished_apartment' | 'shared_apartment' | 'single_room';

export type GenderPolicy = 'any' | 'female' | 'male';

export type StayDuration = 'daily' | 'weekly' | 'monthly';

export type BookingMode = 'instant' | 'approval_required';

export type PricingModel = 'per_unit' | 'per_person';

export interface PropertyRecord {
  id: number;
  code: string;
  slug: string;
  name: string;
  category: PropertyCategory;
  floorLabel: string;
  genderPolicy: GenderPolicy;
  bookingMode: BookingMode;
  pricingModel: PricingModel;
  supportedDurations: StayDuration[];
  minDailyRatePkr: number | null;
  maxDailyRatePkr: number | null;
  defaultWeeklyRatePkr: number | null;
  minMonthlyRatePkr: number | null;
  securityDepositPkr: number;
  minOccupants: number;
  maxOccupants: number;
  currentOccupancy: number;
  attachedBath: boolean;
  furnished: boolean;
  amenities: string[];
  summary: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  description: string;
  heroImage: string;
  galleryImages: string[];
  isActive: boolean;
  archivedAt?: string | null;
  updatedAt: string;
}

export interface PropertyAvailabilityCheck {
  propertyId: number;
  checkInDate: string;
  checkOutDate: string;
  occupants: number;
  isAvailable: boolean;
  remainingCapacity: number;
  conflictingBookingIds: string[];
  reason?: string;
}
