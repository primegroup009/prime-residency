<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use Per\Config\Env;
use RuntimeException;

final class SecurityService
{
    public function __construct(private readonly PDO $pdo) {}

    public function getSecurityPolicy(): array
    {
        $defaults = [
            'portalRouteSlug' => '/per-management-access',
            'sessionTtlMinutes' => max(30, min(1440, (int) Env::get('SESSION_TTL_MINUTES', '480'))),
            'idleTimeoutMinutes' => max(15, min(240, (int) Env::get('SESSION_IDLE_MINUTES', '60'))),
            'maxFailedLoginAttempts' => max(3, min(12, (int) Env::get('LOGIN_MAX_ATTEMPTS', '5'))),
            'lockoutMinutes' => max(5, min(120, (int) Env::get('LOGIN_LOCKOUT_MINUTES', '15'))),
        ];

        try {
            $stmt = $this->pdo->query("SELECT setting_value_json FROM system_settings WHERE setting_key = 'portal_security' LIMIT 1");
            $raw = $stmt ? $stmt->fetchColumn() : false;
            if (is_string($raw) && $raw !== '') {
                $decoded = json_decode($raw, true);
                if (is_array($decoded)) {
                    $slug = '/' . trim((string) ($decoded['portalRouteSlug'] ?? $defaults['portalRouteSlug']), '/');
                    return [
                        'portalRouteSlug' => $slug !== '/' ? $slug : '/per-management-access',
                        'sessionTtlMinutes' => max(30, min(1440, (int) ($decoded['sessionTtlMinutes'] ?? $defaults['sessionTtlMinutes']))),
                        'idleTimeoutMinutes' => max(15, min(240, (int) ($decoded['idleTimeoutMinutes'] ?? $defaults['idleTimeoutMinutes']))),
                        'maxFailedLoginAttempts' => max(3, min(12, (int) ($decoded['maxFailedLoginAttempts'] ?? $defaults['maxFailedLoginAttempts']))),
                        'lockoutMinutes' => max(5, min(120, (int) ($decoded['lockoutMinutes'] ?? $defaults['lockoutMinutes']))),
                    ];
                }
            }
        } catch (\Throwable) {
            // Fall back to env defaults before migration 004/005 is applied
        }

        return $defaults;
    }

    public function validatePasswordStrength(string $password): ?string
    {
        if (strlen($password) < 12) {
            return 'Password must be at least 12 characters long.';
        }
        if (!preg_match('/[A-Z]/', $password)) {
            return 'Password must include at least one uppercase letter.';
        }
        if (!preg_match('/[a-z]/', $password)) {
            return 'Password must include at least one lowercase letter.';
        }
        if (!preg_match('/[0-9]/', $password)) {
            return 'Password must include at least one numeric digit.';
        }
        return null;
    }

    public function hashPassword(string $plainPassword): string
    {
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        $options = $algo === PASSWORD_BCRYPT
            ? ['cost' => 12]
            : [
                'memory_cost' => 65536,
                'time_cost' => 4,
                'threads' => 1,
            ];
        return password_hash($plainPassword, $algo, $options);
    }

    public function verifyPassword(string $plainPassword, string $hash): bool
    {
        return password_verify($plainPassword, $hash);
    }

    public function isRateLimited(string $email, string $ipAddress): bool
    {
        $policy = $this->getSecurityPolicy();
        $maxAttempts = (int) $policy['maxFailedLoginAttempts'];
        $lockoutMinutes = (int) $policy['lockoutMinutes'];

        $stmt = $this->pdo->prepare(
            'SELECT COUNT(*) AS fail_count
             FROM login_attempts
             WHERE (email = :email OR ip_address = :ip)
               AND succeeded = 0
               AND attempted_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL :mins MINUTE)'
        );
        $stmt->bindValue(':email', strtolower(trim($email)), PDO::PARAM_STR);
        $stmt->bindValue(':ip', $ipAddress, PDO::PARAM_STR);
        $stmt->bindValue(':mins', $lockoutMinutes, PDO::PARAM_INT);
        $stmt->execute();

        $row = $stmt->fetch();
        return ((int) ($row['fail_count'] ?? 0)) >= $maxAttempts;
    }

    public function isPublicSubmissionRateLimited(string $ipAddress, int $maxPer15Min = 15): bool
    {
        $stmt = $this->pdo->prepare(
            "SELECT COUNT(*) AS cnt
             FROM audit_logs
             WHERE ip_address = :ip
               AND action IN ('booking.created', 'inquiry.created')
               AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)"
        );
        $stmt->execute([':ip' => $ipAddress]);
        $cnt = (int) ($stmt->fetchColumn() ?: 0);
        return $cnt >= $maxPer15Min;
    }

    public function recordLoginAttempt(string $email, string $ipAddress, bool $succeeded): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO login_attempts (email, ip_address, succeeded) VALUES (:email, :ip, :ok)'
        );
        $stmt->execute([
            ':email' => strtolower(trim($email)),
            ':ip' => $ipAddress,
            ':ok' => $succeeded ? 1 : 0,
        ]);
    }

    public function createSession(int $userId, string $deviceLabel, string $ipAddress, string $userAgent): array
    {
        $policy = $this->getSecurityPolicy();
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $csrfToken = bin2hex(random_bytes(32));
        $sessionId = bin2hex(random_bytes(32));
        $ttlMinutes = (int) $policy['sessionTtlMinutes'];

        $stmt = $this->pdo->prepare(
            'INSERT INTO user_sessions (
                id, user_id, token_hash, csrf_token, device_label, ip_address, user_agent, last_activity_at, expires_at
             ) VALUES (
                :id, :uid, :thash, :csrf, :device, :ip, :ua, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL :ttl MINUTE)
             )'
        );
        $stmt->bindValue(':id', $sessionId);
        $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':thash', $tokenHash);
        $stmt->bindValue(':csrf', $csrfToken);
        $stmt->bindValue(':device', substr($deviceLabel, 0, 120));
        $stmt->bindValue(':ip', substr($ipAddress, 0, 45));
        $stmt->bindValue(':ua', substr($userAgent, 0, 255));
        $stmt->bindValue(':ttl', $ttlMinutes, PDO::PARAM_INT);
        $stmt->execute();

        $cookieName = Env::get('SESSION_COOKIE_NAME', 'per_session');
        $isHttps = Env::bool('FORCE_HTTPS', true) || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');

        setcookie($cookieName, $rawToken, [
            'expires' => time() + ($ttlMinutes * 60),
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        return [
            'sessionId' => $sessionId,
            'csrfToken' => $csrfToken,
        ];
    }

    public function authenticateSession(): ?array
    {
        $cookieName = Env::get('SESSION_COOKIE_NAME', 'per_session');
        $rawToken = $_COOKIE[$cookieName] ?? '';
        if ($rawToken === '' || !ctype_xdigit($rawToken)) {
            return null;
        }

        $policy = $this->getSecurityPolicy();
        $idleMinutes = (int) $policy['idleTimeoutMinutes'];
        $tokenHash = hash('sha256', $rawToken);

        $stmt = $this->pdo->prepare(
            'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                    TIMESTAMPDIFF(MINUTE, COALESCE(s.last_activity_at, s.issued_at), UTC_TIMESTAMP()) AS idle_minutes,
                    u.id AS user_id, u.email, u.full_name, u.is_super_admin, u.is_active, u.must_change_password
             FROM user_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = :thash
               AND s.revoked_at IS NULL
               AND s.expires_at > UTC_TIMESTAMP()
               AND u.is_active = 1
             LIMIT 1'
        );
        $stmt->execute([':thash' => $tokenHash]);
        $row = $stmt->fetch();
        if (!$row) {
            return null;
        }

        if ((int) ($row['idle_minutes'] ?? 0) > $idleMinutes) {
            $this->revokeSession((string) $row['session_id'], true);
            return null;
        }

        $this->pdo->prepare('UPDATE user_sessions SET last_activity_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':id' => $row['session_id']]);

        return $row;
    }

    public function verifyCsrfOrFail(string $sessionCsrfToken): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }

        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '') {
            $allowedRaw = Env::get('ALLOWED_ORIGINS');
            if ($allowedRaw === '' && Env::get('APP_URL') !== '') {
                $allowedRaw = Env::get('APP_URL');
            }
            $allowed = array_filter(array_map('trim', explode(',', $allowedRaw)));
            if ($allowed !== [] && !in_array($origin, $allowed, true)) {
                Response::error('ORIGIN_FORBIDDEN', 'Cross-origin request rejected.', 403);
            }
        }

        $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if ($provided === '' || !hash_equals($sessionCsrfToken, $provided)) {
            Response::error('CSRF_INVALID', 'Missing or invalid CSRF token.', 403);
        }
    }

    public function revokeSession(string $sessionId, bool $clearCookie = false): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = :id'
        );
        $stmt->execute([':id' => $sessionId]);

        if ($clearCookie) {
            $cookieName = Env::get('SESSION_COOKIE_NAME', 'per_session');
            $isHttps = Env::bool('FORCE_HTTPS', true) || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
            setcookie($cookieName, '', [
                'expires' => time() - 3600,
                'path' => '/',
                'secure' => $isHttps,
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
        }
    }

    public function storeUploadedFile(
        array $file,
        string $category,
        string $uploadsStorageDir,
        bool $isPublic,
        ?string $entityType = null,
        ?string $entityRef = null,
        ?int $uploadedByUserId = null
    ): array {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new RuntimeException('File upload failed or exceeded server limits.');
        }

        $tmpPath = (string) ($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
            throw new RuntimeException('Invalid uploaded file source.');
        }

        $maxBytes = max(1048576, (int) Env::get('PUBLIC_UPLOAD_MAX_BYTES', '5242880'));
        $size = (int) ($file['size'] ?? filesize($tmpPath));
        if ($size <= 0 || $size > $maxBytes) {
            throw new RuntimeException('Uploaded file must be between 1 byte and 5 MB.');
        }

        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $finfo ? (string) finfo_file($finfo, $tmpPath) : '';
        if ($finfo) {
            finfo_close($finfo);
        }

        $allowedMap = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'application/pdf' => 'pdf',
        ];
        if ($category === 'cms_media') {
            unset($allowedMap['application/pdf']);
        }
        if (!isset($allowedMap[$mime])) {
            throw new RuntimeException('Unsupported file type. Allowed formats: JPG, PNG, WebP' . ($category !== 'cms_media' ? ', PDF.' : '.'));
        }

        $ext = $allowedMap[$mime];
        $fileUid = bin2hex(random_bytes(16));
        $subDir = $category;
        $targetDir = rtrim($uploadsStorageDir, '/') . '/' . $subDir;
        if (!is_dir($targetDir) && !mkdir($targetDir, 0750, true) && !is_dir($targetDir)) {
            throw new RuntimeException('Unable to prepare secure file storage directory.');
        }

        $htaccessPath = rtrim($uploadsStorageDir, '/') . '/.htaccess';
        if (!is_file($htaccessPath)) {
            @file_put_contents($htaccessPath, "Deny from all\n");
        }

        $relStoredPath = $subDir . '/' . $fileUid . '.' . $ext;
        $absPath = rtrim($uploadsStorageDir, '/') . '/' . $relStoredPath;
        if (!move_uploaded_file($tmpPath, $absPath)) {
            throw new RuntimeException('Unable to store uploaded file safely.');
        }
        @chmod($absPath, 0640);

        $sha256 = hash_file('sha256', $absPath) ?: '';
        $origName = substr(preg_replace('/[^a-zA-Z0-9._-]/', '_', basename((string) ($file['name'] ?? 'upload'))) ?: 'upload', 0, 200);

        $stmt = $this->pdo->prepare(
            'INSERT INTO uploaded_files (
                file_uid, category, original_name, stored_path, mime_type, size_bytes, sha256,
                is_public, entity_type, entity_ref, uploaded_by_user_id
             ) VALUES (
                :uid, :cat, :oname, :spath, :mime, :sz, :sha, :pub, :etype, :eref, :actor
             )'
        );
        $stmt->execute([
            ':uid' => $fileUid,
            ':cat' => $category,
            ':oname' => $origName,
            ':spath' => $relStoredPath,
            ':mime' => $mime,
            ':sz' => $size,
            ':sha' => $sha256,
            ':pub' => $isPublic ? 1 : 0,
            ':etype' => $entityType,
            ':eref' => $entityRef,
            ':actor' => $uploadedByUserId,
        ]);

        return [
            'fileUid' => $fileUid,
            'downloadUrl' => $isPublic ? "/api/v1/public/files/{$fileUid}" : "/api/v1/portal/files/{$fileUid}",
            'originalName' => $origName,
            'mimeType' => $mime,
            'sizeBytes' => $size,
        ];
    }

    public function writeAuditLog(
        ?int $actorUserId,
        string $actorEmail,
        string $action,
        string $entityType,
        string $entityRef,
        string $summary,
        array $metadata = []
    ): void {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $stmt = $this->pdo->prepare(
            'INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_ref, summary, metadata_json, ip_address)
             VALUES (:uid, :email, :action, :etype, :eref, :summary, :meta, :ip)'
        );
        $stmt->execute([
            ':uid' => $actorUserId,
            ':email' => $actorEmail,
            ':action' => $action,
            ':etype' => $entityType,
            ':eref' => $entityRef,
            ':summary' => $summary,
            ':meta' => $metadata !== [] ? json_encode($metadata, JSON_THROW_ON_ERROR) : null,
            ':ip' => $ip,
        ]);
    }
}
