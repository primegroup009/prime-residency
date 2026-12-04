<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use RuntimeException;

final class CmsDeploymentService
{
    private const ALLOWED_EXTENSIONS = ['json', 'html', 'webp', 'jpg', 'jpeg', 'png', 'svg', 'css', 'txt', 'xml'];

    public function __construct(
        private readonly PDO $pdo,
        private readonly string $cmsStorageDir,
        private readonly string $backupsDir
    ) {}

    public function validateManifest(array $manifest): void
    {
        if (empty($manifest['versionTag']) || !preg_match('/^[a-zA-Z0-9._-]{3,40}$/', (string) $manifest['versionTag'])) {
            throw new RuntimeException('Invalid CMS deployment versionTag.');
        }

        if (empty($manifest['files']) || !is_array($manifest['files'])) {
            throw new RuntimeException('Deployment manifest must contain a files list.');
        }

        foreach ($manifest['files'] as $fileEntry) {
            $relPath = (string) ($fileEntry['path'] ?? '');
            $sha256 = (string) ($fileEntry['sha256'] ?? '');

            if ($relPath === '' || str_contains($relPath, '..') || str_starts_with($relPath, '/') || str_contains($relPath, "\0")) {
                throw new RuntimeException("Unsafe deployment path rejected: {$relPath}");
            }

            $ext = strtolower(pathinfo($relPath, PATHINFO_EXTENSION));
            if (!in_array($ext, self::ALLOWED_EXTENSIONS, true)) {
                throw new RuntimeException("Unauthorized file extension rejected: {$relPath}");
            }

            if (!preg_match('/^[a-f0-9]{64}$/i', $sha256)) {
                throw new RuntimeException("Invalid SHA-256 checksum for {$relPath}");
            }
        }
    }

    public function createContentBackup(string $versionTag): string
    {
        if (!is_dir($this->backupsDir)) {
            mkdir($this->backupsDir, 0750, true);
        }

        $backupRef = sprintf('cms-backup-%s-%s.json', $versionTag, gmdate('YmdHis'));
        $settings = $this->pdo->query('SELECT setting_key, setting_value_json FROM cms_site_settings')->fetchAll();
        $pages = $this->pdo->query('SELECT slug, title, seo_title, seo_description, content_json FROM cms_pages')->fetchAll();

        $snapshot = json_encode([
            'createdAt' => gmdate('c'),
            'versionTag' => $versionTag,
            'settings' => $settings,
            'pages' => $pages,
        ], JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);

        file_put_contents(rtrim($this->backupsDir, '/') . '/' . $backupRef, $snapshot);
        return $backupRef;
    }

    public function deployFromContentPayload(
        array $manifest,
        array $cmsPayload,
        int $actorUserId,
        string $method
    ): array {
        $this->validateManifest($manifest);
        $versionTag = (string) $manifest['versionTag'];
        $backupRef = $this->createContentBackup($versionTag);
        $manifestHash = hash('sha256', json_encode($manifest, JSON_THROW_ON_ERROR));

        // CMS content updates ONLY touch cms_site_settings, cms_pages, and cms_deployments.
        // Operational tables (bookings, customers, financial_accounts, ledger_transactions, users) are untouched.
        $this->pdo->beginTransaction();
        try {
            if (!empty($cmsPayload['siteSettings']) && is_array($cmsPayload['siteSettings'])) {
                $stmt = $this->pdo->prepare(
                    'INSERT INTO cms_site_settings (setting_key, setting_value_json)
                     VALUES (:key, :val)
                     ON DUPLICATE KEY UPDATE setting_value_json = VALUES(setting_value_json)'
                );
                $stmt->execute([
                    ':key' => 'site_config',
                    ':val' => json_encode($cmsPayload['siteSettings'], JSON_THROW_ON_ERROR),
                ]);
            }

            if (!empty($cmsPayload['pages']) && is_array($cmsPayload['pages'])) {
                $pageStmt = $this->pdo->prepare(
                    'INSERT INTO cms_pages (slug, title, seo_title, seo_description, content_json)
                     VALUES (:slug, :title, :seoTitle, :seoDesc, :content)
                     ON DUPLICATE KEY UPDATE
                       title = VALUES(title),
                       seo_title = VALUES(seo_title),
                       seo_description = VALUES(seo_description),
                       content_json = VALUES(content_json)'
                );
                foreach ($cmsPayload['pages'] as $page) {
                    $pageStmt->execute([
                        ':slug' => (string) $page['slug'],
                        ':title' => (string) $page['title'],
                        ':seoTitle' => (string) ($page['seoTitle'] ?? $page['title']),
                        ':seoDesc' => (string) ($page['seoDescription'] ?? ''),
                        ':content' => json_encode($page['bodySections'] ?? [], JSON_THROW_ON_ERROR),
                    ]);
                }
            }

            $this->pdo->exec("UPDATE cms_deployments SET status = 'superseded' WHERE status = 'active'");

            $depStmt = $this->pdo->prepare(
                'INSERT INTO cms_deployments (
                    version_tag, manifest_hash_sha256, method, published_by_user_id,
                    summary, files_count, backup_archive_ref, status
                 ) VALUES (:tag, :hash, :method, :uid, :summary, :count, :backup, :status)'
            );
            $depStmt->execute([
                ':tag' => $versionTag,
                ':hash' => $manifestHash,
                ':method' => $method,
                ':uid' => $actorUserId,
                ':summary' => (string) ($manifest['summary'] ?? 'CMS content deployment'),
                ':count' => count($manifest['files']),
                ':backup' => $backupRef,
                ':status' => 'active',
            ]);

            $this->pdo->commit();

            return [
                'versionTag' => $versionTag,
                'manifestHashSha256' => $manifestHash,
                'backupArchiveRef' => $backupRef,
                'status' => 'active',
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}
