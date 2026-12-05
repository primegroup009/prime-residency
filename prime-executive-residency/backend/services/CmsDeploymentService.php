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

    public function getPortalCmsState(): array
    {
        $pubRow = $this->pdo->query("SELECT setting_value_json FROM cms_site_settings WHERE setting_key = 'site_config' LIMIT 1")->fetch();
        $publishedSiteConfig = $pubRow ? json_decode((string) $pubRow['setting_value_json'], true) : null;

        $draftRow = $this->pdo->query(
            'SELECT version_id, summary, cms_config_json, created_at
             FROM cms_content_versions WHERE is_published = 0 ORDER BY id DESC LIMIT 1'
        )->fetch();
        $latestDraft = $draftRow ? [
            'versionId' => (string) $draftRow['version_id'],
            'summary' => (string) $draftRow['summary'],
            'payload' => [
                'siteSettings' => json_decode((string) $draftRow['cms_config_json'], true),
            ],
            'createdAt' => (string) $draftRow['created_at'],
        ] : null;

        $deployments = $this->pdo->query(
            'SELECT cd.version_tag, cd.manifest_hash_sha256, cd.method, u.email AS published_by_email,
                    cd.summary, cd.files_count, cd.backup_archive_ref, cd.status, cd.published_at
             FROM cms_deployments cd
             LEFT JOIN users u ON u.id = cd.published_by_user_id
             ORDER BY cd.id DESC LIMIT 30'
        )->fetchAll();

        return [
            'publishedSiteConfig' => $publishedSiteConfig,
            'latestDraft' => $latestDraft,
            'deployments' => $deployments,
        ];
    }

    public function saveDraft(array $siteSettings, array $pages, int $actorUserId, string $summary): array
    {
        $versionId = 'draft-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3));
        $stmt = $this->pdo->prepare(
            'INSERT INTO cms_content_versions (version_id, summary, cms_config_json, is_published, created_by_user_id)
             VALUES (:vid, :sum, :json, 0, :uid)'
        );
        $stmt->execute([
            ':vid' => $versionId,
            ':sum' => substr(trim($summary) ?: 'CMS Draft Save', 0, 255),
            ':json' => json_encode($siteSettings, JSON_THROW_ON_ERROR),
            ':uid' => $actorUserId,
        ]);

        return ['versionId' => $versionId];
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

        $this->pdo->beginTransaction();
        try {
            if (!empty($cmsPayload['siteSettings']) && is_array($cmsPayload['siteSettings'])) {
                $siteJson = json_encode($cmsPayload['siteSettings'], JSON_THROW_ON_ERROR);
                $stmt = $this->pdo->prepare(
                    'INSERT INTO cms_site_settings (setting_key, setting_value_json)
                     VALUES (:key, :val)
                     ON DUPLICATE KEY UPDATE setting_value_json = VALUES(setting_value_json)'
                );
                $stmt->execute([
                    ':key' => 'site_config',
                    ':val' => $siteJson,
                ]);

                $this->pdo->exec('UPDATE cms_content_versions SET is_published = 0 WHERE is_published = 1');
                $verStmt = $this->pdo->prepare(
                    'INSERT INTO cms_content_versions (version_id, summary, cms_config_json, is_published, created_by_user_id)
                     VALUES (:vid, :sum, :json, 1, :uid)
                     ON DUPLICATE KEY UPDATE summary = VALUES(summary), cms_config_json = VALUES(cms_config_json), is_published = 1'
                );
                $verStmt->execute([
                    ':vid' => $versionTag,
                    ':sum' => substr((string) ($manifest['summary'] ?? 'CMS live publish'), 0, 255),
                    ':json' => $siteJson,
                    ':uid' => $actorUserId,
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

    public function rollbackToVersion(string $versionTag, int $actorUserId): array
    {
        if ($versionTag === '') {
            throw new RuntimeException('Target deployment versionTag is required.');
        }

        $depStmt = $this->pdo->prepare('SELECT * FROM cms_deployments WHERE version_tag = :tag LIMIT 1');
        $depStmt->execute([':tag' => $versionTag]);
        $dep = $depStmt->fetch();
        if (!$dep) {
            throw new RuntimeException("Deployment release {$versionTag} not found.");
        }

        $verStmt = $this->pdo->prepare('SELECT cms_config_json FROM cms_content_versions WHERE version_id = :vid LIMIT 1');
        $verStmt->execute([':vid' => $versionTag]);
        $configJson = $verStmt->fetchColumn();

        if (!is_string($configJson) || $configJson === '') {
            $backupFile = rtrim($this->backupsDir, '/') . '/' . basename((string) $dep['backup_archive_ref']);
            if (is_file($backupFile)) {
                $backup = json_decode((string) file_get_contents($backupFile), true);
                foreach ((array) ($backup['settings'] ?? []) as $s) {
                    if (($s['setting_key'] ?? '') === 'site_config') {
                        $configJson = (string) ($s['setting_value_json'] ?? '');
                        break;
                    }
                }
            }
        }

        if (!is_string($configJson) || $configJson === '') {
            throw new RuntimeException("No recoverable CMS snapshot found for {$versionTag}.");
        }

        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                "INSERT INTO cms_site_settings (setting_key, setting_value_json)
                 VALUES ('site_config', :val)
                 ON DUPLICATE KEY UPDATE setting_value_json = VALUES(setting_value_json)"
            )->execute([':val' => $configJson]);

            $this->pdo->exec('UPDATE cms_content_versions SET is_published = 0 WHERE is_published = 1');
            $this->pdo->prepare('UPDATE cms_content_versions SET is_published = 1 WHERE version_id = :vid')
                ->execute([':vid' => $versionTag]);

            $this->pdo->exec("UPDATE cms_deployments SET status = 'rolled_back' WHERE status = 'active'");
            $this->pdo->prepare("UPDATE cms_deployments SET status = 'active', published_by_user_id = :uid WHERE version_tag = :tag")
                ->execute([':uid' => $actorUserId, ':tag' => $versionTag]);

            $this->pdo->commit();
            return ['versionTag' => $versionTag, 'rolledBack' => true];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function buildSitemapXml(string $baseUrl): string
    {
        $base = rtrim($baseUrl, '/');
        $today = gmdate('Y-m-d');
        $staticUrls = [
            ['path' => '/', 'priority' => '1.0', 'freq' => 'daily'],
            ['path' => '/about-us', 'priority' => '0.8', 'freq' => 'monthly'],
            ['path' => '/apartments', 'priority' => '0.9', 'freq' => 'weekly'],
            ['path' => '/rooms', 'priority' => '0.9', 'freq' => 'weekly'],
            ['path' => '/gallery', 'priority' => '0.7', 'freq' => 'weekly'],
            ['path' => '/special-offers', 'priority' => '0.8', 'freq' => 'weekly'],
            ['path' => '/online-booking', 'priority' => '0.9', 'freq' => 'daily'],
            ['path' => '/contact-us', 'priority' => '0.7', 'freq' => 'monthly'],
            ['path' => '/terms-of-service', 'priority' => '0.5', 'freq' => 'yearly'],
        ];

        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ];

        foreach ($staticUrls as $item) {
            $loc = $item['path'] === '/' ? ($base . '/') : ($base . $item['path']);
            $lines[] = "  <url><loc>{$esc($loc)}</loc><lastmod>{$today}</lastmod><changefreq>{$item['freq']}</changefreq><priority>{$item['priority']}</priority></url>";
        }

        $props = $this->pdo->query('SELECT slug, DATE(updated_at) AS upd FROM properties WHERE is_active = 1 AND archived_at IS NULL ORDER BY id ASC')->fetchAll();
        foreach ($props as $prop) {
            $loc = $base . '/properties/' . $prop['slug'];
            $lastmod = !empty($prop['upd']) ? (string) $prop['upd'] : $today;
            $lines[] = "  <url><loc>{$esc($loc)}</loc><lastmod>{$esc($lastmod)}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>";
        }

        $lines[] = '</urlset>';
        return implode("\n", $lines);
    }

    public function buildRobotsTxt(string $baseUrl, string $portalRouteSlug): string
    {
        $base = rtrim($baseUrl, '/');
        $portal = '/' . trim($portalRouteSlug, '/');
        return implode("\n", [
            'User-agent: *',
            'Allow: /',
            'Disallow: /api/',
            "Disallow: {$portal}",
            'Disallow: /booking-confirmation',
            "Sitemap: {$base}/sitemap.xml",
            '',
        ]);
    }

    public function exportBackupSnapshot(): array
    {
        return [
            'exportedAt' => gmdate('c'),
            'properties' => $this->pdo->query('SELECT * FROM properties ORDER BY id ASC')->fetchAll(),
            'customers' => $this->pdo->query('SELECT * FROM customers ORDER BY id ASC')->fetchAll(),
            'bookings' => $this->pdo->query('SELECT id, booking_code, invoice_number, customer_id, property_id, booking_mode_applied, duration_type, check_in_date, check_out_date, occupants, status, payment_status, unit_rate_pkr, base_rent_pkr, discount_pkr, applied_offer_id, applied_offer_title, net_rent_pkr, security_deposit_pkr, total_payable_pkr, advance_paid_pkr, outstanding_balance_pkr, receipt_reference, notes, created_at, updated_at FROM bookings ORDER BY id ASC')->fetchAll(),
            'financialAccounts' => $this->pdo->query('SELECT * FROM financial_accounts ORDER BY id ASC')->fetchAll(),
            'securityDeposits' => $this->pdo->query('SELECT * FROM security_deposits ORDER BY id ASC')->fetchAll(),
            'guestReviews' => $this->pdo->query('SELECT * FROM guest_reviews ORDER BY id ASC')->fetchAll(),
            'seasonalOffers' => $this->pdo->query('SELECT * FROM seasonal_offers ORDER BY id ASC')->fetchAll(),
            'cmsSettings' => $this->pdo->query('SELECT * FROM cms_site_settings')->fetchAll(),
            'themeVersions' => $this->pdo->query('SELECT * FROM cms_theme_versions ORDER BY id DESC')->fetchAll(),
            'seoRedirects' => $this->pdo->query('SELECT * FROM cms_seo_redirects ORDER BY id ASC')->fetchAll(),
        ];
    }
}
