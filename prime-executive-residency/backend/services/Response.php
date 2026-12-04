<?php

declare(strict_types=1);

namespace Per\Services;

use Per\Config\Env;

final class Response
{
    public static function applyCorsAndSecurityHeaders(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $allowed = array_filter(array_map('trim', explode(',', Env::get('ALLOWED_ORIGINS'))));

        if ($origin !== '' && in_array($origin, $allowed, true)) {
            header("Access-Control-Allow-Origin: {$origin}");
            header('Access-Control-Allow-Credentials: true');
            header('Vary: Origin');
        }

        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, X-Requested-With');
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store, no-cache, must-revalidate');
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
}
