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

    public function checkAvailability(int $propertyId, string $checkInDate, string $checkOutDate, int $occupants = 1): array
    {
        [$inTs, $outTs] = $this->validateDates($checkInDate, $checkOutDate);
        $occupants = max(1, $occupants);

        $stmt = $this->pdo->prepare('SELECT * FROM properties WHERE id = :id AND is_active = 1 AND archived_at IS NULL LIMIT 1');
        $stmt->execute([':id' => $propertyId]);
        $property = $stmt->fetch();
        if (!$property) {
            return ['available' => false, 'reason' => 'Selected property is currently inactive or unavailable.', 'remainingCapacity' => 0];
        }

        $overlap = $this->fetchOverlapSummary($propertyId, $checkInDate, $checkOutDate, null);

        if ($property['pricing_model'] === 'per_unit') {
            $maxOcc = (int) $property['max_occupants'];
            if ((int) $overlap['active_bookings'] > 0) {
                return ['available' => false, 'reason' => 'Unit already has a confirmed or pending reservation for these dates.', 'remainingCapacity' => 0];
            }
            if ($occupants > $maxOcc) {
                return ['available' => false, 'reason' => "Maximum occupancy for this unit is {$maxOcc} guest(s).", 'remainingCapacity' => $maxOcc];
            }
            return ['available' => true, 'reason' => 'Unit is available for the selected dates.', 'remainingCapacity' => $maxOcc];
        }

        $maxOcc = (int) $property['max_occupants'];
        $used = (int) $property['current_occupancy'] + (int) $overlap['booked_occupants'];
        $remaining = max(0, $maxOcc - $used);
        if ($occupants > $remaining) {
            return ['available' => false, 'reason' => "Only {$remaining} bed spot(s) remain for this stay.", 'remainingCapacity' => $remaining];
        }
        return ['available' => true, 'reason' => "{$remaining} spot(s) available.", 'remainingCapacity' => $remaining];
    }

    public function createBooking(array $payload, bool $isPortal = false): array
    {
        $propertyId = (int) ($payload['propertyId'] ?? 0);
        $durationType = (string) ($payload['durationType'] ?? 'daily');
        if (!in_array($durationType, ['daily', 'weekly', 'monthly'], true)) {
            throw new RuntimeException('Invalid stay duration selected.');
        }

        $checkIn = trim((string) ($payload['checkInDate'] ?? ''));
        $checkOut = trim((string) ($payload['checkOutDate'] ?? ''));
        [$inTs, $outTs] = $this->validateDates($checkIn, $checkOut);

        $occupants = max(1, (int) ($payload['occupants'] ?? 1));
        $gender = in_array($payload['gender'] ?? '', ['male', 'female', 'unspecified'], true)
            ? (string) $payload['gender']
            : 'unspecified';

        $fullName = trim((string) ($payload['fullName'] ?? ''));
        $phone = trim((string) ($payload['phone'] ?? ''));
        $email = !empty($payload['email']) ? trim((string) $payload['email']) : null;
        $existingCustomerCode = $isPortal && !empty($payload['customerCode']) ? trim((string) $payload['customerCode']) : '';

        if ($existingCustomerCode === '') {
            if (strlen($fullName) < 2) {
                throw new RuntimeException('Guest full name must be at least 2 characters.');
            }
            if (!preg_match('/^[+\d\s()-]{7,24}$/', $phone)) {
                throw new RuntimeException('Please enter a valid contact phone or WhatsApp number.');
            }
            if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException('Please enter a valid email address.');
            }
        }

        $this->pdo->beginTransaction();
        try {
            $propStmt = $this->pdo->prepare('SELECT * FROM properties WHERE id = :id AND is_active = 1 AND archived_at IS NULL FOR UPDATE');
            $propStmt->execute([':id' => $propertyId]);
            $property = $propStmt->fetch();
            if (!$property) {
                throw new RuntimeException('Selected property is unavailable.');
            }

            $supportedDurations = json_decode((string) $property['supported_durations_json'], true) ?: ['monthly'];
            if (!in_array($durationType, $supportedDurations, true)) {
                throw new RuntimeException("This unit does not support {$durationType} bookings.");
            }

            if ($property['gender_policy'] === 'female' && $gender === 'male') {
                throw new RuntimeException('Selected property is designated strictly for female accommodation.');
            }
            if ($property['gender_policy'] === 'male' && $gender === 'female') {
                throw new RuntimeException('Selected property is designated strictly for male accommodation.');
            }

            $overlap = $this->fetchOverlapSummary($propertyId, $checkIn, $checkOut, null);

            if ($property['pricing_model'] === 'per_unit') {
                if ((int) $overlap['active_bookings'] > 0) {
                    throw new RuntimeException('Property already has an active reservation for the selected dates.');
                }
                if ($occupants > (int) $property['max_occupants']) {
                    throw new RuntimeException("Occupants exceed maximum unit capacity ({$property['max_occupants']}).");
                }
            } else {
                $projected = ((int) $property['current_occupancy']) + ((int) $overlap['booked_occupants']) + $occupants;
                if ($projected > (int) $property['max_occupants']) {
                    throw new RuntimeException('Insufficient bed capacity remaining for selected dates.');
                }
            }

            if ($existingCustomerCode !== '') {
                $cStmt = $this->pdo->prepare('SELECT * FROM customers WHERE customer_code = :code LIMIT 1');
                $cStmt->execute([':code' => $existingCustomerCode]);
                $cust = $cStmt->fetch();
                if (!$cust) {
                    throw new RuntimeException("Customer {$existingCustomerCode} not found.");
                }
                $customerId = (int) $cust['id'];
                $customerCode = (string) $cust['customer_code'];
            } else {
                $customerCode = $this->sequences->nextCode('PER-CUS');
                $custStmt = $this->pdo->prepare(
                    'INSERT INTO customers (customer_code, full_name, email, phone, cnic_or_passport, gender, is_guest_booking)
                     VALUES (:code, :name, :email, :phone, :cnic, :gender, :guest)'
                );
                $custStmt->execute([
                    ':code' => $customerCode,
                    ':name' => substr($fullName, 0, 150),
                    ':email' => $email ? substr($email, 0, 190) : null,
                    ':phone' => substr($phone, 0, 32),
                    ':cnic' => !empty($payload['cnicOrPassport']) ? substr(trim((string) $payload['cnicOrPassport']), 0, 64) : null,
                    ':gender' => $gender,
                    ':guest' => $isPortal ? 0 : 1,
                ]);
                $customerId = (int) $this->pdo->lastInsertId();
            }

            $nights = max(1, (int) round(($outTs - $inTs) / 86400));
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
            $baseRent = round($units * $unitRate * $multiplier, 2);

            $requestedOfferId = isset($payload['requestedOfferId']) && $payload['requestedOfferId'] !== ''
                ? (int) $payload['requestedOfferId']
                : null;
            $offerService = new OfferPricingService($this->pdo);
            $matchedOffer = $offerService->findQualifyingOffer($propertyId, $checkIn, $baseRent, $requestedOfferId);
            $discount = $matchedOffer ? (float) $matchedOffer['discountPkr'] : 0.0;
            $netRent = max(0.0, round($baseRent - $discount, 2));

            $securityDeposit = round((float) $property['security_deposit_pkr'] * $multiplier, 2);
            $totalPayable = round($netRent + $securityDeposit, 2);

            // Public unverified bookings start at 0 verified advance until staff verifies payment receipt.
            $advancePaid = $isPortal ? max(0.0, min($totalPayable, (float) ($payload['advanceAmountPkr'] ?? 0))) : 0.0;
            $outstanding = max(0.0, round($totalPayable - $advancePaid, 2));

            $bookingCode = $this->sequences->nextCode('PER-BKG');
            $status = ($isPortal && !empty($payload['forceConfirm'])) || $property['booking_mode'] === 'instant'
                ? 'confirmed'
                : 'pending_approval';

            $receiptUploadToken = bin2hex(random_bytes(24));
            $receiptTokenHash = hash('sha256', $receiptUploadToken);
            $hasReceiptRef = !empty($payload['receiptReference']);

            $notes = trim((string) ($payload['notes'] ?? ''));
            $declaredAdvance = (float) ($payload['advanceAmountPkr'] ?? 0);
            if (!$isPortal && $declaredAdvance > 0) {
                $notes = trim($notes . " [Guest declared transfer of PKR " . number_format($declaredAdvance, 0) . " — awaiting staff verification]");
            }

            $bkgStmt = $this->pdo->prepare(
                'INSERT INTO bookings (
                    booking_code, customer_id, property_id, booking_mode_applied, duration_type,
                    check_in_date, check_out_date, occupants, status, payment_status,
                    unit_rate_pkr, base_rent_pkr, discount_pkr, applied_offer_id, applied_offer_title,
                    net_rent_pkr, security_deposit_pkr,
                    total_payable_pkr, advance_paid_pkr, outstanding_balance_pkr, receipt_reference, receipt_upload_token_hash, notes
                 ) VALUES (
                    :bcode, :cid, :pid, :bmode, :dur,
                    :cin, :cout, :occ, :status, :pstatus,
                    :urate, :base, :disc, :oid, :otitle,
                    :net, :sec,
                    :total, :adv, :out, :rref, :rtoken, :notes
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
                ':pstatus' => $hasReceiptRef ? 'receipt_uploaded' : 'unpaid',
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
                ':rref' => $hasReceiptRef ? substr(trim((string) $payload['receiptReference']), 0, 120) : null,
                ':rtoken' => $receiptTokenHash,
                ':notes' => $notes,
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
                     ) VALUES (:scode, :bid, :cid, :acc, :amt1, :amt2, :status)'
                );
                $secStmt->execute([
                    ':scode' => $securityCode,
                    ':bid' => $bookingId,
                    ':cid' => $customerId,
                    ':acc' => $secAccId ?: 3,
                    ':amt1' => $securityDeposit,
                    ':amt2' => $securityDeposit,
                    ':status' => 'held_liability',
                ]);
            }

            $this->pdo->commit();

            return [
                'bookingId' => $bookingId,
                'bookingCode' => $bookingCode,
                'customerCode' => $customerCode,
                'securityCode' => $securityCode,
                'status' => $status,
                'netRentPkr' => $netRent,
                'securityDepositPkr' => $securityDeposit,
                'discountPkr' => $discount,
                'appliedOfferTitle' => $matchedOffer ? $matchedOffer['offerTitle'] : null,
                'totalPayablePkr' => $totalPayable,
                'outstandingBalancePkr' => $outstanding,
                'receiptUploadToken' => $receiptUploadToken,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function listBookings(array $filters = [], int $limit = 100, int $offset = 0): array
    {
        $limit = max(1, min(250, $limit));
        $offset = max(0, $offset);

        $where = ['1=1'];
        $params = [];

        if (!empty($filters['status'])) {
            $where[] = 'b.status = :status';
            $params[':status'] = (string) $filters['status'];
        }
        if (!empty($filters['paymentStatus'])) {
            $where[] = 'b.payment_status = :pstatus';
            $params[':pstatus'] = (string) $filters['paymentStatus'];
        }
        if (!empty($filters['search'])) {
            $like = '%' . trim((string) $filters['search']) . '%';
            $where[] = '(b.booking_code LIKE :s1 OR c.full_name LIKE :s2 OR c.phone LIKE :s3 OR p.name LIKE :s4)';
            $params[':s1'] = $like;
            $params[':s2'] = $like;
            $params[':s3'] = $like;
            $params[':s4'] = $like;
        }

        $whereSql = implode(' AND ', $where);
        $cntStmt = $this->pdo->prepare(
            "SELECT COUNT(*)
             FROM bookings b
             JOIN customers c ON c.id = b.customer_id
             JOIN properties p ON p.id = b.property_id
             WHERE {$whereSql}"
        );
        $cntStmt->execute($params);
        $total = (int) $cntStmt->fetchColumn();

        $sql = "SELECT b.*, c.customer_code, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                       p.name AS property_name, p.slug AS property_slug, sd.security_code
                FROM bookings b
                JOIN customers c ON c.id = b.customer_id
                JOIN properties p ON p.id = b.property_id
                LEFT JOIN security_deposits sd ON sd.booking_id = b.id
                WHERE {$whereSql}
                ORDER BY b.id DESC
                LIMIT :lim OFFSET :off";
        $stmt = $this->pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
        $stmt->execute();

        return [
            'bookings' => $stmt->fetchAll(),
            'total' => $total,
        ];
    }

    public function getBookingDetails(string $bookingCode): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT b.*, c.customer_code, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                    p.name AS property_name, p.slug AS property_slug, sd.security_code
             FROM bookings b
             JOIN customers c ON c.id = b.customer_id
             JOIN properties p ON p.id = b.property_id
             LEFT JOIN security_deposits sd ON sd.booking_id = b.id
             WHERE b.booking_code = :code LIMIT 1'
        );
        $stmt->execute([':code' => $bookingCode]);
        $booking = $stmt->fetch();
        if (!$booking) {
            throw new RuntimeException("Booking {$bookingCode} not found.");
        }

        $txnStmt = $this->pdo->prepare(
            'SELECT lt.*, fa.name AS account_name
             FROM ledger_transactions lt
             JOIN financial_accounts fa ON fa.id = lt.account_id
             WHERE lt.booking_id = :bid
             ORDER BY lt.id DESC'
        );
        $txnStmt->execute([':bid' => $booking['id']]);

        return [
            'booking' => $booking,
            'transactions' => $txnStmt->fetchAll(),
        ];
    }

    public function modifyBooking(string $bookingCode, array $payload): array
    {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM bookings WHERE booking_code = :code FOR UPDATE');
            $stmt->execute([':code' => $bookingCode]);
            $booking = $stmt->fetch();
            if (!$booking) {
                throw new RuntimeException("Booking {$bookingCode} not found.");
            }
            if (in_array($booking['status'], ['checked_out', 'cancelled', 'rejected'], true)) {
                throw new RuntimeException('Completed, cancelled, or rejected bookings cannot be modified.');
            }

            $propStmt = $this->pdo->prepare('SELECT * FROM properties WHERE id = :pid FOR UPDATE');
            $propStmt->execute([':pid' => $booking['property_id']]);
            $property = $propStmt->fetch();

            $checkIn = !empty($payload['checkInDate']) ? (string) $payload['checkInDate'] : (string) $booking['check_in_date'];
            $checkOut = !empty($payload['checkOutDate']) ? (string) $payload['checkOutDate'] : (string) $booking['check_out_date'];
            [$inTs, $outTs] = $this->validateDates($checkIn, $checkOut);

            $durationType = !empty($payload['durationType']) && in_array($payload['durationType'], ['daily', 'weekly', 'monthly'], true)
                ? (string) $payload['durationType']
                : (string) $booking['duration_type'];
            $occupants = isset($payload['occupants']) ? max(1, (int) $payload['occupants']) : (int) $booking['occupants'];

            $overlap = $this->fetchOverlapSummary((int) $booking['property_id'], $checkIn, $checkOut, (int) $booking['id']);
            if ($property['pricing_model'] === 'per_unit' && (int) $overlap['active_bookings'] > 0) {
                throw new RuntimeException('Selected new dates overlap another active reservation.');
            }
            if ($property['pricing_model'] === 'per_person') {
                $projected = (int) $property['current_occupancy'] + (int) $overlap['booked_occupants'] + $occupants;
                if ($projected > (int) $property['max_occupants']) {
                    throw new RuntimeException('Insufficient capacity for updated dates/occupants.');
                }
            }

            $nights = max(1, (int) round(($outTs - $inTs) / 86400));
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
            $baseRent = round($units * $unitRate * $multiplier, 2);
            $discount = min($baseRent, (float) $booking['discount_pkr']);
            $netRent = max(0.0, round($baseRent - $discount, 2));
            $secDep = (float) $booking['security_deposit_pkr'];
            $totalPayable = round($netRent + $secDep, 2);
            $outstanding = max(0.0, round($totalPayable - (float) $booking['advance_paid_pkr'], 2));
            $notes = array_key_exists('notes', $payload) ? trim((string) $payload['notes']) : (string) $booking['notes'];

            $this->pdo->prepare(
                'UPDATE bookings
                 SET duration_type = :dur, check_in_date = :cin, check_out_date = :cout, occupants = :occ,
                     unit_rate_pkr = :urate, base_rent_pkr = :base, discount_pkr = :disc, net_rent_pkr = :net,
                     total_payable_pkr = :total, outstanding_balance_pkr = :out, notes = :notes
                 WHERE id = :id'
            )->execute([
                ':dur' => $durationType,
                ':cin' => $checkIn,
                ':cout' => $checkOut,
                ':occ' => $occupants,
                ':urate' => $unitRate,
                ':base' => $baseRent,
                ':disc' => $discount,
                ':net' => $netRent,
                ':total' => $totalPayable,
                ':out' => $outstanding,
                ':notes' => $notes,
                ':id' => $booking['id'],
            ]);

            $this->pdo->commit();
            return [
                'bookingCode' => $bookingCode,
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

    public function approveBooking(string $bookingCode): array
    {
        $stmt = $this->pdo->prepare('SELECT id, status, payment_status FROM bookings WHERE booking_code = :code LIMIT 1');
        $stmt->execute([':code' => $bookingCode]);
        $b = $stmt->fetch();
        if (!$b) {
            throw new RuntimeException("Booking {$bookingCode} not found.");
        }
        if ($b['status'] !== 'pending_approval') {
            throw new RuntimeException('Only pending_approval bookings can be approved.');
        }

        $nextStatus = $b['payment_status'] === 'verified' ? 'confirmed' : 'approved_awaiting_payment';
        $this->pdo->prepare('UPDATE bookings SET status = :st WHERE id = :id')
            ->execute([':st' => $nextStatus, ':id' => $b['id']]);
        return ['bookingCode' => $bookingCode, 'status' => $nextStatus];
    }

    public function rejectBooking(string $bookingCode, string $reason = ''): array
    {
        $stmt = $this->pdo->prepare('SELECT id, status, notes FROM bookings WHERE booking_code = :code LIMIT 1');
        $stmt->execute([':code' => $bookingCode]);
        $b = $stmt->fetch();
        if (!$b) {
            throw new RuntimeException("Booking {$bookingCode} not found.");
        }
        if (in_array($b['status'], ['checked_in', 'checked_out', 'cancelled'], true)) {
            throw new RuntimeException('Cannot reject a booking in its current lifecycle state.');
        }

        $notes = trim((string) $b['notes'] . ($reason !== '' ? " [Rejected: {$reason}]" : ''));
        $this->pdo->prepare("UPDATE bookings SET status = 'rejected', notes = :notes WHERE id = :id")
            ->execute([':notes' => $notes, ':id' => $b['id']]);
        return ['bookingCode' => $bookingCode, 'status' => 'rejected'];
    }

    public function cancelBooking(string $bookingCode, string $reason = ''): array
    {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM bookings WHERE booking_code = :code FOR UPDATE');
            $stmt->execute([':code' => $bookingCode]);
            $b = $stmt->fetch();
            if (!$b) {
                throw new RuntimeException("Booking {$bookingCode} not found.");
            }
            if (in_array($b['status'], ['checked_out', 'cancelled', 'rejected'], true)) {
                throw new RuntimeException('Booking is already closed or cancelled.');
            }

            if ($b['status'] === 'checked_in') {
                $this->pdo->prepare('UPDATE properties SET current_occupancy = GREATEST(0, CAST(current_occupancy AS SIGNED) - :occ) WHERE id = :pid')
                    ->execute([':occ' => (int) $b['occupants'], ':pid' => $b['property_id']]);
            }

            $notes = trim((string) $b['notes'] . ($reason !== '' ? " [Cancelled: {$reason}]" : ''));
            $this->pdo->prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(), notes = :notes WHERE id = :id")
                ->execute([':notes' => $notes, ':id' => $b['id']]);

            $this->pdo->commit();
            return ['bookingCode' => $bookingCode, 'status' => 'cancelled'];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function checkIn(string $bookingCode): array
    {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM bookings WHERE booking_code = :code FOR UPDATE');
            $stmt->execute([':code' => $bookingCode]);
            $b = $stmt->fetch();
            if (!$b) {
                throw new RuntimeException("Booking {$bookingCode} not found.");
            }
            if (!in_array($b['status'], ['confirmed', 'approved_awaiting_payment'], true)) {
                throw new RuntimeException('Booking must be confirmed or approved before check-in.');
            }

            $propStmt = $this->pdo->prepare('SELECT id, max_occupants, current_occupancy FROM properties WHERE id = :pid FOR UPDATE');
            $propStmt->execute([':pid' => $b['property_id']]);
            $prop = $propStmt->fetch();
            $nextOcc = min((int) $prop['max_occupants'], (int) $prop['current_occupancy'] + (int) $b['occupants']);

            $this->pdo->prepare('UPDATE properties SET current_occupancy = :occ WHERE id = :pid')
                ->execute([':occ' => $nextOcc, ':pid' => $prop['id']]);
            $this->pdo->prepare("UPDATE bookings SET status = 'checked_in', checked_in_at = UTC_TIMESTAMP() WHERE id = :id")
                ->execute([':id' => $b['id']]);

            $this->pdo->commit();
            return ['bookingCode' => $bookingCode, 'status' => 'checked_in'];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function checkOut(string $bookingCode): array
    {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM bookings WHERE booking_code = :code FOR UPDATE');
            $stmt->execute([':code' => $bookingCode]);
            $b = $stmt->fetch();
            if (!$b) {
                throw new RuntimeException("Booking {$bookingCode} not found.");
            }
            if ($b['status'] !== 'checked_in') {
                throw new RuntimeException('Only checked-in residents can be checked out.');
            }

            $this->pdo->prepare('UPDATE properties SET current_occupancy = GREATEST(0, CAST(current_occupancy AS SIGNED) - :occ) WHERE id = :pid')
                ->execute([':occ' => (int) $b['occupants'], ':pid' => $b['property_id']]);
            $this->pdo->prepare("UPDATE bookings SET status = 'checked_out', checked_out_at = UTC_TIMESTAMP() WHERE id = :id")
                ->execute([':id' => $b['id']]);

            $this->pdo->commit();
            return ['bookingCode' => $bookingCode, 'status' => 'checked_out'];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function verifyPayment(string $bookingCode, array $payload, int $actorUserId, FinanceService $finance): array
    {
        $action = ($payload['decision'] ?? 'verify') === 'reject' ? 'reject' : 'verify';

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM bookings WHERE booking_code = :code FOR UPDATE');
            $stmt->execute([':code' => $bookingCode]);
            $b = $stmt->fetch();
            if (!$b) {
                throw new RuntimeException("Booking {$bookingCode} not found.");
            }

            if ($action === 'reject') {
                $this->pdo->prepare("UPDATE bookings SET payment_status = 'rejected' WHERE id = :id")
                    ->execute([':id' => $b['id']]);
                $this->pdo->commit();
                return ['bookingCode' => $bookingCode, 'paymentStatus' => 'rejected', 'status' => $b['status']];
            }

            $outstanding = (float) $b['outstanding_balance_pkr'];
            $amountPkr = isset($payload['amountPkr']) && (float) $payload['amountPkr'] > 0
                ? min($outstanding > 0 ? $outstanding : (float) $b['total_payable_pkr'], (float) $payload['amountPkr'])
                : ($outstanding > 0 ? $outstanding : (float) $b['total_payable_pkr']);

            if ($amountPkr <= 0) {
                throw new RuntimeException('No remaining payable balance to verify.');
            }

            $accountId = !empty($payload['accountId']) ? (int) $payload['accountId'] : 0;
            if ($accountId <= 0) {
                $accountId = (int) $this->pdo->query(
                    "SELECT id FROM financial_accounts WHERE is_liability_account = 0 AND is_active = 1 ORDER BY id ASC LIMIT 1"
                )->fetchColumn();
            }

            // Allocate verified payment toward security deposit liability first, then rent revenue
            $prevPaid = (float) $b['advance_paid_pkr'];
            $secRequired = (float) $b['security_deposit_pkr'];
            $secAlreadyFunded = min($prevPaid, $secRequired);
            $secRemainingToFund = max(0.0, $secRequired - $secAlreadyFunded);

            $depositPortion = min($amountPkr, $secRemainingToFund);
            $rentPortion = max(0.0, round($amountPkr - $depositPortion, 2));

            $sdStmt = $this->pdo->prepare('SELECT id FROM security_deposits WHERE booking_id = :bid LIMIT 1');
            $sdStmt->execute([':bid' => $b['id']]);
            $secDepId = $sdStmt->fetchColumn();

            $refs = $finance->postVerifiedBookingPayment(
                (int) $b['id'],
                (int) $b['customer_id'],
                $bookingCode,
                $accountId,
                $rentPortion,
                $depositPortion,
                $actorUserId,
                $secDepId !== false ? (int) $secDepId : null
            );

            $invoiceNumber = !empty($b['invoice_number']) ? (string) $b['invoice_number'] : $this->sequences->nextCode('PER-INV');
            $newPaid = round($prevPaid + $amountPkr, 2);
            $newOut = max(0.0, round((float) $b['total_payable_pkr'] - $newPaid, 2));
            $nextStatus = in_array($b['status'], ['pending_approval', 'approved_awaiting_payment'], true)
                ? 'confirmed'
                : (string) $b['status'];

            $this->pdo->prepare(
                "UPDATE bookings
                 SET invoice_number = :inv,
                     advance_paid_pkr = :adv,
                     outstanding_balance_pkr = :out,
                     payment_status = 'verified',
                     status = :st
                 WHERE id = :id"
            )->execute([
                ':inv' => $invoiceNumber,
                ':adv' => $newPaid,
                ':out' => $newOut,
                ':st' => $nextStatus,
                ':id' => $b['id'],
            ]);

            $this->pdo->commit();
            return array_merge([
                'bookingCode' => $bookingCode,
                'invoiceNumber' => $invoiceNumber,
                'paymentStatus' => 'verified',
                'status' => $nextStatus,
                'advancePaidPkr' => $newPaid,
                'outstandingBalancePkr' => $newOut,
            ], $refs);
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function attachPublicReceiptFile(string $bookingCode, string $token, string $fileUid, ?string $receiptRef = null): void
    {
        $stmt = $this->pdo->prepare('SELECT id, receipt_upload_token_hash FROM bookings WHERE booking_code = :code LIMIT 1');
        $stmt->execute([':code' => $bookingCode]);
        $row = $stmt->fetch();
        if (!$row || empty($row['receipt_upload_token_hash'])) {
            throw new RuntimeException('Receipt upload token unavailable.');
        }
        if (!hash_equals((string) $row['receipt_upload_token_hash'], hash('sha256', $token))) {
            throw new RuntimeException('Unauthorized receipt upload token.');
        }

        $this->pdo->prepare(
            "UPDATE bookings
             SET receipt_file_path = :fuid,
                 receipt_reference = COALESCE(:rref, receipt_reference),
                 payment_status = CASE WHEN payment_status = 'verified' THEN 'verified' ELSE 'receipt_uploaded' END
             WHERE id = :id"
        )->execute([
            ':fuid' => $fileUid,
            ':rref' => $receiptRef,
            ':id' => $row['id'],
        ]);
    }

    private function fetchOverlapSummary(int $propertyId, string $checkIn, string $checkOut, ?int $excludeBookingId): array
    {
        $sql = "SELECT COALESCE(SUM(occupants), 0) AS booked_occupants, COUNT(*) AS active_bookings
                FROM bookings
                WHERE property_id = :pid
                  AND status IN ('pending_approval','approved_awaiting_payment','confirmed','checked_in')
                  AND check_in_date < :checkout AND check_out_date > :checkin";
        $params = [
            ':pid' => $propertyId,
            ':checkin' => $checkIn,
            ':checkout' => $checkOut,
        ];
        if ($excludeBookingId !== null) {
            $sql .= ' AND id != :exid';
            $params[':exid'] = $excludeBookingId;
        }

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetch() ?: ['booked_occupants' => 0, 'active_bookings' => 0];
    }

    private function validateDates(string $checkInDate, string $checkOutDate): array
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $checkInDate) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $checkOutDate)) {
            throw new RuntimeException('Valid check-in and check-out dates (YYYY-MM-DD) are required.');
        }
        $inTs = strtotime($checkInDate . 'T00:00:00Z');
        $outTs = strtotime($checkOutDate . 'T00:00:00Z');
        if ($inTs === false || $outTs === false || $outTs <= $inTs) {
            throw new RuntimeException('Check-out date must be after check-in date.');
        }
        return [$inTs, $outTs];
    }
}
