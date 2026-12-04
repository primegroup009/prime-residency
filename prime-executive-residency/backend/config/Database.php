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
        if (!is_file($envPath)) {
            return;
        }
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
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
            self::$pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        } catch (PDOException $e) {
            throw new RuntimeException('Unable to connect to MySQL/MariaDB database.');
        }

        return self::$pdo;
    }
}
