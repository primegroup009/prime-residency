<?php

declare(strict_types=1);

namespace Per\Database;

use PDO;
use RuntimeException;

final class Migrator
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly string $migrationsDir
    ) {}

    public function run(): array
    {
        $files = glob(rtrim($this->migrationsDir, '/') . '/*.sql');
        if ($files === false) {
            return [];
        }
        sort($files, SORT_STRING);

        $this->ensureMigrationsTable();
        $applied = $this->getAppliedVersions();
        $executed = [];

        foreach ($files as $file) {
            $version = basename($file);
            $sql = file_get_contents($file);
            if ($sql === false) {
                throw new RuntimeException("Unable to read migration file: {$version}");
            }
            $checksum = hash('sha256', $sql);

            if (isset($applied[$version])) {
                if ($applied[$version] !== $checksum) {
                    throw new RuntimeException("Checksum mismatch on already-applied migration: {$version}");
                }
                continue;
            }

            $this->pdo->exec($sql);
            $stmt = $this->pdo->prepare(
                'INSERT INTO schema_migrations (version, checksum_sha256) VALUES (:version, :checksum)'
            );
            $stmt->execute(['version' => $version, 'checksum' => $checksum]);
            $executed[] = $version;
        }

        return $executed;
    }

    private function ensureMigrationsTable(): void
    {
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS schema_migrations (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                version VARCHAR(64) NOT NULL UNIQUE,
                checksum_sha256 CHAR(64) NOT NULL,
                applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    private function getAppliedVersions(): array
    {
        $rows = $this->pdo->query('SELECT version, checksum_sha256 FROM schema_migrations')->fetchAll();
        $map = [];
        foreach ($rows as $row) {
            $map[$row['version']] = $row['checksum_sha256'];
        }
        return $map;
    }
}
