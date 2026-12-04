<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;

final class RbacService
{
    public function __construct(private readonly PDO $pdo) {}

    public function getEffectivePermissions(int $userId, bool $isSuperAdmin): array
    {
        if ($isSuperAdmin) {
            $rows = $this->pdo->query('SELECT permission_key FROM permissions')->fetchAll();
            return array_column($rows, 'permission_key');
        }

        $roleStmt = $this->pdo->prepare(
            'SELECT DISTINCT p.permission_key
             FROM user_roles ur
             JOIN role_permissions rp ON rp.role_id = ur.role_id
             JOIN permissions p ON p.id = rp.permission_id
             WHERE ur.user_id = :uid'
        );
        $roleStmt->execute([':uid' => $userId]);
        $perms = array_flip(array_column($roleStmt->fetchAll(), 'permission_key'));

        $directStmt = $this->pdo->prepare(
            'SELECT p.permission_key, up.granted
             FROM user_permissions up
             JOIN permissions p ON p.id = up.permission_id
             WHERE up.user_id = :uid'
        );
        $directStmt->execute([':uid' => $userId]);
        foreach ($directStmt->fetchAll() as $row) {
            if ((int) $row['granted'] === 1) {
                $perms[$row['permission_key']] = true;
            } else {
                unset($perms[$row['permission_key']]);
            }
        }

        return array_keys($perms);
    }

    public function requirePermission(array $sessionUser, string $permissionKey): void
    {
        $effective = $this->getEffectivePermissions(
            (int) $sessionUser['user_id'],
            (bool) $sessionUser['is_super_admin']
        );

        if (!in_array($permissionKey, $effective, true)) {
            Response::error(
                'FORBIDDEN',
                "Insufficient permissions. Required capability: {$permissionKey}",
                403
            );
        }
    }

    public function assertNotLastSuperAdminMutation(int $targetUserId): void
    {
        $stmt = $this->pdo->prepare('SELECT is_super_admin, is_active FROM users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $targetUserId]);
        $target = $stmt->fetch();
        if (!$target) {
            Response::error('NOT_FOUND', 'Staff user not found.', 404);
        }
        if (!(bool) $target['is_super_admin'] || !(bool) $target['is_active']) {
            return;
        }

        $countStmt = $this->pdo->query(
            'SELECT COUNT(*) AS cnt FROM users WHERE is_super_admin = 1 AND is_active = 1'
        );
        $cnt = (int) (($countStmt->fetch())['cnt'] ?? 0);
        if ($cnt <= 1) {
            Response::error(
                'LAST_SUPER_ADMIN_PROTECTED',
                'Cannot delete, deactivate, or demote the last active Super Administrator account.',
                409
            );
        }
    }
}
