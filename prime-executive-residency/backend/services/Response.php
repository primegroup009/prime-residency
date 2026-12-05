<?php

declare(strict_types=1);

namespace Per\Services;

use Per\Config\Env;

final class Response
{
    public static function applyCorsAndSecurityHeaders(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $allowed = array_values(array_filter(array_map('trim', explode(',', Env::get('ALLOWED_ORIGINS')))));
        $appUrl = rtrim(Env::get('APP_URL', 'https://primeexecutiveresidency.com'), '/');
        if ($appUrl !== '' && !in_array($appUrl, $allowed, true)) {
            $allowed[] = $appUrl;
        }

        if ($origin !== '' && in_array($origin, $allowed, true)) {
            header("Access-Control-Allow-Origin: {$origin}");
            header('Access-Control-Allow-Credentials: true');
            header('Vary: Origin');
        }

        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, X-Requested-With');
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: geolocation=(), microphone=(), camera=()');
        header("Content-Security-Policy: default-src 'none'; frame-ancestors 'self'");
        header('Cache-Control: no-store, no-cache, must-revalidate');

        $isHttps = Env::bool('FORCE_HTTPS', false) || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
        if ($isHttps) {
            header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
        }
    }

    public static function success(mixed $data, int $status = 200, array $extraMeta = []): never
    {
        http_response_code($status);
        echo json_encode([
            'ok' => true,
            'data' => $data,
            'meta' => array_merge([
                'requestId' => bin2hex(random_bytes(8)),
                'timestamp' => gmdate('c'),
            ], $extraMeta),
        ], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        exit;
    }

    public static function error(string $code, string $message, int $status = 400, array $details = []): never
    {
        http_response_code($status);
        $error = [
            'code' => $code,
            'message' => $message,
        ];
        if ($details !== []) {
            $error['details'] = $details;
        }
        echo json_encode([
            'ok' => false,
            'error' => $error,
            'meta' => [
                'requestId' => bin2hex(random_bytes(8)),
                'timestamp' => gmdate('c'),
            ],
        ], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        exit;
    }

    public static function raw(string $body, string $contentType, int $status = 200, array $extraHeaders = []): never
    {
        http_response_code($status);
        header("Content-Type: {$contentType}");
        header('X-Content-Type-Options: nosniff');
        foreach ($extraHeaders as $key => $val) {
            header("{$key}: {$val}");
        }
        echo $body;
        exit;
    }

    public static function streamFile(string $absolutePath, string $mimeType, string $downloadName): never
    {
        if (!is_file($absolutePath) || !is_readable($absolutePath)) {
            self::error('FILE_NOT_FOUND', 'Requested file does not exist.', 404);
        }
        $safeName = preg_replace('/[^a-zA-Z0-9._-]/', '_', $downloadName) ?: 'file';
        http_response_code(200);
        header("Content-Type: {$mimeType}");
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, no-store');
        header("Content-Disposition: inline; filename=\"{$safeName}\"");
        header('Content-Length: ' . (string) filesize($absolutePath));
        readfile($absolutePath);
        exit;
    }
}
