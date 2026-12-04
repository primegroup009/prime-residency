<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use RuntimeException;

final class BookingService
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly SequenceGenerator $sequences
    ) {}

    public function createBooking(array $payload): array
    {
        $propertyId = (int) ($payload['propertyId'] ?? 0);
        $durationType = (string) ($payload['durationType'] ?? 'daily');
        $checkIn = (string) ($payload['checkInDate'] ?? '');
        $checkOut = (string) ($payload['checkOutDate'] ?? '');
        $occupants = max(1, (int) ($payload['occupants'] ?? 1));
        $gender = (string) ($payload['gender'] ?? 'unspecified');

        $this->pdo->beginTransaction();
        try {
            // Lock property row to serialize availability checks and prevent double-bookings
            $propStmt = $this->pdo->prepare('SELECT * FROM properties WHERE id = :id AND is_active = 1 FOR UPDATE');
            $propStmt->execute([':id' => $propertyId]);
            $property = $propStmt->fetch();
            if (!$property) {
                throw new RuntimeException('Selected property is unavailable.');
            }

            if ($property['gender_policy'] === 'female' && $gender === 'male') {
                throw new RuntimeException('Selected property is designated for female accommodation.');
            }
            if ($property['gender_policy'] === 'male' && $gender === 'female') {
                throw new RuntimeException('Selected property is designated for male accommodation.');
            }

            $overlapStmt = $this->pdo->prepare(
                "SELECT COALESCE(SUM(occupants), 0) AS booked_occupants, COUNT(*) AS active_bookings
                 FROM bookings
                 WHERE property_id = :pid
                   AND status IN ('pending_approval','approved_awaiting_payment','confirmed','checked_in')
                   AND check_in_date < :checkout AND check_out_date > :checkin"
            );
            $overlapStmt->execute([
                ':pid' => $propertyId,
                ':checkin' => $checkIn,
                ':checkout' => $checkOut,
            ]);
            $overlap = $overlapStmt->fetch();

            if ($property['pricing_model'] === 'per_unit' && ((int) $overlap['active_bookings']) > 0) {
                throw new RuntimeException('Property already has an active reservation for the selected dates.');
            }
            if ($property['pricing_model'] === 'per_person') {
                $projected = ((int) $property['current_occupancy']) + ((int) $overlap['booked_occupants']) + $occupants;
                if ($projected > (int) $property['max_occupants']) {
                    throw new RuntimeException('Insufficient bed capacity remaining for selected dates.');
                }
            }

            $customerCode = $this->sequences->nextCode('PER-CUS');
            $custStmt = $this->pdo->prepare(
                'INSERT INTO customers (customer_code, full_name, email, phone, cnic_or_passport, gender, is_guest_booking)
                 VALUES (:code, :name, :email, :phone, :cnic, :gender, 1)'
            );
            $custStmt->execute([
                ':code' => $customerCode,
                ':name' => trim((string) $payload['fullName']),
                ':email' => !empty($payload['email']) ? trim((string) $payload['email']) : null,
                ':phone' => trim((string) $payload['phone']),
                ':cnic' => !empty($payload['cnicOrPassport']) ? trim((string) $payload['cnicOrPassport']) : null,
                ':gender' => $gender,
            ]);
            $customerId = (int) $this->pdo->lastInsertId();

            $nights = max(1, (int) ((strtotime($checkOut) - strtotime($checkIn)) / 86400));
            $units = match ($durationType) {
                'weekly' => max(1, (int) ceil($nights / 7)),
                'monthly' => max(1, (int) ceil($nights / 30)),
                default => $nights,
            };

            $unitRate = match ($durationType) {
                'weekly' => (float) ($property['default_weekly_rate_pkr'] ?? ($property['min_daily_rate_pkr'] * 6)),
                'monthly' => (float) ($property['min_monthly_rate_pkr'] ?? ($property['min_daily_rate_pkr'] * 26)),
                default => (float) ($property['min_daily_rate_pkr'] ?? 5000),
            };

            $multiplier = $property['pricing_model'] === 'per_person' ? $occupants : 1;
            $baseRent = $units * $unitRate * $multiplier;

            $requestedOfferId = isset($payload['requestedOfferId']) ? (int) $payload['requestedOfferId'] : null;
            $offerService = new OfferPricingService($this->pdo);
            $matchedOffer = $offerService->findQualifyingOffer($propertyId, $checkIn, $baseRent, $requestedOfferId);
            $discount = $matchedOffer ? (float) $matchedOffer['discountPkr'] : 0.0;
            $netRent = max(0.0, $baseRent - $discount);

            $securityDeposit = (float) $property['security_deposit_pkr'] * $multiplier;
            $totalPayable = $netRent + $securityDeposit;
            $advancePaid = max(0.0, min($totalPayable, (float) ($payload['advanceAmountPkr'] ?? 0)));
            $outstanding = max(0.0, $totalPayable - $advancePaid);

            $bookingCode = $this->sequences->nextCode('PER-BKG');
            $status = $property['booking_mode'] === 'instant' ? 'confirmed' : 'pending_approval';

            $bkgStmt = $this->pdo->prepare(
                'INSERT INTO bookings (
                    booking_code, customer_id, property_id, booking_mode_applied, duration_type,
                    check_in_date, check_out_date, occupants, status, payment_status,
                    unit_rate_pkr, base_rent_pkr, discount_pkr, applied_offer_id, applied_offer_title,
                    net_rent_pkr, security_deposit_pkr,
                    total_payable_pkr, advance_paid_pkr, outstanding_balance_pkr, receipt_reference, notes
                 ) VALUES (
                    :bcode, :cid, :pid, :bmode, :dur,
                    :cin, :cout, :occ, :status, :pstatus,
                    :urate, :base, :disc, :oid, :otitle,
                    :net, :sec,
                    :total, :adv, :out, :rref, :notes
                 )'
            );
            $bkgStmt->execute([
                ':bcode' => $bookingCode,
                ':cid' => $customerId,
                ':pid' => $propertyId,
                ':bmode' => $property['booking_mode'],
                ':dur' => $durationType,
                ':cin' => $checkIn,
                ':cout' => $checkOut,
                ':occ' => $occupants,
                ':status' => $status,
                ':pstatus' => !empty($payload['receiptReference']) ? 'receipt_uploaded' : 'unpaid',
                ':urate' => $unitRate,
                ':base' => $baseRent,
                ':disc' => $discount,
                ':oid' => $matchedOffer ? $matchedOffer['offerId'] : null,
                ':otitle' => $matchedOffer ? $matchedOffer['offerTitle'] : null,
                ':net' => $netRent,
                ':sec' => $securityDeposit,
                ':total' => $totalPayable,
                ':adv' => $advancePaid,
                ':out' => $outstanding,
                ':rref' => !empty($payload['receiptReference']) ? trim((string) $payload['receiptReference']) : null,
                ':notes' => (string) ($payload['notes'] ?? ''),
            ]);
            $bookingId = (int) $this->pdo->lastInsertId();

            $securityCode = null;
            if ($securityDeposit > 0) {
                $securityCode = $this->sequences->nextCode('PER-SEC');
                $secAccId = (int) $this->pdo->query(
                    "SELECT id FROM financial_accounts WHERE account_type = 'security_deposit_liability' LIMIT 1"
                )->fetchColumn();

                $secStmt = $this->pdo->prepare(
                    'INSERT INTO security_deposits (
                        security_code, booking_id, customer_id, received_account_id,
                        received_amount_pkr, refundable_balance_pkr, status
                     ) VALUES (:scode, :bid, :cid, :acc, :amt, :amt, :status)'
                );
                $secStmt->execute([
                    ':scode' => $securityCode,
                    ':bid' => $bookingId,
                    ':cid' => $customerId,
                    ':acc' => $secAccId ?: 3,
                    ':amt' => $securityDeposit,
                    ':status' => 'held_liability',
                ]);
            }

            $this->pdo->commit();

            return [
                'bookingCode' => $bookingCode,
                'customerCode' => $customerCode,
                'securityCode' => $securityCode,
                'status' => $status,
                'totalPayablePkr' => $totalPayable,
                'outstandingBalancePkr' => $outstanding,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}
