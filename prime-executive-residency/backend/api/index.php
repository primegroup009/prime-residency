<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/Database.php';
require_once __DIR__ . '/../services/Response.php';
require_once __DIR__ . '/../services/SecurityService.php';
require_once __DIR__ . '/../services/RbacService.php';
require_once __DIR__ . '/../services/SequenceGenerator.php';
require_once __DIR__ . '/../services/BookingService.php';
require_once __DIR__ . '/../services/OfferPricingService.php';
require_once __DIR__ . '/../services/CmsDeploymentService.php';

use Per\Config\Database;
use Per\Config\Env;
use Per\Services\BookingService;
use Per\Services\CmsDeploymentService;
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

$pdo = Database::connection();
$security = new SecurityService($pdo);
$rbac = new RbacService($pdo);
$sequences = new SequenceGenerator($pdo);
$bookingService = new BookingService($pdo, $sequences);
$cmsService = new CmsDeploymentService(
    $pdo,
    dirname(__DIR__) . '/storage/cms',
    dirname(__DIR__) . '/backups/cms'
);

// Public Endpoints (Strictly public site content, published media, active offers, approved reviews, and guest booking intake)
if ($method === 'GET' && $route === 'v1/public/health') {
    Response::success(['status' => 'healthy', 'service' => 'prime-executive-residency-api']);
}

if ($method === 'GET' && $route === 'v1/public/site') {
    $settingsRow = $pdo->query("SELECT setting_value_json FROM cms_site_settings WHERE setting_key = 'site_config' LIMIT 1")->fetch();
    $themeRow = $pdo->query("SELECT theme_json FROM cms_theme_versions WHERE is_published = 1 ORDER BY id DESC LIMIT 1")->fetch();
    $mediaRows = $pdo->query("SELECT id, title, media_url, media_type, alt_text, description, is_cover, sort_order FROM cms_media_library WHERE is_public = 1 ORDER BY sort_order ASC, id ASC")->fetchAll();
    $redirects = $pdo->query("SELECT id, from_path, to_path FROM cms_seo_redirects ORDER BY id ASC")->fetchAll();
    Response::success([
        'siteConfig' => $settingsRow ? json_decode((string) $settingsRow['setting_value_json'], true) : null,
        'theme' => $themeRow ? json_decode((string) $themeRow['theme_json'], true) : null,
        'media' => $mediaRows,
        'redirects' => $redirects,
    ]);
}

if ($method === 'GET' && $route === 'v1/public/properties') {
    $rows = $pdo->query('SELECT id, code, slug, name, category, floor_label, gender_policy, booking_mode, pricing_model, supported_durations_json, min_daily_rate_pkr, max_daily_rate_pkr, default_weekly_rate_pkr, min_monthly_rate_pkr, security_deposit_pkr, min_occupants, max_occupants, current_occupancy, attached_bath, furnished, amenities_json, summary, description, hero_image, gallery_images_json FROM properties WHERE is_active = 1 ORDER BY id ASC')->fetchAll();
    Response::success(['properties' => $rows]);
}

if ($method === 'GET' && $route === 'v1/public/reviews') {
    $rows = $pdo->query('SELECT id, guest_name, rating, review_text, stay_unit_label, review_date FROM guest_reviews WHERE is_published = 1 AND is_approved = 1 ORDER BY review_date DESC, id DESC')->fetchAll();
    Response::success(['reviews' => $rows]);
}

if ($method === 'GET' && $route === 'v1/public/offers') {
    $stmt = $pdo->prepare('SELECT id, slug, title, description, banner_image_url, applicable_property_ids_json, discount_type, discount_value, promo_price_pkr, start_date, expiry_date, terms_text FROM seasonal_offers WHERE is_enabled = 1 AND is_published = 1 AND start_date <= UTC_DATE() AND expiry_date >= UTC_DATE() ORDER BY start_date ASC, id DESC');
    $stmt->execute();
    Response::success(['offers' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $route === 'v1/public/bookings') {
    try {
        $result = $bookingService->createBooking($body);
        $security->writeAuditLog(null, 'public-guest', 'booking.created', 'booking', $result['bookingCode'], 'Public booking submitted');
        Response::success($result, 201);
    } catch (\Throwable $e) {
        Response::error('BOOKING_REJECTED', $e->getMessage(), 422);
    }
}

// Authentication Endpoints (No public staff registration; no forgot-password reset)
if ($method === 'POST' && $route === 'v1/auth/first-time-setup') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $newPassword = (string) ($body['password'] ?? '');
    if (strlen($newPassword) < 12) {
        Response::error('WEAK_PASSWORD', 'Password must be at least 12 characters.', 422);
    }

    $stmt = $pdo->prepare('SELECT id, email, password_hash FROM users WHERE email = :email AND is_super_admin = 1 AND is_active = 1 LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if (!$user || $user['password_hash'] !== null) {
        Response::error('SETUP_LOCKED', 'Initial setup already completed or unauthorized. Please contact your administrator.', 403);
    }

    $hash = $security->hashPassword($newPassword);
    $upd = $pdo->prepare('UPDATE users SET password_hash = :hash, must_change_password = 0, password_changed_at = UTC_TIMESTAMP() WHERE id = :id AND password_hash IS NULL');
    $upd->execute([':hash' => $hash, ':id' => $user['id']]);

    $session = $security->createSession((int) $user['id'], 'Initial Setup Browser', $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', $_SERVER['HTTP_USER_AGENT'] ?? '');
    $security->writeAuditLog((int) $user['id'], $email, 'auth.first_time_setup', 'user', $email, 'Completed initial Super Admin credential claim');
    Response::success(['email' => $email, 'csrfToken' => $session['csrfToken']]);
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

// Protected Management Portal Routes Below (Session Cookie + CSRF + RBAC required)
$sessionUser = $security->authenticateSession();
if (!$sessionUser) {
    Response::error('UNAUTHORIZED', 'Authentication required.', 401);
}
$security->verifyCsrfOrFail((string) $sessionUser['csrf_token']);

if ($method === 'POST' && $route === 'v1/auth/logout') {
    $security->revokeSession((string) $sessionUser['session_id']);
    $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'auth.logout', 'session', $sessionUser['session_id'], 'Session revoked on logout');
    Response::success(['loggedOut' => true]);
}

if ($method === 'GET' && $route === 'v1/portal/bookings') {
    $rbac->requirePermission($sessionUser, 'bookings.view');
    $rows = $pdo->query('SELECT b.*, c.customer_code, c.full_name AS customer_name, c.phone AS customer_phone, p.name AS property_name FROM bookings b JOIN customers c ON c.id = b.customer_id JOIN properties p ON p.id = b.property_id ORDER BY b.created_at DESC LIMIT 200')->fetchAll();
    Response::success(['bookings' => $rows]);
}

// Staff & RBAC Management
if ($method === 'GET' && $route === 'v1/portal/staff') {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $users = $pdo->query('SELECT id, email, full_name, is_super_admin, is_active, must_change_password, last_login_at, created_at FROM users ORDER BY id ASC')->fetchAll();
    Response::success(['staffUsers' => $users]);
}

if ($method === 'POST' && $route === 'v1/portal/staff') {
    $rbac->requirePermission($sessionUser, 'users.manage');
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $fullName = trim((string) ($body['fullName'] ?? ''));
    $password = (string) ($body['password'] ?? '');
    if ($email === '' || $fullName === '' || strlen($password) < 12) {
        Response::error('INVALID_STAFF_PAYLOAD', 'Valid email, full name, and 12+ character password are required.', 422);
    }

    $roles = array_values(array_filter((array) ($body['roles'] ?? []), 'is_string'));
    $isSuper = in_array('super_admin', $roles, true) ? 1 : 0;
    $hash = $security->hashPassword($password);

    $ins = $pdo->prepare('INSERT INTO users (email, full_name, password_hash, is_super_admin, is_active, must_change_password) VALUES (:email, :name, :hash, :super, 1, 0)');
    $ins->execute([
        ':email' => $email,
        ':name' => $fullName,
        ':hash' => $hash,
        ':super' => $isSuper,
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

// Sessions & System Settings (Hidden Portal Route & Security Policies)
if ($method === 'GET' && $route === 'v1/portal/sessions') {
    $rbac->requirePermission($sessionUser, 'sessions.revoke');
    $rows = $pdo->query('SELECT s.id, s.user_id, u.email, s.device_label, s.ip_address, s.issued_at, s.expires_at, s.revoked_at FROM user_sessions s JOIN users u ON u.id = s.user_id ORDER BY s.issued_at DESC LIMIT 100')->fetchAll();
    Response::success(['sessions' => $rows]);
}

if ($method === 'POST' && $route === 'v1/portal/sessions/revoke') {
    $rbac->requirePermission($sessionUser, 'sessions.revoke');
    $sid = (string) ($body['sessionId'] ?? '');
    if ($sid !== '') {
        $security->revokeSession($sid);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'session.revoked', 'session', $sid, 'Manually revoked session');
    }
    Response::success(['revoked' => true]);
}

if ($route === 'v1/portal/settings') {
    $rbac->requirePermission($sessionUser, 'settings.manage');
    if ($method === 'GET') {
        $row = $pdo->query('SELECT portal_route_slug, session_ttl_minutes, max_failed_login_attempts, lockout_minutes FROM system_settings WHERE id = 1')->fetch();
        Response::success(['settings' => $row]);
    }
    if ($method === 'PUT') {
        $rawSlug = trim((string) ($body['portalRouteSlug'] ?? '/per-management-access'), '/');
        if (!preg_match('/^[a-z0-9-]{6,60}$/', strtolower($rawSlug))) {
            Response::error('INVALID_SLUG', 'Portal slug must contain 6-60 lowercase letters, numbers, or hyphens.', 422);
        }
        $normalizedSlug = '/' . strtolower($rawSlug);
        $upd = $pdo->prepare('UPDATE system_settings SET portal_route_slug = :slug, session_ttl_minutes = :ttl, max_failed_login_attempts = :maxf, lockout_minutes = :lock, updated_by_user_id = :uid WHERE id = 1');
        $upd->execute([
            ':slug' => $normalizedSlug,
            ':ttl' => max(30, min(1440, (int) ($body['sessionTtlMinutes'] ?? 480))),
            ':maxf' => max(3, min(12, (int) ($body['maxFailedLoginAttempts'] ?? 5))),
            ':lock' => max(5, min(120, (int) ($body['lockoutMinutes'] ?? 15))),
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'settings.updated', 'system_settings', $normalizedSlug, "Updated portal route slug to {$normalizedSlug}");
        Response::success(['portalRouteSlug' => $normalizedSlug]);
    }
}

// Theme Studio Endpoints
if ($route === 'v1/cms/theme') {
    $rbac->requirePermission($sessionUser, 'theme.manage');
    if ($method === 'GET') {
        $rows = $pdo->query('SELECT version_tag, label, theme_json, is_published, created_at FROM cms_theme_versions ORDER BY id DESC LIMIT 20')->fetchAll();
        Response::success(['versions' => $rows]);
    }
    if ($method === 'POST') {
        $publishNow = !empty($body['publish']);
        if ($publishNow) {
            $pdo->exec('UPDATE cms_theme_versions SET is_published = 0 WHERE is_published = 1');
        }
        $tag = (string) ($body['versionTag'] ?? ('theme-' . gmdate('YmdHis')));
        $ins = $pdo->prepare('INSERT INTO cms_theme_versions (version_tag, label, theme_json, is_published, published_by_user_id) VALUES (:tag, :lbl, :json, :pub, :uid)');
        $ins->execute([
            ':tag' => $tag,
            ':lbl' => (string) ($body['label'] ?? 'Theme Studio Update'),
            ':json' => json_encode((array) ($body['theme'] ?? []), JSON_THROW_ON_ERROR),
            ':pub' => $publishNow ? 1 : 0,
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], $publishNow ? 'theme.published' : 'theme.draft_saved', 'cms_theme', $tag, 'Saved Theme Studio preset');
        Response::success(['versionTag' => $tag, 'published' => $publishNow], 201);
    }
}

// Media Library Endpoints
if ($route === 'v1/cms/media') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM cms_media_library ORDER BY sort_order ASC, id ASC')->fetchAll();
        Response::success(['media' => $rows]);
    }
    if ($method === 'POST') {
        $ins = $pdo->prepare('INSERT INTO cms_media_library (title, media_url, media_type, alt_text, description, is_cover, is_public, sort_order, created_by_user_id) VALUES (:title, :url, :mtype, :alt, :desc, :cov, :pub, :ord, :uid)');
        $ins->execute([
            ':title' => trim((string) ($body['title'] ?? 'Media Asset')),
            ':url' => trim((string) ($body['url'] ?? '')),
            ':mtype' => ($body['mediaType'] ?? 'image') === 'video' ? 'video' : 'image',
            ':alt' => trim((string) ($body['altText'] ?? '')),
            ':desc' => trim((string) ($body['description'] ?? '')),
            ':cov' => !empty($body['isCover']) ? 1 : 0,
            ':pub' => !empty($body['isPublic']) ? 1 : 0,
            ':ord' => (int) ($body['sortOrder'] ?? 10),
            ':uid' => (int) $sessionUser['user_id'],
        ]);
        $id = (int) $pdo->lastInsertId();
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.media_added', 'cms_media', (string) $id, 'Added media asset');
        Response::success(['id' => $id], 201);
    }
}

// SEO & Redirect Rules
if ($route === 'v1/cms/seo') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
    if ($method === 'GET') {
        $redirects = $pdo->query('SELECT id, from_path, to_path FROM cms_seo_redirects ORDER BY id ASC')->fetchAll();
        Response::success(['redirects' => $redirects]);
    }
    if ($method === 'PUT') {
        if (isset($body['redirects']) && is_array($body['redirects'])) {
            $pdo->exec('DELETE FROM cms_seo_redirects');
            $ins = $pdo->prepare('INSERT INTO cms_seo_redirects (from_path, to_path, created_by_user_id) VALUES (:fp, :tp, :uid)');
            foreach ($body['redirects'] as $r) {
                $fp = (string) ($r['fromPath'] ?? '');
                $tp = (string) ($r['toPath'] ?? '');
                if (str_starts_with($fp, '/') && str_starts_with($tp, '/') && !str_contains($fp, '://') && !str_contains($tp, '://') && $fp !== $tp) {
                    $ins->execute([':fp' => $fp, ':tp' => $tp, ':uid' => (int) $sessionUser['user_id']]);
                }
            }
        }
        $security->writeAuditLog((int) $sessionUser['user_id'], $sessionUser['email'], 'cms.seo_updated', 'cms_seo', 'redirects', 'Updated SEO settings and redirect rules');
        Response::success(['updated' => true]);
    }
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

if ($method === 'POST' && $route === 'v1/cms/offers') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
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
        ':promo' => isset($body['promoPricePkr']) ? (float) $body['promoPricePkr'] : null,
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

if ($method === 'POST' && $route === 'v1/cms/reviews') {
    $rbac->requirePermission($sessionUser, 'cms.edit');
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
            ':promo' => isset($body['promoPricePkr']) ? (float) $body['promoPricePkr'] : null,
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
