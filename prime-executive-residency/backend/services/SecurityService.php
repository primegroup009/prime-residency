<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use Per\Config\Env;

final class SecurityService
{
    public function __construct(private readonly PDO $pdo) {}

    public function hashPassword(string $plainPassword): string
    {
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        return password_hash($plainPassword, $algo, [
            'memory_cost' => 65536,
            'time_cost' => 4,
            'threads' => 1,
        ]);
    }

    public function verifyPassword(string $plainPassword, string $hash): bool
    {
        return password_verify($plainPassword, $hash);
    }

    public function isRateLimited(string $email, string $ipAddress): bool
    {
        $maxAttempts = (int) Env::get('LOGIN_MAX_ATTEMPTS', '5');
        $lockoutMinutes = (int) Env::get('LOGIN_LOCKOUT_MINUTES', '15');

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
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $csrfToken = bin2hex(random_bytes(32));
        $sessionId = bin2hex(random_bytes(32));
        $ttlMinutes = (int) Env::get('SESSION_TTL_MINUTES', '480');

        $stmt = $this->pdo->prepare(
            'INSERT INTO user_sessions (id, user_id, token_hash, csrf_token, device_label, ip_address, user_agent, expires_at)
             VALUES (:id, :uid, :thash, :csrf, :device, :ip, :ua, DATE_ADD(UTC_TIMESTAMP(), INTERVAL :ttl MINUTE))'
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

        $tokenHash = hash('sha256', $rawToken);
        $stmt = $this->pdo->prepare(
            'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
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
        return $row ?: null;
    }

    public function verifyCsrfOrFail(string $sessionCsrfToken): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }

        $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if ($provided === '' || !hash_equals($sessionCsrfToken, $provided)) {
            Response::error('CSRF_INVALID', 'Missing or invalid CSRF token.', 403);
        }
    }

    public function revokeSession(string $sessionId): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = :id'
        );
        $stmt->execute([':id' => $sessionId]);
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
