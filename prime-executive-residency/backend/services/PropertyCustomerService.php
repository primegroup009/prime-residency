<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use RuntimeException;

final class PropertyCustomerService
{
    private const RESERVED_SLUGS = [
        'about-us', 'apartments', 'rooms', 'properties', 'gallery',
        'special-offers', 'contact-us', 'terms-of-service', 'online-booking',
        'booking-confirmation', 'facilities', 'per-management-access', 'api', 'assets',
    ];

    public function __construct(
        private readonly PDO $pdo,
        private readonly SequenceGenerator $sequences
    ) {}

    public function listProperties(bool $includeArchived = true): array
    {
        if ($includeArchived) {
            return $this->pdo->query('SELECT * FROM properties ORDER BY id ASC')->fetchAll();
        }
        return $this->pdo->query('SELECT * FROM properties WHERE archived_at IS NULL ORDER BY id ASC')->fetchAll();
    }

    public function createProperty(array $payload): array
    {
        $name = trim((string) ($payload['name'] ?? ''));
        if (strlen($name) < 2) {
            throw new RuntimeException('Property name is required.');
        }

        $rawSlug = trim((string) ($payload['slug'] ?? ''));
        if ($rawSlug === '') {
            $rawSlug = strtolower(preg_replace('/[^a-z0-9]+/i', '-', $name) ?: '');
        }
        $slug = trim(strtolower((string) preg_replace('/[^a-z0-9-]+/', '-', $rawSlug)), '-');
        if ($slug === '' || in_array($slug, self::RESERVED_SLUGS, true)) {
            throw new RuntimeException('Invalid or reserved property URL slug.');
        }

        $code = strtoupper(trim((string) ($payload['code'] ?? '')));
        if ($code === '') {
            $code = 'PROP-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        }

        $category = in_array($payload['category'] ?? '', ['furnished_apartment', 'shared_apartment', 'single_room'], true)
            ? (string) $payload['category']
            : 'furnished_apartment';
        $genderPolicy = in_array($payload['genderPolicy'] ?? '', ['any', 'female', 'male'], true)
            ? (string) $payload['genderPolicy']
            : 'any';
        $bookingMode = ($payload['bookingMode'] ?? 'approval_required') === 'instant' ? 'instant' : 'approval_required';
        $pricingModel = ($payload['pricingModel'] ?? 'per_unit') === 'per_person' ? 'per_person' : 'per_unit';

        $durations = array_values(array_intersect(
            ['daily', 'weekly', 'monthly'],
            array_map('strval', (array) ($payload['supportedDurations'] ?? ['monthly']))
        ));
        if ($durations === []) {
            $durations = ['monthly'];
        }

        $heroImage = trim((string) ($payload['heroImage'] ?? '/assets/images/apartment-executive-suite.jpg'));
        $gallery = array_values(array_filter(array_map('strval', (array) ($payload['galleryImages'] ?? [])), static fn ($v) => trim($v) !== ''));
        $amenities = array_values(array_filter(array_map('strval', (array) ($payload['amenities'] ?? [])), static fn ($v) => trim($v) !== ''));

        $minOcc = max(1, (int) ($payload['minOccupants'] ?? 1));
        $maxOcc = max($minOcc, (int) ($payload['maxOccupants'] ?? 4));
        $curOcc = max(0, min($maxOcc, (int) ($payload['currentOccupancy'] ?? 0)));

        $stmt = $this->pdo->prepare(
            'INSERT INTO properties (
                code, slug, name, category, floor_label, gender_policy, booking_mode, pricing_model,
                supported_durations_json, min_daily_rate_pkr, max_daily_rate_pkr, default_weekly_rate_pkr,
                min_monthly_rate_pkr, security_deposit_pkr, min_occupants, max_occupants, current_occupancy,
                attached_bath, furnished, amenities_json, summary, seo_title, seo_description, description,
                hero_image, gallery_images_json, is_active
             ) VALUES (
                :code, :slug, :name, :cat, :floor, :gender, :bmode, :pmodel,
                :durs, :mind, :maxd, :wk,
                :mo, :sec, :minocc, :maxocc, :curocc,
                :bath, :furn, :amen, :sum, :stitle, :sdesc, :descr,
                :hero, :gal, :active
             )'
        );
        $stmt->execute([
            ':code' => $code,
            ':slug' => $slug,
            ':name' => $name,
            ':cat' => $category,
            ':floor' => trim((string) ($payload['floorLabel'] ?? 'Floor 1')),
            ':gender' => $genderPolicy,
            ':bmode' => $bookingMode,
            ':pmodel' => $pricingModel,
            ':durs' => json_encode($durations, JSON_THROW_ON_ERROR),
            ':mind' => isset($payload['minDailyRatePkr']) && $payload['minDailyRatePkr'] !== '' ? (float) $payload['minDailyRatePkr'] : null,
            ':maxd' => isset($payload['maxDailyRatePkr']) && $payload['maxDailyRatePkr'] !== '' ? (float) $payload['maxDailyRatePkr'] : null,
            ':wk' => isset($payload['defaultWeeklyRatePkr']) && $payload['defaultWeeklyRatePkr'] !== '' ? (float) $payload['defaultWeeklyRatePkr'] : null,
            ':mo' => isset($payload['minMonthlyRatePkr']) && $payload['minMonthlyRatePkr'] !== '' ? (float) $payload['minMonthlyRatePkr'] : null,
            ':sec' => max(0.0, (float) ($payload['securityDepositPkr'] ?? 0)),
            ':minocc' => $minOcc,
            ':maxocc' => $maxOcc,
            ':curocc' => $curOcc,
            ':bath' => array_key_exists('attachedBath', $payload) ? (!empty($payload['attachedBath']) ? 1 : 0) : 1,
            ':furn' => array_key_exists('furnished', $payload) ? (!empty($payload['furnished']) ? 1 : 0) : 1,
            ':amen' => json_encode($amenities, JSON_THROW_ON_ERROR),
            ':sum' => substr(trim((string) ($payload['summary'] ?? $name)), 0, 280),
            ':stitle' => !empty($payload['seoTitle']) ? substr(trim((string) $payload['seoTitle']), 0, 180) : null,
            ':sdesc' => !empty($payload['seoDescription']) ? substr(trim((string) $payload['seoDescription']), 0, 320) : null,
            ':descr' => trim((string) ($payload['description'] ?? $name)),
            ':hero' => $heroImage,
            ':gal' => json_encode($gallery, JSON_THROW_ON_ERROR),
            ':active' => array_key_exists('isActive', $payload) ? (!empty($payload['isActive']) ? 1 : 0) : 1,
        ]);

        return [
            'id' => (int) $this->pdo->lastInsertId(),
            'slug' => $slug,
        ];
    }

    public function updateProperty(int $id, array $payload): void
    {
        $stmt = $this->pdo->prepare('SELECT * FROM properties WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            throw new RuntimeException('Property record not found.');
        }

        $slug = (string) $existing['slug'];
        if (!empty($payload['slug'])) {
            $candidate = trim(strtolower((string) preg_replace('/[^a-z0-9-]+/', '-', (string) $payload['slug'])), '-');
            if ($candidate === '' || in_array($candidate, self::RESERVED_SLUGS, true)) {
                throw new RuntimeException('Invalid or reserved property URL slug.');
            }
            $slug = $candidate;
        }

        $durations = isset($payload['supportedDurations']) && is_array($payload['supportedDurations'])
            ? array_values(array_intersect(['daily', 'weekly', 'monthly'], array_map('strval', $payload['supportedDurations'])))
            : (json_decode((string) $existing['supported_durations_json'], true) ?: ['monthly']);
        if ($durations === []) {
            $durations = ['monthly'];
        }

        $amenities = isset($payload['amenities']) && is_array($payload['amenities'])
            ? array_values(array_filter(array_map('strval', $payload['amenities']), static fn ($v) => trim($v) !== ''))
            : (json_decode((string) $existing['amenities_json'], true) ?: []);

        $gallery = isset($payload['galleryImages']) && is_array($payload['galleryImages'])
            ? array_values(array_filter(array_map('strval', $payload['galleryImages']), static fn ($v) => trim($v) !== ''))
            : (json_decode((string) $existing['gallery_images_json'], true) ?: []);

        $minOcc = array_key_exists('minOccupants', $payload) ? max(1, (int) $payload['minOccupants']) : (int) $existing['min_occupants'];
        $maxOcc = array_key_exists('maxOccupants', $payload) ? max($minOcc, (int) $payload['maxOccupants']) : (int) $existing['max_occupants'];
        $curOcc = array_key_exists('currentOccupancy', $payload)
            ? max(0, min($maxOcc, (int) $payload['currentOccupancy']))
            : (int) $existing['current_occupancy'];

        $isActive = array_key_exists('isActive', $payload) ? (!empty($payload['isActive']) ? 1 : 0) : (int) $existing['is_active'];

        $upd = $this->pdo->prepare(
            'UPDATE properties
             SET slug = :slug,
                 name = :name,
                 category = :cat,
                 floor_label = :floor,
                 gender_policy = :gender,
                 booking_mode = :bmode,
                 pricing_model = :pmodel,
                 supported_durations_json = :durs,
                 min_daily_rate_pkr = :mind,
                 max_daily_rate_pkr = :maxd,
                 default_weekly_rate_pkr = :wk,
                 min_monthly_rate_pkr = :mo,
                 security_deposit_pkr = :sec,
                 min_occupants = :minocc,
                 max_occupants = :maxocc,
                 current_occupancy = :curocc,
                 attached_bath = :bath,
                 furnished = :furn,
                 amenities_json = :amen,
                 summary = :sum,
                 seo_title = :stitle,
                 seo_description = :sdesc,
                 description = :descr,
                 hero_image = :hero,
                 gallery_images_json = :gal,
                 is_active = :active,
                 archived_at = CASE WHEN :restore_flag = 1 THEN NULL ELSE archived_at END
             WHERE id = :id'
        );
        $upd->execute([
            ':slug' => $slug,
            ':name' => trim((string) ($payload['name'] ?? $existing['name'])),
            ':cat' => in_array($payload['category'] ?? '', ['furnished_apartment', 'shared_apartment', 'single_room'], true)
                ? (string) $payload['category']
                : (string) $existing['category'],
            ':floor' => trim((string) ($payload['floorLabel'] ?? $existing['floor_label'])),
            ':gender' => in_array($payload['genderPolicy'] ?? '', ['any', 'female', 'male'], true)
                ? (string) $payload['genderPolicy']
                : (string) $existing['gender_policy'],
            ':bmode' => isset($payload['bookingMode'])
                ? (($payload['bookingMode'] === 'instant') ? 'instant' : 'approval_required')
                : (string) $existing['booking_mode'],
            ':pmodel' => isset($payload['pricingModel'])
                ? (($payload['pricingModel'] === 'per_person') ? 'per_person' : 'per_unit')
                : (string) $existing['pricing_model'],
            ':durs' => json_encode($durations, JSON_THROW_ON_ERROR),
            ':mind' => array_key_exists('minDailyRatePkr', $payload)
                ? ($payload['minDailyRatePkr'] !== null && $payload['minDailyRatePkr'] !== '' ? (float) $payload['minDailyRatePkr'] : null)
                : $existing['min_daily_rate_pkr'],
            ':maxd' => array_key_exists('maxDailyRatePkr', $payload)
                ? ($payload['maxDailyRatePkr'] !== null && $payload['maxDailyRatePkr'] !== '' ? (float) $payload['maxDailyRatePkr'] : null)
                : $existing['max_daily_rate_pkr'],
            ':wk' => array_key_exists('defaultWeeklyRatePkr', $payload)
                ? ($payload['defaultWeeklyRatePkr'] !== null && $payload['defaultWeeklyRatePkr'] !== '' ? (float) $payload['defaultWeeklyRatePkr'] : null)
                : $existing['default_weekly_rate_pkr'],
            ':mo' => array_key_exists('minMonthlyRatePkr', $payload)
                ? ($payload['minMonthlyRatePkr'] !== null && $payload['minMonthlyRatePkr'] !== '' ? (float) $payload['minMonthlyRatePkr'] : null)
                : $existing['min_monthly_rate_pkr'],
            ':sec' => array_key_exists('securityDepositPkr', $payload)
                ? max(0.0, (float) $payload['securityDepositPkr'])
                : (float) $existing['security_deposit_pkr'],
            ':minocc' => $minOcc,
            ':maxocc' => $maxOcc,
            ':curocc' => $curOcc,
            ':bath' => array_key_exists('attachedBath', $payload) ? (!empty($payload['attachedBath']) ? 1 : 0) : (int) $existing['attached_bath'],
            ':furn' => array_key_exists('furnished', $payload) ? (!empty($payload['furnished']) ? 1 : 0) : (int) $existing['furnished'],
            ':amen' => json_encode($amenities, JSON_THROW_ON_ERROR),
            ':sum' => substr(trim((string) ($payload['summary'] ?? $existing['summary'])), 0, 280),
            ':stitle' => array_key_exists('seoTitle', $payload)
                ? ($payload['seoTitle'] ? substr(trim((string) $payload['seoTitle']), 0, 180) : null)
                : $existing['seo_title'],
            ':sdesc' => array_key_exists('seoDescription', $payload)
                ? ($payload['seoDescription'] ? substr(trim((string) $payload['seoDescription']), 0, 320) : null)
                : $existing['seo_description'],
            ':descr' => trim((string) ($payload['description'] ?? $existing['description'])),
            ':hero' => trim((string) ($payload['heroImage'] ?? $existing['hero_image'])),
            ':gal' => json_encode($gallery, JSON_THROW_ON_ERROR),
            ':active' => $isActive,
            ':restore_flag' => $isActive === 1 ? 1 : 0,
            ':id' => $id,
        ]);
    }

    public function archiveProperty(int $id): void
    {
        $this->pdo->prepare('UPDATE properties SET is_active = 0, archived_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':id' => $id]);
    }

    public function listCustomers(string $search = '', int $limit = 100, int $offset = 0): array
    {
        $limit = max(1, min(250, $limit));
        $offset = max(0, $offset);
        $trimmed = trim($search);

        if ($trimmed !== '') {
            $like = '%' . $trimmed . '%';
            $cntStmt = $this->pdo->prepare(
                'SELECT COUNT(*) FROM customers WHERE customer_code LIKE :s1 OR full_name LIKE :s2 OR phone LIKE :s3'
            );
            $cntStmt->execute([':s1' => $like, ':s2' => $like, ':s3' => $like]);
            $total = (int) $cntStmt->fetchColumn();

            $stmt = $this->pdo->prepare(
                'SELECT * FROM customers
                 WHERE customer_code LIKE :s1 OR full_name LIKE :s2 OR phone LIKE :s3
                 ORDER BY id DESC LIMIT :lim OFFSET :off'
            );
            $stmt->bindValue(':s1', $like);
            $stmt->bindValue(':s2', $like);
            $stmt->bindValue(':s3', $like);
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();
        } else {
            $total = (int) $this->pdo->query('SELECT COUNT(*) FROM customers')->fetchColumn();
            $stmt = $this->pdo->prepare('SELECT * FROM customers ORDER BY id DESC LIMIT :lim OFFSET :off');
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();
        }

        return ['customers' => $rows, 'total' => $total];
    }

    public function createCustomer(array $payload): array
    {
        $fullName = trim((string) ($payload['fullName'] ?? ''));
        $phone = trim((string) ($payload['phone'] ?? ''));
        $email = !empty($payload['email']) ? trim((string) $payload['email']) : null;

        if (strlen($fullName) < 2) {
            throw new RuntimeException('Customer full name must be at least 2 characters.');
        }
        if (!preg_match('/^[+\d\s()-]{7,24}$/', $phone)) {
            throw new RuntimeException('Please provide a valid phone number.');
        }
        if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new RuntimeException('Please enter a valid email address.');
        }

        $gender = in_array($payload['gender'] ?? '', ['male', 'female', 'unspecified'], true)
            ? (string) $payload['gender']
            : 'unspecified';

        $code = $this->sequences->nextCode('PER-CUS');
        $stmt = $this->pdo->prepare(
            'INSERT INTO customers (customer_code, full_name, email, phone, cnic_or_passport, gender, is_guest_booking, emergency_contact)
             VALUES (:code, :name, :email, :phone, :cnic, :gender, 0, :emerg)'
        );
        $stmt->execute([
            ':code' => $code,
            ':name' => substr($fullName, 0, 150),
            ':email' => $email ? substr($email, 0, 190) : null,
            ':phone' => substr($phone, 0, 32),
            ':cnic' => !empty($payload['cnicOrPassport']) ? substr(trim((string) $payload['cnicOrPassport']), 0, 64) : null,
            ':gender' => $gender,
            ':emerg' => !empty($payload['emergencyContact']) ? substr(trim((string) $payload['emergencyContact']), 0, 150) : null,
        ]);

        return [
            'id' => (int) $this->pdo->lastInsertId(),
            'customerCode' => $code,
        ];
    }

    public function updateCustomer(string $customerCode, array $payload): void
    {
        $stmt = $this->pdo->prepare('SELECT * FROM customers WHERE customer_code = :code LIMIT 1');
        $stmt->execute([':code' => $customerCode]);
        $existing = $stmt->fetch();
        if (!$existing) {
            throw new RuntimeException('Customer record not found.');
        }

        $fullName = array_key_exists('fullName', $payload) ? trim((string) $payload['fullName']) : (string) $existing['full_name'];
        $phone = array_key_exists('phone', $payload) ? trim((string) $payload['phone']) : (string) $existing['phone'];
        $email = array_key_exists('email', $payload)
            ? (!empty($payload['email']) ? trim((string) $payload['email']) : null)
            : $existing['email'];

        if (strlen($fullName) < 2) {
            throw new RuntimeException('Customer full name must be at least 2 characters.');
        }
        if (!preg_match('/^[+\d\s()-]{7,24}$/', $phone)) {
            throw new RuntimeException('Please provide a valid phone number.');
        }
        if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new RuntimeException('Please enter a valid email address.');
        }

        $gender = array_key_exists('gender', $payload) && in_array($payload['gender'], ['male', 'female', 'unspecified'], true)
            ? (string) $payload['gender']
            : (string) $existing['gender'];

        $upd = $this->pdo->prepare(
            'UPDATE customers
             SET full_name = :name, email = :email, phone = :phone,
                 cnic_or_passport = :cnic, gender = :gender, emergency_contact = :emerg
             WHERE customer_code = :code'
        );
        $upd->execute([
            ':name' => substr($fullName, 0, 150),
            ':email' => $email ? substr((string) $email, 0, 190) : null,
            ':phone' => substr($phone, 0, 32),
            ':cnic' => array_key_exists('cnicOrPassport', $payload)
                ? (!empty($payload['cnicOrPassport']) ? substr(trim((string) $payload['cnicOrPassport']), 0, 64) : null)
                : $existing['cnic_or_passport'],
            ':gender' => $gender,
            ':emerg' => array_key_exists('emergencyContact', $payload)
                ? (!empty($payload['emergencyContact']) ? substr(trim((string) $payload['emergencyContact']), 0, 150) : null)
                : $existing['emergency_contact'],
            ':code' => $customerCode,
        ]);
    }

    public function getCustomerHistory(string $customerCode): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM customers WHERE customer_code = :code LIMIT 1');
        $stmt->execute([':code' => $customerCode]);
        $customer = $stmt->fetch();
        if (!$customer) {
            throw new RuntimeException("Customer {$customerCode} not found.");
        }
        $cid = (int) $customer['id'];

        $bkgStmt = $this->pdo->prepare(
            'SELECT b.*, c.customer_code, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                    p.name AS property_name, p.slug AS property_slug, sd.security_code
             FROM bookings b
             JOIN customers c ON c.id = b.customer_id
             JOIN properties p ON p.id = b.property_id
             LEFT JOIN security_deposits sd ON sd.booking_id = b.id
             WHERE b.customer_id = :cid
             ORDER BY b.id DESC'
        );
        $bkgStmt->execute([':cid' => $cid]);

        $depStmt = $this->pdo->prepare(
            'SELECT sd.*, b.booking_code, c.customer_code, c.full_name AS customer_name, p.name AS property_name
             FROM security_deposits sd
             JOIN bookings b ON b.id = sd.booking_id
             JOIN customers c ON c.id = sd.customer_id
             JOIN properties p ON p.id = b.property_id
             WHERE sd.customer_id = :cid
             ORDER BY sd.id DESC'
        );
        $depStmt->execute([':cid' => $cid]);

        $txnStmt = $this->pdo->prepare(
            'SELECT lt.*, fa.name AS account_name, c.customer_code, b.booking_code, sd.security_code,
                    u.email AS created_by_email, au.email AS approved_by_email
             FROM ledger_transactions lt
             JOIN financial_accounts fa ON fa.id = lt.account_id
             LEFT JOIN customers c ON c.id = lt.customer_id
             LEFT JOIN bookings b ON b.id = lt.booking_id
             LEFT JOIN security_deposits sd ON sd.id = lt.security_deposit_id
             LEFT JOIN users u ON u.id = lt.created_by_user_id
             LEFT JOIN users au ON au.id = lt.approved_by_user_id
             WHERE lt.customer_id = :cid
             ORDER BY lt.occurred_at DESC, lt.id DESC'
        );
        $txnStmt->execute([':cid' => $cid]);

        return [
            'customer' => $customer,
            'bookings' => $bkgStmt->fetchAll(),
            'deposits' => $depStmt->fetchAll(),
            'transactions' => $txnStmt->fetchAll(),
        ];
    }
}
