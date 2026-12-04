import type { PropertyRecord, PublicBookingRequestPayload } from '../types';
import { countNights } from '../utilities/pricing';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validatePhone(phone: string): boolean {
  const digits = phone.replace(/[^\d+]/g, '');
  return digits.length >= 10 && digits.length <= 16;
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (password.length < 12) {
    return { valid: false, reason: 'Password must be at least 12 characters long.' };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      reason: 'Password must include uppercase, lowercase, and numeric characters.',
    };
  }
  return { valid: true };
}

export function validateBookingRequest(
  payload: PublicBookingRequestPayload,
  property: PropertyRecord | undefined
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!property || !property.isActive) {
    errors.propertyId = 'Selected property is not currently available.';
    return { valid: false, errors };
  }

  if (!property.supportedDurations.includes(payload.durationType)) {
    errors.durationType = `${property.name} does not support ${payload.durationType} stays.`;
  }

  const nights = countNights(payload.checkInDate, payload.checkOutDate);
  if (nights <= 0) {
    errors.checkOutDate = 'Check-out date must be after check-in date.';
  }
  if (payload.durationType === 'weekly' && nights < 7) {
    errors.checkOutDate = 'Weekly bookings require at least 7 nights.';
  }
  if (payload.durationType === 'monthly' && nights < 28) {
    errors.checkOutDate = 'Monthly bookings require at least 28 nights.';
  }

  if (payload.occupants < property.minOccupants || payload.occupants > property.maxOccupants) {
    errors.occupants = `Occupant count must be between ${property.minOccupants} and ${property.maxOccupants}.`;
  }

  if (property.genderPolicy === 'female' && payload.gender === 'male') {
    errors.gender = `${property.name} is designated for female accommodation.`;
  }
  if (property.genderPolicy === 'male' && payload.gender === 'female') {
    errors.gender = `${property.name} is designated for male accommodation.`;
  }

  if (!payload.fullName || payload.fullName.trim().length < 3) {
    errors.fullName = 'Please enter the primary guest full name.';
  }

  if (!validatePhone(payload.phone)) {
    errors.phone = 'Please provide a valid contact phone number.';
  }

  if (payload.email && payload.email.trim() !== '' && !validateEmail(payload.email)) {
    errors.email = 'Please provide a valid email address.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function datesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA < endB && endA > startB;
}
