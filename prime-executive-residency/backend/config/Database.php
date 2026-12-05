<?php

declare(strict_types=1);

namespace Per\Config;

use PDO;
use PDOException;
use RuntimeException;

final class Env
{
    private static array $vars = [];

    public static function load(string $envPath): void
    {
        $candidates = [$envPath, dirname(__DIR__, 2) . '/.env'];
        $target = null;
        foreach ($candidates as $path) {
            if ($path !== '' && is_file($path) && is_readable($path)) {
                $target = $path;
                break;
            }
        }
        if ($target === null) {
            return;
        }

        $lines = file($target, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            return;
        }
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }
            $parts = explode('=', $trimmed, 2);
            if (count($parts) === 2) {
                $key = trim($parts[0]);
                $val = trim($parts[1], " \t\n\r\0\x0B\"'");
                self::$vars[$key] = $val;
            }
        }

        if (strtolower(self::get('APP_ENV', 'production')) === 'production') {
            @ini_set('display_errors', '0');
            @ini_set('log_errors', '1');
        }
    }

    public static function get(string $key, string $default = ''): string
    {
        return self::$vars[$key] ?? ($_ENV[$key] ?? (getenv($key) ?: $default));
    }

    public static function bool(string $key, bool $default = false): bool
    {
        $raw = strtolower(self::get($key, $default ? 'true' : 'false'));
        return in_array($raw, ['1', 'true', 'yes', 'on'], true);
    }

    public static function int(string $key, int $default = 0): int
    {
        $raw = self::get($key, (string) $default);
        return is_numeric($raw) ? (int) $raw : $default;
    }
}

final class Database
{
    private static ?PDO $pdo = null;

    public static function connection(): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        $host = Env::get('DB_HOST', 'localhost');
        $port = Env::get('DB_PORT', '3306');
        $dbName = Env::get('DB_NAME');
        $user = Env::get('DB_USER');
        $pass = Env::get('DB_PASS');
        $charset = Env::get('DB_CHARSET', 'utf8mb4');

        if ($dbName === '' || $user === '') {
            throw new RuntimeException('Database configuration missing. Configure .env before booting backend.');
        }

        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=%s', $host, $port, $dbName, $charset);

        try {
            $pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
            $pdo->exec("SET time_zone = '+00:00'");
            self::$pdo = $pdo;
        } catch (PDOException) {
            throw new RuntimeException('Unable to connect to MySQL/MariaDB database.');
        }

        return self::$pdo;
    }
}
