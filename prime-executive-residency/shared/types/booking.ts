import type { BookingMode, StayDuration } from './property';

export type BookingStatus =
  | 'pending_approval'
  | 'approved_awaiting_payment'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'rejected';

export type PaymentVerificationStatus =
  | 'unpaid'
  | 'receipt_uploaded'
  | 'verified'
  | 'rejected';

export interface CustomerRecord {
  id: number;
  customerCode: string; // e.g., PER-CUS-2026-00001
  fullName: string;
  email: string | null;
  phone: string;
  cnicOrPassport: string | null;
  gender: 'male' | 'female' | 'unspecified';
  isGuestBooking: boolean;
  emergencyContact: string | null;
  createdAt: string;
}

export interface BookingPriceBreakdown {
  durationType: StayDuration;
  unitsCount: number;
  occupants: number;
  unitRatePkr: number;
  baseRentPkr: number;
  discountPkr: number;
  appliedOfferId: number | null;
  appliedOfferTitle: string | null;
  netRentPkr: number;
  securityDepositPkr: number;
  totalPayablePkr: number;
  advancePaidPkr: number;
  outstandingBalancePkr: number;
}

export interface BookingRecord {
  id: number;
  bookingCode: string; // e.g., PER-BKG-2026-00001
  invoiceNumber?: string | null;
  customerId: number;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  propertyId: number;
  propertyName: string;
  propertySlug: string;
  bookingModeApplied: BookingMode;
  durationType: StayDuration;
  checkInDate: string;
  checkOutDate: string;
  occupants: number;
  status: BookingStatus;
  paymentStatus: PaymentVerificationStatus;
  pricing: BookingPriceBreakdown;
  receiptReference: string | null;
  receiptFileUrl: string | null;
  securityCode: string | null; // e.g., PER-SEC-2026-00001
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBookingRequestPayload {
  propertyId: number;
  durationType: StayDuration;
  checkInDate: string;
  checkOutDate: string;
  occupants: number;
  fullName: string;
  phone: string;
  email?: string;
  cnicOrPassport?: string;
  gender: 'male' | 'female' | 'unspecified';
  requestedOfferId?: number | null;
  advanceAmountPkr?: number;
  receiptReference?: string;
  notes?: string;
}
