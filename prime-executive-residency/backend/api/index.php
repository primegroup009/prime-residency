<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/Database.php';
require_once __DIR__ . '/../services/Response.php';
require_once __DIR__ . '/../services/SecurityService.php';
require_once __DIR__ . '/../services/RbacService.php';
require_once __DIR__ . '/../services/SequenceGenerator.php';
require_once __DIR__ . '/../services/OfferPricingService.php';
require_once __DIR__ . '/../services/FinanceService.php';
require_once __DIR__ . '/../services/BookingService.php';
require_once __DIR__ . '/../services/PropertyCustomerService.php';
require_once __DIR__ . '/../services/CmsDeploymentService.php';

use Per\Config\Database;
use Per\Config\Env;
use Per\Services\BookingService;
use Per\Services\CmsDeploymentService;
use Per\Services\FinanceService;
use Per\Services\PropertyCustomerService;
use Per\Services\RbacService;
use Per\Services\Response;
use Per\Services\SecurityService;
use Per\Services\SequenceGenerator;

Env::load(dirname(__DIR__) . '/.env');
Response::applyCorsAndSecurityHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route = trim((string) ($_GET['route'] ?? ''), '/');
$rawBody = file_get_contents('php://input') ?: '{}';
$body = json_decode($rawBody, true);
if (!is_array($body)) {
    $body = [];
}

try {
    $pdo = Database::connection();
} catch (\Throwable $e) {
    Response::error('DB_UNAVAILABLE', $e->getMessage(), 503);
}

$security = new SecurityService($pdo);
$rbac = new RbacService($pdo);
$sequences = new SequenceGenerator($pdo);
$finance = new FinanceService($pdo, $sequences);
$bookingService = new BookingService($pdo, $sequences);
$propCustService = new PropertyCustomerService($pdo, $sequences);
$cmsService = new CmsDeploymentService(
    $pdo,
    dirname(__DIR__) . '/storage/cms',
    dirname(__DIR__) . '/backups/cms'
);
$uploadsStorageDir = dirname(__DIR__) . '/storage/uploads';

// ---------------------------------------------------------------------------
// 1. PUBLIC ENDPOINTS
// ---------------------------------------------------------------------------

if ($method === 'GET' && $route === 'v1/public/health') {
    Response::success(['status' => 'healthy', 'service' => 'prime-executive-residency-api']);
}

if ($method === 'GET' && $route === 'v1/public/sitemap.xml') {
    $baseUrl = Env::get('APP_URL', 'https://primeexecutiveresidency.com');
    Response::raw($cmsService->buildSitemapXml($baseUrl), 'application/xml; charset=utf-8');
}

if ($method === 'GET' && $route === 'v1/public/robots.txt') {
    $baseUrl = Env::get('APP_URL', 'https://primeexecutiveresidency.com');
    $policy = $security->getSecurityPolicy();
    Response::raw($cmsService->buildRobotsTxt($baseUrl, (string) $policy['portalRouteSlug']), 'text/plain; charset=utf-8');
}

if ($method === 'GET' && $route === 'v1/public/site') {
    $settingsRow = $pdo->query("SELECT setting_value_json FROM cms_site_settings WHERE setting_key = 'site_config' LIMIT 1")->fetch();
    $themeRow = $pdo->query('SELECT theme_json FROM cms_theme_versions WHERE is_published = 1 ORDER BY id DESC LIMIT 1')->fetch();
    $mediaRows = $pdo->query('SELECT id, media_uid, title, media_url, media_type, alt_text, description, is_cover, sort_order FROM cms_media_library WHERE is_public = 1 ORDER BY sort_order ASC, id ASC')->fetchAll();
    $redirects = $pdo->query('SELECT id, from_path, to_path, status_code FROM cms_seo_redirects ORDER BY id ASC')->fetchAll();

    Response::success([
        'siteConfig' => $settingsRow ? json_decode((string) $settingsRow['setting_value_json'], true) : null,
        'theme' => $themeRow ? json_decode((string) $themeRow['theme_json'], true) : null,
        'media' => $mediaRows,
        'redirects' => $redirects,
    ]);
}

if ($method === 'GET' && $route === 'v1/public/properties') {
    $rows = $pdo->query(
        'SELECT id, code, slug, name, category, floor_label, gender_policy, booking_mode, pricing_model,
                supported_durations_json, min_daily_rate_pkr, max_daily_rate_pkr, default_weekly_rate_pkr,
                min_monthly_rate_pkr, security_deposit_pkr, min_occupants, max_occupants, current_occupancy,
                attached_bath, furnished, amenities_json, summary, seo_title, seo_description, description,
                hero_image, gallery_images_json
         FROM properties WHERE is_active = 1 AND archived_at IS NULL ORDER BY id ASC'
    )->fetchAll();
    Response::success(['properties' => $rows]);
}

if ($method === 'GET' && preg_match('#^v1/public/properties/([a-z0-9-]+)$#', $route, $m) === 1) {
    $stmt = $pdo->prepare(
        'SELECT id, code, slug, name, category, floor_label, gender_policy, booking_mode, pricing_model,
                supported_durations_json, min_daily_rate_pkr, max_daily_rate_pkr, default_weekly_rate_pkr,
                min_monthly_rate_pkr, security_deposit_pkr, min_occupants, max_occupants, current_occupancy,
                attached_bath, furnished, amenities_json, summary, seo_title, seo_description, description,
                hero_image, gallery_images_json
         FROM properties WHERE slug = :slug AND is_active = 1 AND archived_at IS NULL LIMIT 1'
    );
    $stmt->execute([':slug' => $m[1]]);
    $prop = $stmt->fetch();
    if (!$prop) {
        Response::error('PROPERTY_NOT_FOUND', 'Property not found.', 404);
    }
    Response::success(['property' => $prop]);
}

if ($method === 'GET' && $route === 'v1/public/bookings/availability') {
    $propertyId = (int) ($_GET['propertyId'] ?? 0);
    $checkIn = (string) ($_GET['checkInDate'] ?? '');
    $checkOut = (string) ($_GET['checkOutDate'] ?? '');
    $occupants = max(1, (int) ($_GET['occupants'] ?? 1));
    try {
        $avail = $bookingService->checkAvailability($propertyId, $checkIn, $checkOut, $occupants);
        Response::success($avail);
    } catch (\Throwable $e) {
        Response::error('INVALID_DATES', $e->getMessage(), 422);
    }
}

if ($method === 'GET' && $route === 'v1/public/reviews') {
    $rows = $pdo->query(
        'SELECT id, guest_name, rating, review_text, stay_unit_label, review_date
         FROM guest_reviews WHERE is_published = 1 AND is_approved = 1
         ORDER BY review_date DESC, id DESC'
    )->fetchAll();
    Response::success(['reviews' => $rows]);
}

if ($method === 'GET' && $route === 'v1/public/offers') {
    $stmt = $pdo->prepare(
        'SELECT id, slug, title, description, banner_image_url, applicable_property_ids_json,
                discount_type, discount_value, promo_price_pkr, start_date, expiry_date, terms_text
         FROM seasonal_offers
         WHERE is_enabled = 1 AND is_published = 1 AND start_date <= UTC_DATE() AND expiry_date >= UTC_DATE()
         ORDER BY start_date ASC, id DESC'
    );
    $stmt->execute();
    Response::success(['offers' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $route === 'v1/public/bookings') {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    if ($security->isPublicSubmissionRateLimited($ip, 15)) {
        Response::error('RATE_LIMITED', 'Too many booking requests submitted recently. Please call +92 307 7861687 for immediate assistance.', 429);
    }
    try {
        $result = $bookingService->createBooking($body, false);
        $security->writeAuditLog(null, 'public-guest', 'booking.created', 'booking', $result['bookingCode'], 'Public booking submitted');
        Response::success($result, 201);
    } catch (\Throwable $e) {
        Response::error('BOOKING_REJECTED', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/public/bookings/receipt-upload') {
    $bookingCode = trim((string) ($_POST['bookingCode'] ?? ''));
    $token = trim((string) ($_POST['token'] ?? ''));
    $receiptRef = !empty($_POST['receiptReference']) ? trim((string) $_POST['receiptReference']) : null;
    if ($bookingCode === '' || $token === '' || empty($_FILES['receipt'])) {
        Response::error('INVALID_UPLOAD', 'Booking code, upload token, and receipt file are required.', 422);
    }
    try {
        $chk = $pdo->prepare('SELECT receipt_upload_token_hash FROM bookings WHERE booking_code = :code LIMIT 1');
        $chk->execute([':code' => $bookingCode]);
        $tokHash = (string) ($chk->fetchColumn() ?: '');
        if ($tokHash === '' || !ctype_xdigit($token) || !hash_equals($tokHash, hash('sha256', $token))) {
            Response::error('UNAUTHORIZED_UPLOAD', 'Invalid or expired receipt upload authorization.', 403);
        }
        $fileMeta = $security->storeUploadedFile($_FILES['receipt'], 'receipt', $uploadsStorageDir, false, 'booking', $bookingCode, null);
        $bookingService->attachPublicReceiptFile($bookingCode, $token, $fileMeta['fileUid'], $receiptRef);
        $security->writeAuditLog(null, 'public-guest', 'booking.receipt_uploaded', 'booking', $bookingCode, 'Guest uploaded payment receipt');
        Response::success($fileMeta, 201);
    } catch (\Throwable $e) {
        Response::error('UPLOAD_FAILED', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/public/inquiries') {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    if ($security->isPublicSubmissionRateLimited($ip, 10)) {
        Response::error('RATE_LIMITED', 'Too many inquiry messages submitted. Please contact us at +92 307 7861687.', 429);
    }
    $fullName = trim((string) ($body['fullName'] ?? ''));
    $phone = trim((string) ($body['phone'] ?? ''));
    $email = !empty($body['email']) ? trim((string) $body['email']) : null;
    $subject = trim((string) ($body['subject'] ?? 'Accommodation Inquiry'));
    $message = trim((string) ($body['message'] ?? ''));

    if (strlen($fullName) < 2 || !preg_match('/^[+\d\s()-]{7,24}$/', $phone) || strlen($message) < 8) {
        Response::error('INVALID_INQUIRY', 'Please provide your name, valid phone number, and message (at least 8 characters).', 422);
    }
    if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        Response::error('INVALID_EMAIL', 'Please enter a valid email address.', 422);
    }

    $code = $sequences->nextCode('PER-INQ');
    $stmt = $pdo->prepare(
        'INSERT INTO contact_inquiries (inquiry_code, full_name, phone, email, subject, message, preferred_property_id, ip_address)
         VALUES (:code, :name, :phone, :email, :sub, :msg, :pid, :ip)'
    );
    $stmt->execute([
        ':code' => $code,
        ':name' => substr($fullName, 0, 150),
        ':phone' => substr($phone, 0, 32),
        ':email' => $email ? substr($email, 0, 190) : null,
        ':sub' => substr($subject, 0, 180),
        ':msg' => substr($message, 0, 2000),
        ':pid' => !empty($body['preferredPropertyId']) ? (int) $body['preferredPropertyId'] : null,
        ':ip' => $ip,
    ]);
    $security->writeAuditLog(null, $email ?? 'public-guest', 'inquiry.created', 'inquiry', $code, "Inquiry submitted: {$subject}");
    Response::success(['inquiryCode' => $code], 201);
}

if ($method === 'GET' && preg_match('#^v1/public/files/([a-f0-9]{32})$#', $route, $m) === 1) {
    $stmt = $pdo->prepare('SELECT stored_path, mime_type, original_name FROM uploaded_files WHERE file_uid = :uid AND is_public = 1 LIMIT 1');
    $stmt->execute([':uid' => $m[1]]);
    $file = $stmt->fetch();
    if (!$file) {
        Response::error('NOT_FOUND', 'Public media file not found.', 404);
    }
    Response::streamFile($uploadsStorageDir . '/' . $file['stored_path'], (string) $file['mime_type'], (string) $file['original_name']);
}

// ---------------------------------------------------------------------------
// 2. AUTHENTICATION ROUTES
// ---------------------------------------------------------------------------

if ($method === 'GET' && $route === 'v1/auth/portal-entry') {
    $candidate = '/' . trim((string) ($_GET['path'] ?? ''), '/');
    $policy = $security->getSecurityPolicy();
    $configuredSlug = '/' . trim((string) ($policy['portalRouteSlug'] ?? '/per-management-access'), '/');
    $matches = hash_equals(strtolower($configuredSlug), strtolower($candidate));
    if (!$matches) {
        Response::success(['isPortalRoute' => false, 'setupPending' => false]);
    }
    $pendingStmt = $pdo->query('SELECT email FROM users WHERE is_super_admin = 1 AND is_active = 1 AND password_hash IS NULL ORDER BY id ASC LIMIT 1');
    $pendingEmail = $pendingStmt ? $pendingStmt->fetchColumn() : false;
    Response::success([
        'isPortalRoute' => true,
        'setupPending' => is_string($pendingEmail) && $pendingEmail !== '',
        'primaryAdminEmail' => is_string($pendingEmail) ? $pendingEmail : null,
    ]);
}

if ($method === 'POST' && $route === 'v1/auth/first-time-setup') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $newPassword = (string) ($body['password'] ?? '');
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';

    if ($security->isRateLimited($email !== '' ? $email : 'first-time-setup', $ip)) {
        Response::error('RATE_LIMITED', 'Too many failed attempts. Please contact your administrator.', 429);
    }

    $pwErr = $security->validatePasswordStrength($newPassword);
    if ($pwErr !== null) {
        Response::error('WEAK_PASSWORD', $pwErr, 422);
    }

    $stmt = $pdo->prepare('SELECT id, email, full_name, password_hash FROM users WHERE email = :email AND is_super_admin = 1 AND is_active = 1 LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if (!$user || $user['password_hash'] !== null) {
        $security->recordLoginAttempt($email, $ip, false);
        Response::error('SETUP_LOCKED', 'Initial setup already completed or unauthorized. Please contact your administrator.', 403);
    }

    $hash = $security->hashPassword($newPassword);
    $upd = $pdo->prepare('UPDATE users SET password_hash = :hash, must_change_password = 0, password_changed_at = UTC_TIMESTAMP() WHERE id = :id AND password_hash IS NULL');
    $upd->execute([':hash' => $hash, ':id' => $user['id']]);
    if ($upd->rowCount() === 0) {
        Response::error('SETUP_LOCKED', 'Initial setup already completed. Please sign in.', 409);
    }

    $security->recordLoginAttempt($email, $ip, true);
    $session = $security->createSession((int) $user['id'], 'Initial Setup Browser', $ip, $_SERVER['HTTP_USER_AGENT'] ?? '');
    $security->writeAuditLog((int) $user['id'], $email, 'auth.first_time_setup', 'user', $email, 'Completed initial Super Admin credential claim');

    Response::success([
        'user' => [
            'id' => (int) $user['id'],
            'email' => $email,
            'fullName' => $user['full_name'],
            'isSuperAdmin' => true,
            'mustChangePassword' => false,
            'permissions' => $rbac->getEffectivePermissions((int) $user['id'], true),
        ],
        'csrfToken' => $session['csrfToken'],
    ]);
}

if ($method === 'POST' && $route === 'v1/auth/login') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';

    if ($security->isRateLimited($email, $ip)) {
        Response::error('RATE_LIMITED', 'Too many failed attempts. Please contact your administrator.', 429);
    }

    $stmt = $pdo->prepare('SELECT id, email, full_name, password_hash, is_super_admin, is_active, must_change_password FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();

    if (!$user || !(bool) $user['is_active'] || $user['password_hash'] === null || !$security->verifyPassword($password, (string) $user['password_hash'])) {
        $security->recordLoginAttempt($email, $ip, false);
        Response::error('INVALID_CREDENTIALS', 'Invalid email or password. Please contact your administrator.', 401);
    }

    $security->recordLoginAttempt($email, $ip, true);
    $pdo->prepare('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = :id')->execute([':id' => $user['id']]);
    $session = $security->createSession((int) $user['id'], (string) ($body['deviceLabel'] ?? 'Management Portal'), $ip, $_SERVER['HTTP_USER_AGENT'] ?? '');
    $security->writeAuditLog((int) $user['id'], $email, 'auth.login', 'user', $email, 'Staff signed in');

    Response::success([
        'user' => [
            'id' => (int) $user['id'],
            'email' => $user['email'],
            'fullName' => $user['full_name'],
            'isSuperAdmin' => (bool) $user['is_super_admin'],
            'mustChangePassword' => (bool) $user['must_change_password'],
            'permissions' => $rbac->getEffectivePermissions((int) $user['id'], (bool) $user['is_super_admin']),
        ],
        'csrfToken' => $session['csrfToken'],
    ]);
}

// ---------------------------------------------------------------------------
// 3. AUTHENTICATED MANAGEMENT PORTAL ENDPOINTS (Cookie Session + CSRF + RBAC)
// ---------------------------------------------------------------------------

$sessionUser = $security->authenticateSession();
if (!$sessionUser) {
    Response::error('UNAUTHORIZED', 'Authentication required.', 401);
}
$security->verifyCsrfOrFail((string) $sessionUser['csrf_token']);

if ($method === 'GET' && $route === 'v1/auth/me') {
    Response::success([
        'user' => [
            'id' => (int) $sessionUser['user_id'],
            'email' => $sessionUser['email'],
            'fullName' => $sessionUser['full_name'],
            'isSuperAdmin' => (bool) $sessionUser['is_super_admin'],
            'mustChangePassword' => (bool) $sessionUser['must_change_password'],
            'permissions' => $rbac->getEffectivePermissions((int) $sessionUser['user_id'], (bool) $sessionUser['is_super_admin']),
        ],
        'csrfToken' => $sessionUser['csrf_token'],
        'securityPolicy' => $security->getSecurityPolicy(),
    ]);
}

if ($method === 'POST' && $route === 'v1/auth/logout') {
    $security->revokeSession((string) $sessionUser['session_id'], true);
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'auth.logout', 'session', $sessionUser['session_id'], 'Session revoked on logout');
    Response::success(['loggedOut' => true]);
}

if ($method === 'POST' && $route === 'v1/auth/change-password') {
    $current = (string) ($body['currentPassword'] ?? '');
    $newPw = (string) ($body['newPassword'] ?? '');
    $pwErr = $security->validatePasswordStrength($newPw);
    if ($pwErr !== null) {
        Response::error('WEAK_PASSWORD', $pwErr, 422);
    }

    $uStmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
    $uStmt->execute([':id' => $sessionUser['user_id']]);
    $hash = (string) ($uStmt->fetchColumn() ?: '');
    if (!$security->verifyPassword($current, $hash)) {
        Response::error('INVALID_CURRENT_PASSWORD', 'Current password is incorrect.', 403);
    }

    $newHash = $security->hashPassword($newPw);
    $pdo->prepare('UPDATE users SET password_hash = :h, must_change_password = 0, password_changed_at = UTC_TIMESTAMP() WHERE id = :id')
        ->execute([':h' => $newHash, ':id' => $sessionUser['user_id']]);
    $pdo->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = :uid AND id != :sid AND revoked_at IS NULL')
        ->execute([':uid' => $sessionUser['user_id'], ':sid' => $sessionUser['session_id']]);

    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'auth.password_changed', 'user', $sessionUser['email'], 'Changed account password and revoked other sessions');
    Response::success(['changed' => true]);
}

// --- Properties CRUD ---
if ($route === 'v1/portal/properties') {
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'properties.view');
        $includeArchived = !empty($_GET['includeArchived']);
        Response::success(['properties' => $propCustService->listProperties($includeArchived)]);
    }
    if ($method === 'POST') {
        $rbac->requirePermission($sessionUser, 'properties.manage');
        try {
            $res = $propCustService->createProperty($body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'property.created', 'property', $res['slug'], 'Created property record');
            Response::success($res, 201);
        } catch (\Throwable $e) {
            Response::error('PROPERTY_ERROR', $e->getMessage(), 422);
        }
    }
}

if (preg_match('#^v1/portal/properties/(\d+)$#', $route, $m) === 1) {
    $propId = (int) $m[1];
    $rbac->requirePermission($sessionUser, 'properties.manage');
    if ($method === 'PUT') {
        try {
            $propCustService->updateProperty($propId, $body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'property.updated', 'property', (string) $propId, 'Updated property settings');
            Response::success(['id' => $propId, 'updated' => true]);
        } catch (\Throwable $e) {
            Response::error('PROPERTY_ERROR', $e->getMessage(), 422);
        }
    }
    if ($method === 'DELETE') {
        $propCustService->archiveProperty($propId);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'property.archived', 'property', (string) $propId, 'Archived property unit');
        Response::success(['id' => $propId, 'archived' => true]);
    }
}

// --- Customers CRUD & History ---
if ($route === 'v1/portal/customers') {
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'customers.view');
        $res = $propCustService->listCustomers((string) ($_GET['search'] ?? ''), (int) ($_GET['limit'] ?? 100), (int) ($_GET['offset'] ?? 0));
        Response::success($res);
    }
    if ($method === 'POST') {
        $rbac->requirePermission($sessionUser, 'customers.manage');
        try {
            $res = $propCustService->createCustomer($body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'customer.created', 'customer', $res['customerCode'], 'Created customer profile');
            Response::success($res, 201);
        } catch (\Throwable $e) {
            Response::error('CUSTOMER_ERROR', $e->getMessage(), 422);
        }
    }
}

if (preg_match('#^v1/portal/customers/([A-Z0-9-]+)$#', $route, $m) === 1) {
    $cCode = $m[1];
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'customers.view');
        try {
            Response::success($propCustService->getCustomerHistory($cCode));
        } catch (\Throwable $e) {
            Response::error('NOT_FOUND', $e->getMessage(), 404);
        }
    }
    if ($method === 'PUT') {
        $rbac->requirePermission($sessionUser, 'customers.manage');
        try {
            $propCustService->updateCustomer($cCode, $body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'customer.updated', 'customer', $cCode, 'Updated customer profile');
            Response::success(['customerCode' => $cCode, 'updated' => true]);
        } catch (\Throwable $e) {
            Response::error('CUSTOMER_ERROR', $e->getMessage(), 422);
        }
    }
}

// --- Bookings & Lifecycle ---
if ($route === 'v1/portal/bookings') {
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'bookings.view');
        $res = $bookingService->listBookings([
            'status' => $_GET['status'] ?? '',
            'paymentStatus' => $_GET['paymentStatus'] ?? '',
            'search' => $_GET['search'] ?? '',
        ], (int) ($_GET['limit'] ?? 100), (int) ($_GET['offset'] ?? 0));
        Response::success($res);
    }
    if ($method === 'POST') {
        $rbac->requirePermission($sessionUser, 'bookings.create');
        try {
            $res = $bookingService->createBooking($body, true);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'booking.created_portal', 'booking', $res['bookingCode'], 'Created booking via Management Portal');
            Response::success($res, 201);
        } catch (\Throwable $e) {
            Response::error('BOOKING_ERROR', $e->getMessage(), 422);
        }
    }
}

if (preg_match('#^v1/portal/bookings/([A-Z0-9-]+)$#', $route, $m) === 1) {
    $bCode = $m[1];
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'bookings.view');
        try {
            Response::success($bookingService->getBookingDetails($bCode));
        } catch (\Throwable $e) {
            Response::error('NOT_FOUND', $e->getMessage(), 404);
        }
    }
    if ($method === 'PUT') {
        $rbac->requirePermission($sessionUser, 'bookings.approve');
        try {
            $res = $bookingService->modifyBooking($bCode, $body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'booking.modified', 'booking', $bCode, 'Modified booking dates/pricing');
            Response::success($res);
        } catch (\Throwable $e) {
            Response::error('BOOKING_ERROR', $e->getMessage(), 422);
        }
    }
}

if (preg_match('#^v1/portal/bookings/([A-Z0-9-]+)/(approve|reject|cancel|check-in|check-out|verify-payment)$#', $route, $m) === 1 && $method === 'POST') {
    $bCode = $m[1];
    $action = $m[2];
    try {
        $result = match ($action) {
            'approve' => (function () use ($rbac, $sessionUser, $bookingService, $bCode) {
                $rbac->requirePermission($sessionUser, 'bookings.approve');
                return $bookingService->approveBooking($bCode);
            })(),
            'reject' => (function () use ($rbac, $sessionUser, $bookingService, $bCode, $body) {
                $rbac->requirePermission($sessionUser, 'bookings.approve');
                return $bookingService->rejectBooking($bCode, (string) ($body['reason'] ?? ''));
            })(),
            'cancel' => (function () use ($rbac, $sessionUser, $bookingService, $bCode, $body) {
                $rbac->requirePermission($sessionUser, 'bookings.approve');
                return $bookingService->cancelBooking($bCode, (string) ($body['reason'] ?? ''));
            })(),
            'check-in' => (function () use ($rbac, $sessionUser, $bookingService, $bCode) {
                $rbac->requirePermission($sessionUser, 'bookings.checkin_checkout');
                return $bookingService->checkIn($bCode);
            })(),
            'check-out' => (function () use ($rbac, $sessionUser, $bookingService, $bCode) {
                $rbac->requirePermission($sessionUser, 'bookings.checkin_checkout');
                return $bookingService->checkOut($bCode);
            })(),
            'verify-payment' => (function () use ($rbac, $sessionUser, $bookingService, $finance, $bCode, $body) {
                $rbac->requirePermission($sessionUser, 'bookings.verify_payment');
                return $bookingService->verifyPayment($bCode, $body, (int) $sessionUser['user_id'], $finance);
            })(),
        };
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'booking.' . str_replace('-', '_', $action), 'booking', $bCode, "Executed {$action} on booking {$bCode}");
        Response::success($result);
    } catch (\Throwable $e) {
        Response::error('BOOKING_ACTION_FAILED', $e->getMessage(), 422);
    }
}

// --- Finance & Accounting ---
if ($route === 'v1/portal/finance/accounts') {
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'finance.view_ledger');
        Response::success(['accounts' => $finance->listAccounts()]);
    }
    if ($method === 'POST') {
        $rbac->requirePermission($sessionUser, 'finance.approve_high_value');
        try {
            $res = $finance->createAccount($body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'finance.account_created', 'financial_account', $res['code'], 'Created financial account');
            Response::success($res, 201);
        } catch (\Throwable $e) {
            Response::error('FINANCE_ERROR', $e->getMessage(), 422);
        }
    }
}

if ($method === 'GET' && $route === 'v1/portal/finance/ledger') {
    $rbac->requirePermission($sessionUser, 'finance.view_ledger');
    Response::success($finance->listLedger([
        'accountId' => $_GET['accountId'] ?? '',
        'entryType' => $_GET['entryType'] ?? '',
        'search' => $_GET['search'] ?? '',
    ], (int) ($_GET['limit'] ?? 100), (int) ($_GET['offset'] ?? 0)));
}

if ($method === 'GET' && $route === 'v1/portal/finance/reports') {
    $rbac->requirePermission($sessionUser, 'finance.view_ledger');
    Response::success($finance->getReports($_GET['fromDate'] ?? null, $_GET['toDate'] ?? null));
}

if ($method === 'POST' && $route === 'v1/portal/finance/income') {
    $rbac->requirePermission($sessionUser, 'finance.record_receipt');
    try {
        $res = $finance->recordIncome($body, (int) $sessionUser['user_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'finance.income_recorded', 'ledger', $res['transactionRef'], 'Recorded income entry');
        Response::success($res, 201);
    } catch (\Throwable $e) {
        Response::error('FINANCE_ERROR', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/portal/finance/expense') {
    $rbac->requirePermission($sessionUser, 'finance.record_expense');
    try {
        $res = $finance->recordExpense($body, (int) $sessionUser['user_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'finance.expense_recorded', 'ledger', $res['transactionRef'], 'Recorded expense entry');
        Response::success($res, 201);
    } catch (\Throwable $e) {
        Response::error('FINANCE_ERROR', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/portal/finance/transfer') {
    $rbac->requirePermission($sessionUser, 'finance.transfer_accounts');
    try {
        $res = $finance->transferBetweenAccounts($body, (int) $sessionUser['user_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'finance.account_transfer', 'ledger', $res['debitRef'], 'Transferred funds between accounts');
        Response::success($res, 201);
    } catch (\Throwable $e) {
        Response::error('FINANCE_ERROR', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/portal/finance/reconcile') {
    $rbac->requirePermission($sessionUser, 'finance.approve_high_value');
    try {
        $res = $finance->reconcileAccount((int) ($body['accountId'] ?? 0), (float) ($body['actualBalancePkr'] ?? 0), (string) ($body['notes'] ?? ''), (int) $sessionUser['user_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'finance.reconciled', 'financial_account', (string) $res['accountId'], 'Reconciled account balance');
        Response::success($res);
    } catch (\Throwable $e) {
        Response::error('FINANCE_ERROR', $e->getMessage(), 422);
    }
}

if ($route === 'v1/portal/vendors') {
    if ($method === 'GET') {
        $rbac->requirePermission($sessionUser, 'finance.view_ledger');
        Response::success(['vendors' => $finance->listVendors()]);
    }
    if ($method === 'POST') {
        $rbac->requirePermission($sessionUser, 'finance.record_expense');
        try {
            $res = $finance->createVendor($body);
            $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'vendor.created', 'vendor', (string) $res['id'], 'Created vendor record');
            Response::success($res, 201);
        } catch (\Throwable $e) {
            Response::error('VENDOR_ERROR', $e->getMessage(), 422);
        }
    }
}

if (preg_match('#^v1/portal/vendors/(\d+)$#', $route, $m) === 1 && $method === 'PUT') {
    $rbac->requirePermission($sessionUser, 'finance.record_expense');
    $finance->updateVendor((int) $m[1], $body);
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'vendor.updated', 'vendor', $m[1], 'Updated vendor record');
    Response::success(['id' => (int) $m[1], 'updated' => true]);
}

// --- Security Deposits ---
if ($method === 'GET' && $route === 'v1/portal/deposits') {
    $rbac->requirePermission($sessionUser, 'finance.view_ledger');
    Response::success(['deposits' => $finance->listDeposits()]);
}

if ($method === 'GET' && preg_match('#^v1/portal/deposits/customer/([A-Z0-9-]+)$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'finance.view_ledger');
    try {
        Response::success($finance->getCustomerDepositStatement($m[1]));
    } catch (\Throwable $e) {
        Response::error('NOT_FOUND', $e->getMessage(), 404);
    }
}

if (preg_match('#^v1/portal/deposits/([A-Z0-9-]+)/(refund|deduct|transfer-revenue)$#', $route, $m) === 1 && $method === 'POST') {
    $secCode = $m[1];
    $action = $m[2];
    $rbac->requirePermission($sessionUser, 'finance.approve_refunds');
    try {
        $res = $action === 'refund'
            ? $finance->refundDeposit($secCode, $body, (int) $sessionUser['user_id'])
            : $finance->deductDeposit($secCode, $body, (int) $sessionUser['user_id'], true);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'deposit.' . str_replace('-', '_', $action), 'security_deposit', $secCode, "Processed {$action} on {$secCode}");
        Response::success($res);
    } catch (\Throwable $e) {
        Response::error('DEPOSIT_ERROR', $e->getMessage(), 422);
    }
}

// --- Staff, Roles, Sessions, System Settings ---
if ($method === 'GET' && $route === 'v1/portal/roles') {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $roles = $pdo->query(
        'SELECT r.id, r.slug, r.name, r.description, GROUP_CONCAT(p.permission_key ORDER BY p.permission_key) AS permission_keys
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         GROUP BY r.id ORDER BY r.id ASC'
    )->fetchAll();
    Response::success(['roles' => $roles]);
}

if ($method === 'GET' && $route === 'v1/portal/staff') {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $users = $pdo->query(
        'SELECT u.id, u.email, u.full_name, u.is_super_admin, u.is_active, u.must_change_password, u.last_login_at, u.created_at,
                GROUP_CONCAT(r.slug ORDER BY r.slug) AS role_slugs
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         GROUP BY u.id ORDER BY u.id ASC'
    )->fetchAll();
    Response::success(['staffUsers' => $users]);
}

if ($method === 'POST' && $route === 'v1/portal/staff') {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $fullName = trim((string) ($body['fullName'] ?? ''));
    $password = (string) ($body['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $fullName === '') {
        Response::error('INVALID_STAFF_PAYLOAD', 'Valid email and full name are required.', 422);
    }
    $pwErr = $security->validatePasswordStrength($password);
    if ($pwErr !== null) {
        Response::error('WEAK_PASSWORD', $pwErr, 422);
    }

    $roles = array_values(array_filter((array) ($body['roles'] ?? []), 'is_string'));
    $isSuper = in_array('super_admin', $roles, true) ? 1 : 0;
    $hash = $security->hashPassword($password);

    $ins = $pdo->prepare('INSERT INTO users (email, full_name, password_hash, is_super_admin, is_active, must_change_password) VALUES (:email, :name, :hash, :super, 1, :mcp)');
    $ins->execute([
        ':email' => $email,
        ':name' => $fullName,
        ':hash' => $hash,
        ':super' => $isSuper,
        ':mcp' => !empty($body['mustChangePassword']) ? 1 : 0,
    ]);
    $newUserId = (int) $pdo->lastInsertId();

    $roleStmt = $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) SELECT :uid, id FROM roles WHERE slug = :slug');
    foreach ($roles as $slug) {
        $roleStmt->execute([':uid' => $newUserId, ':slug' => $slug]);
    }

    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'staff.created', 'user', $email, "Created staff member {$fullName}");
    Response::success(['id' => $newUserId], 201);
}

if (preg_match('#^v1/portal/staff/(\d+)$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $targetId = (int) $m[1];

    if ($method === 'PUT') {
        $roles = isset($body['roles']) && is_array($body['roles']) ? $body['roles'] : null;
        $isActive = isset($body['isActive']) ? (bool) $body['isActive'] : true;
        if (!$isActive || ($roles !== null && !in_array('super_admin', $roles, true))) {
            $rbac->assertNotLastSuperAdminMutation($targetId);
        }
        $upd = $pdo->prepare('UPDATE users SET full_name = COALESCE(:name, full_name), is_active = :active, is_super_admin = :super WHERE id = :id');
        $upd->execute([
            ':name' => isset($body['fullName']) ? trim((string) $body['fullName']) : null,
            ':active' => $isActive ? 1 : 0,
            ':super' => ($roles !== null && in_array('super_admin', $roles, true)) ? 1 : 0,
            ':id' => $targetId,
        ]);
        if ($roles !== null) {
            $pdo->prepare('DELETE FROM user_roles WHERE user_id = :uid')->execute([':uid' => $targetId]);
            $roleStmt = $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) SELECT :uid, id FROM roles WHERE slug = :slug');
            foreach ($roles as $slug) {
                $roleStmt->execute([':uid' => $targetId, ':slug' => (string) $slug]);
            }
        }
        if (!$isActive) {
            $pdo->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = :uid AND revoked_at IS NULL')->execute([':uid' => $targetId]);
        }
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'staff.updated', 'user', (string) $targetId, 'Updated staff user permissions/status');
        Response::success(['id' => $targetId, 'updated' => true]);
    }

    if ($method === 'DELETE') {
        $rbac->assertNotLastSuperAdminMutation($targetId);
        $pdo->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = :uid AND revoked_at IS NULL')->execute([':uid' => $targetId]);
        $pdo->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $targetId]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'staff.deleted', 'user', (string) $targetId, 'Deleted staff member');
        Response::success(['id' => $targetId, 'deleted' => true]);
    }
}

if ($method === 'GET' && $route === 'v1/portal/sessions') {
    $rbac->requirePermission($sessionUser, 'sessions.revoke');
    $rows = $pdo->query('SELECT s.id, s.user_id, u.email, s.device_label, s.ip_address, s.issued_at, s.last_activity_at, s.expires_at, s.revoked_at FROM user_sessions s JOIN users u ON u.id = s.user_id ORDER BY s.issued_at DESC LIMIT 100')->fetchAll();
    Response::success(['sessions' => $rows]);
}

if ($method === 'POST' && $route === 'v1/portal/sessions/revoke') {
    $rbac->requirePermission($sessionUser, 'sessions.revoke');
    $sid = (string) ($body['sessionId'] ?? '');
    if ($sid !== '') {
        $security->revokeSession($sid, $sid === $sessionUser['session_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'session.revoked', 'session', $sid, 'Manually revoked session');
    }
    Response::success(['revoked' => true]);
}

if ($route === 'v1/portal/settings') {
    $rbac->requirePermission($sessionUser, 'settings.manage');
    if ($method === 'GET') {
        Response::success(['settings' => $security->getSecurityPolicy()]);
    }
    if ($method === 'PUT') {
        $rawSlug = trim((string) ($body['portalRouteSlug'] ?? '/per-management-access'), '/');
        if (!preg_match('/^[a-z0-9-]{6,60}$/', strtolower($rawSlug))) {
            Response::error('INVALID_SLUG', 'Portal slug must contain 6-60 lowercase letters, numbers, or hyphens.', 422);
        }
        $normalizedSlug = '/' . strtolower($rawSlug);
        $reservedPublic = ['/about-us', '/apartments', '/rooms', '/properties', '/gallery', '/special-offers', '/contact-us', '/terms-of-service', '/online-booking', '/booking-confirmation', '/facilities'];
        if (in_array($normalizedSlug, $reservedPublic, true)) {
            Response::error('RESERVED_SLUG', 'Portal route slug cannot collide with a public website path.', 422);
        }

        $nextSettings = [
            'portalRouteSlug' => $normalizedSlug,
            'sessionTtlMinutes' => max(30, min(1440, (int) ($body['sessionTtlMinutes'] ?? 480))),
            'idleTimeoutMinutes' => max(15, min(240, (int) ($body['idleTimeoutMinutes'] ?? 60))),
            'maxFailedLoginAttempts' => max(3, min(12, (int) ($body['maxFailedLoginAttempts'] ?? 5))),
            'lockoutMinutes' => max(5, min(120, (int) ($body['lockoutMinutes'] ?? 15))),
        ];
        $upd = $pdo->prepare(
            "INSERT INTO system_settings (setting_key, setting_value_json, updated_by_user_id)
             VALUES ('portal_security', :json, :uid)
             ON DUPLICATE KEY UPDATE setting_value_json = VALUES(setting_value_json), updated_by_user_id = VALUES(updated_by_user_id)"
        );
        $upd->execute([
            ':json' => json_encode($nextSettings, JSON_THROW_ON_ERROR),
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'settings.updated', 'system_settings', $normalizedSlug, "Updated portal security policy ({$normalizedSlug})");
        Response::success($nextSettings);
    }
}

// --- Contact Inquiries, Audit Logs, Backups, Private Uploads ---
if ($method === 'GET' && $route === 'v1/portal/inquiries') {
    $rbac->requirePermission($sessionUser, 'inquiries.manage');
    $rows = $pdo->query('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 150')->fetchAll();
    Response::success(['inquiries' => $rows]);
}

if (preg_match('#^v1/portal/inquiries/([A-Z0-9-]+)$#', $route, $m) === 1 && $method === 'PUT') {
    $rbac->requirePermission($sessionUser, 'inquiries.manage');
    $status = in_array($body['status'] ?? '', ['new', 'in_progress', 'resolved', 'archived'], true) ? (string) $body['status'] : 'in_progress';
    $pdo->prepare('UPDATE contact_inquiries SET status = :st, staff_notes = :notes, assigned_to_user_id = :uid WHERE inquiry_code = :code')
        ->execute([
            ':st' => $status,
            ':notes' => (string) ($body['staffNotes'] ?? ''),
            ':uid' => (int) $sessionUser['user_id'],
            ':code' => $m[1],
        ]);
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'inquiry.updated', 'inquiry', $m[1], "Updated inquiry status to {$status}");
    Response::success(['inquiryCode' => $m[1], 'status' => $status]);
}

if ($method === 'GET' && $route === 'v1/portal/audit-logs') {
    $rbac->requirePermission($sessionUser, 'audit.view');
    $rows = $pdo->query('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 200')->fetchAll();
    Response::success(['auditLogs' => $rows]);
}

if ($method === 'GET' && $route === 'v1/portal/backup') {
    $rbac->requirePermission($sessionUser, 'backups.manage');
    $snapshot = $cmsService->exportBackupSnapshot();
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'backup.exported', 'database', 'full-snapshot', 'Exported production JSON backup snapshot');
    Response::success($snapshot);
}

if ($method === 'POST' && $route === 'v1/portal/uploads') {
    $category = in_array($_POST['category'] ?? '', ['receipt', 'cms_media', 'document'], true) ? (string) $_POST['category'] : 'cms_media';
    $rbac->requirePermission($sessionUser, $category === 'receipt' ? 'bookings.verify_payment' : 'cms.edit');
    if (empty($_FILES['file'])) {
        Response::error('NO_FILE', 'No upload file received.', 422);
    }
    try {
        $isPublic = $category === 'cms_media';
        $res = $security->storeUploadedFile(
            $_FILES['file'],
            $category,
            $uploadsStorageDir,
            $isPublic,
            !empty($_POST['entityType']) ? (string) $_POST['entityType'] : null,
            !empty($_POST['entityRef']) ? (string) $_POST['entityRef'] : null,
            (int) $sessionUser['user_id']
        );
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'file.uploaded', $category, $res['fileUid'], 'Uploaded file via Management Portal');
        Response::success($res, 201);
    } catch (\Throwable $e) {
        Response::error('UPLOAD_FAILED', $e->getMessage(), 422);
    }
}

if ($method === 'GET' && preg_match('#^v1/portal/files/([a-f0-9]{32})$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'bookings.view');
    $stmt = $pdo->prepare('SELECT stored_path, mime_type, original_name FROM uploaded_files WHERE file_uid = :uid LIMIT 1');
    $stmt->execute([':uid' => $m[1]]);
    $file = $stmt->fetch();
    if (!$file) {
        Response::error('NOT_FOUND', 'File not found.', 404);
    }
    Response::streamFile($uploadsStorageDir . '/' . $file['stored_path'], (string) $file['mime_type'], (string) $file['original_name']);
}

// --- Website CMS, Theme Studio, Media Library, SEO, Offers, Reviews ---
if ($route === 'v1/cms/theme') {
    $rbac->requirePermission($sessionUser, 'theme.manage');
    if ($method === 'GET') {
        $rows = $pdo->query('SELECT version_id, label, theme_json, is_published, is_draft, created_at FROM cms_theme_versions ORDER BY id DESC LIMIT 25')->fetchAll();
        Response::success(['versions' => $rows]);
    }
    if ($method === 'POST') {
        $publishNow = !empty($body['publish']);
        if ($publishNow) {
            $pdo->exec('UPDATE cms_theme_versions SET is_published = 0 WHERE is_published = 1');
        }
        $versionId = (string) ($body['versionId'] ?? ('theme-' . gmdate('YmdHis')));
        $ins = $pdo->prepare('INSERT INTO cms_theme_versions (version_id, label, theme_json, is_published, is_draft, created_by_user_id) VALUES (:vid, :lbl, :json, :pub, :draft, :uid)');
        $ins->execute([
            ':vid' => $versionId,
            ':lbl' => (string) ($body['label'] ?? 'Theme Studio Update'),
            ':json' => json_encode((array) ($body['theme'] ?? []), JSON_THROW_ON_ERROR),
            ':pub' => $publishNow ? 1 : 0,
            ':draft' => $publishNow ? 0 : 1,
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], $publishNow ? 'theme.published' : 'theme.draft_saved', 'cms_theme', $versionId, 'Saved Theme Studio preset');
        Response::success(['versionId' => $versionId, 'published' => $publishNow], 201);
    }
}

if ($route === 'v1/cms/media') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM cms_media_library ORDER BY sort_order ASC, id ASC')->fetchAll();
        Response::success(['media' => $rows]);
    }
    if ($method === 'POST') {
        $mediaUid = 'med-' . bin2hex(random_bytes(8));
        $ins = $pdo->prepare('INSERT INTO cms_media_library (media_uid, title, media_url, media_type, alt_text, description, is_cover, is_public, sort_order, uploaded_by_user_id) VALUES (:muid, :title, :url, :mtype, :alt, :desc, :cov, :pub, :ord, :uid)');
        $ins->execute([
            ':muid' => $mediaUid,
            ':title' => trim((string) ($body['title'] ?? 'Media Asset')),
            ':url' => trim((string) ($body['url'] ?? '')),
            ':mtype' => ($body['mediaType'] ?? 'image') === 'video' ? 'video' : 'image',
            ':alt' => trim((string) ($body['altText'] ?? '')),
            ':desc' => trim((string) ($body['description'] ?? '')),
            ':cov' => !empty($body['isCover']) ? 1 : 0,
            ':pub' => array_key_exists('isPublic', $body) ? (!empty($body['isPublic']) ? 1 : 0) : 1,
            ':ord' => (int) ($body['sortOrder'] ?? 10),
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $id = (int) $pdo->lastInsertId();
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.media_added', 'cms_media', $mediaUid, 'Added media asset');
        Response::success(['id' => $id, 'mediaUid' => $mediaUid], 201);
    }
}

if (preg_match('#^v1/cms/media/([a-zA-Z0-9_-]+)$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    $mediaKey = $m[1];
    $mediaNumericId = ctype_digit($mediaKey) ? (int) $mediaKey : -1;
    if ($method === 'PUT') {
        $pdo->prepare(
            'UPDATE cms_media_library SET title = :title, media_url = :url, alt_text = :alt, description = :desc, is_cover = :cov, is_public = :pub, sort_order = :ord WHERE id = :id OR media_uid = :muid'
        )->execute([
            ':title' => trim((string) ($body['title'] ?? 'Media Asset')),
            ':url' => trim((string) ($body['url'] ?? '')),
            ':alt' => trim((string) ($body['altText'] ?? '')),
            ':desc' => trim((string) ($body['description'] ?? '')),
            ':cov' => !empty($body['isCover']) ? 1 : 0,
            ':pub' => !empty($body['isPublic']) ? 1 : 0,
            ':ord' => (int) ($body['sortOrder'] ?? 10),
            ':id' => $mediaNumericId,
            ':muid' => $mediaKey,
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.media_updated', 'cms_media', $mediaKey, 'Updated media asset');
        Response::success(['id' => $mediaKey, 'updated' => true]);
    }
    if ($method === 'DELETE') {
        $pdo->prepare('DELETE FROM cms_media_library WHERE id = :id OR media_uid = :muid')
            ->execute([':id' => $mediaNumericId, ':muid' => $mediaKey]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.media_deleted', 'cms_media', $mediaKey, 'Deleted media asset');
        Response::success(['id' => $mediaKey, 'deleted' => true]);
    }
}

if ($route === 'v1/cms/seo') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        $redirects = $pdo->query('SELECT id, from_path, to_path, status_code FROM cms_seo_redirects ORDER BY id ASC')->fetchAll();
        Response::success(['redirects' => $redirects]);
    }
    if ($method === 'PUT') {
        if (isset($body['redirects']) && is_array($body['redirects'])) {
            $pdo->exec('DELETE FROM cms_seo_redirects');
            $ins = $pdo->prepare('INSERT INTO cms_seo_redirects (from_path, to_path, status_code) VALUES (:fp, :tp, 301)');
            foreach ($body['redirects'] as $r) {
                $fp = '/' . ltrim(trim((string) ($r['fromPath'] ?? '')), '/');
                $tp = '/' . ltrim(trim((string) ($r['toPath'] ?? '')), '/');
                if ($fp !== '/' && !str_contains($fp, '://') && !str_contains($tp, '://') && $fp !== $tp) {
                    $ins->execute([':fp' => $fp, ':tp' => $tp]);
                }
            }
        }
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.seo_updated', 'cms_seo', 'redirects', 'Updated SEO settings and redirect rules');
        Response::success(['updated' => true]);
    }
}

if ($method === 'GET' && $route === 'v1/portal/cms/state') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    Response::success($cmsService->getPortalCmsState());
}

if ($method === 'POST' && $route === 'v1/portal/cms/draft') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    $res = $cmsService->saveDraft(
        (array) ($body['siteSettings'] ?? []),
        (array) ($body['pages'] ?? []),
        (int) $sessionUser['user_id'],
        (string) ($body['summary'] ?? 'CMS Draft Save')
    );
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.draft_saved', 'cms_version', $res['versionId'], 'Saved CMS draft');
    Response::success($res, 201);
}

if ($method === 'POST' && ($route === 'v1/cms/deploy' || $route === 'v1/cms/publish')) {
    $rbac->requirePermission($sessionUser, 'cms.deploy');
    try {
        $deployment = $cmsService->deployFromContentPayload(
            (array) ($body['manifest'] ?? []),
            (array) ($body['payload'] ?? []),
            (int) $sessionUser['user_id'],
            'direct_api'
        );
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.deploy', 'deployment', $deployment['versionTag'], 'Published CMS package with pre-deploy backup');
        Response::success($deployment);
    } catch (\Throwable $e) {
        Response::error('DEPLOY_REJECTED', $e->getMessage(), 422);
    }
}

if ($method === 'POST' && $route === 'v1/cms/rollback') {
    $rbac->requirePermission($sessionUser, 'cms.rollback');
    try {
        $res = $cmsService->rollbackToVersion((string) ($body['versionTag'] ?? ''), (int) $sessionUser['user_id']);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.rollback', 'deployment', $res['versionTag'], 'Rolled back CMS deployment');
        Response::success($res);
    } catch (\Throwable $e) {
        Response::error('ROLLBACK_FAILED', $e->getMessage(), 422);
    }
}

if ($route === 'v1/cms/offers') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        Response::success(['offers' => $pdo->query('SELECT * FROM seasonal_offers ORDER BY id DESC')->fetchAll()]);
    }
    if ($method === 'POST') {
        $stmt = $pdo->prepare(
            'INSERT INTO seasonal_offers (slug, title, description, banner_image_url, applicable_property_ids_json, discount_type, discount_value, promo_price_pkr, start_date, expiry_date, terms_text, is_enabled, is_published, created_by_user_id)
             VALUES (:slug, :title, :desc, :banner, :pids, :dtype, :dval, :promo, :start, :exp, :terms, :enabled, :pub, :uid)'
        );
        $stmt->execute([
            ':slug' => (string) ($body['slug'] ?? ('offer-' . time())),
            ':title' => trim((string) ($body['title'] ?? '')),
            ':desc' => trim((string) ($body['description'] ?? '')),
            ':banner' => (string) ($body['bannerImageUrl'] ?? ''),
            ':pids' => json_encode((array) ($body['applicablePropertyIds'] ?? []), JSON_THROW_ON_ERROR),
            ':dtype' => ($body['discountType'] ?? 'percentage') === 'fixed' ? 'fixed' : 'percentage',
            ':dval' => (float) ($body['discountValue'] ?? 0),
            ':promo' => isset($body['promoPricePkr']) && $body['promoPricePkr'] !== '' ? (float) $body['promoPricePkr'] : null,
            ':start' => (string) ($body['startDate'] ?? gmdate('Y-m-d')),
            ':exp' => (string) ($body['expiryDate'] ?? gmdate('Y-m-d')),
            ':terms' => (string) ($body['termsText'] ?? ''),
            ':enabled' => !empty($body['isEnabled']) ? 1 : 0,
            ':pub' => !empty($body['isPublished']) ? 1 : 0,
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $offerId = (int) $pdo->lastInsertId();
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.offer_created', 'seasonal_offer', (string) $offerId, 'Created seasonal offer: ' . (string) ($body['title'] ?? ''));
        Response::success(['id' => $offerId], 201);
    }
}

if (preg_match('#^v1/cms/offers/(\d+)$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    $offerId = (int) $m[1];
    if ($method === 'PUT') {
        $stmt = $pdo->prepare(
            'UPDATE seasonal_offers
             SET title = :title, description = :desc, banner_image_url = :banner, applicable_property_ids_json = :pids,
                 discount_type = :dtype, discount_value = :dval, promo_price_pkr = :promo,
                 start_date = :start, expiry_date = :exp, terms_text = :terms,
                 is_enabled = :enabled, is_published = :pub
             WHERE id = :id'
        );
        $stmt->execute([
            ':title' => trim((string) ($body['title'] ?? '')),
            ':desc' => trim((string) ($body['description'] ?? '')),
            ':banner' => (string) ($body['bannerImageUrl'] ?? ''),
            ':pids' => json_encode((array) ($body['applicablePropertyIds'] ?? []), JSON_THROW_ON_ERROR),
            ':dtype' => ($body['discountType'] ?? 'percentage') === 'fixed' ? 'fixed' : 'percentage',
            ':dval' => (float) ($body['discountValue'] ?? 0),
            ':promo' => isset($body['promoPricePkr']) && $body['promoPricePkr'] !== '' ? (float) $body['promoPricePkr'] : null,
            ':start' => (string) ($body['startDate'] ?? gmdate('Y-m-d')),
            ':exp' => (string) ($body['expiryDate'] ?? gmdate('Y-m-d')),
            ':terms' => (string) ($body['termsText'] ?? ''),
            ':enabled' => !empty($body['isEnabled']) ? 1 : 0,
            ':pub' => !empty($body['isPublished']) ? 1 : 0,
            ':id' => $offerId,
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.offer_updated', 'seasonal_offer', (string) $offerId, 'Updated seasonal offer');
        Response::success(['id' => $offerId, 'updated' => true]);
    }
    if ($method === 'DELETE') {
        $pdo->prepare('DELETE FROM seasonal_offers WHERE id = :id')->execute([':id' => $offerId]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.offer_deleted', 'seasonal_offer', (string) $offerId, 'Deleted seasonal offer');
        Response::success(['id' => $offerId, 'deleted' => true]);
    }
}

if ($route === 'v1/cms/reviews') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        Response::success(['reviews' => $pdo->query('SELECT * FROM guest_reviews ORDER BY id DESC')->fetchAll()]);
    }
    if ($method === 'POST') {
        $rating = max(1, min(5, (int) ($body['rating'] ?? 5)));
        $stmt = $pdo->prepare(
            'INSERT INTO guest_reviews (guest_name, rating, review_text, stay_unit_label, review_date, is_approved, is_published, created_by_user_id)
             VALUES (:name, :rating, :text, :unit, :rdate, :app, :pub, :uid)'
        );
        $stmt->execute([
            ':name' => trim((string) ($body['guestName'] ?? '')),
            ':rating' => $rating,
            ':text' => trim((string) ($body['reviewText'] ?? '')),
            ':unit' => trim((string) ($body['stayUnitLabel'] ?? '')),
            ':rdate' => !empty($body['reviewDate']) ? (string) $body['reviewDate'] : gmdate('Y-m-d'),
            ':app' => !empty($body['isApproved']) ? 1 : 0,
            ':pub' => !empty($body['isPublished']) ? 1 : 0,
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $reviewId = (int) $pdo->lastInsertId();
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.review_created', 'guest_review', (string) $reviewId, 'Created guest review entry');
        Response::success(['id' => $reviewId], 201);
    }
}

if (preg_match('#^v1/cms/reviews/(\d+)$#', $route, $m) === 1) {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    $reviewId = (int) $m[1];
    if ($method === 'PUT') {
        $rating = max(1, min(5, (int) ($body['rating'] ?? 5)));
        $stmt = $pdo->prepare(
            'UPDATE guest_reviews
             SET guest_name = :name, rating = :rating, review_text = :text, stay_unit_label = :unit,
                 review_date = :rdate, is_approved = :app, is_published = :pub
             WHERE id = :id'
        );
        $stmt->execute([
            ':name' => trim((string) ($body['guestName'] ?? '')),
            ':rating' => $rating,
            ':text' => trim((string) ($body['reviewText'] ?? '')),
            ':unit' => trim((string) ($body['stayUnitLabel'] ?? '')),
            ':rdate' => !empty($body['reviewDate']) ? (string) $body['reviewDate'] : gmdate('Y-m-d'),
            ':app' => !empty($body['isApproved']) ? 1 : 0,
            ':pub' => !empty($body['isPublished']) ? 1 : 0,
            ':id' => $reviewId,
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.review_updated', 'guest_review', (string) $reviewId, 'Updated guest review');
        Response::success(['id' => $reviewId, 'updated' => true]);
    }
    if ($method === 'DELETE') {
        $pdo->prepare('DELETE FROM guest_reviews WHERE id = :id')->execute([':id' => $reviewId]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.review_deleted', 'guest_review', (string) $reviewId, 'Deleted guest review');
        Response::success(['id' => $reviewId, 'deleted' => true]);
    }
}

Response::error('NOT_FOUND', "Unknown API route: {$route}", 404);
