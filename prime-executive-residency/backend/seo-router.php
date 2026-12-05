<?php

declare(strict_types=1);

/**
 * Prime Executive Residency — Hostinger SEO Pre-Renderer & Legacy 301 Router
 * Serves dynamic sitemap.xml, robots.txt, 301 legacy redirects, true HTTP 404s,
 * and route-specific <title>, <meta>, canonical, OG/Twitter, and JSON-LD into dist/index.html.
 */

require_once __DIR__ . '/config/Database.php';
require_once __DIR__ . '/services/SecurityService.php';
require_once __DIR__ . '/services/CmsDeploymentService.php';

use Per\Config\Database;
use Per\Config\Env;
use Per\Services\CmsDeploymentService;
use Per\Services\SecurityService;

Env::load(__DIR__ . '/.env');

$baseUrl = rtrim(Env::get('APP_URL', 'https://primeexecutiveresidency.com'), '/');
$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$cleanPath = $requestPath === '/' ? '/' : rtrim($requestPath, '/');
$seoAction = $_GET['seo_action'] ?? '';

$pdo = null;
$portalSlug = '/per-management-access';
$redirects = [
    '/facilities' => '/about-us',
    '/about' => '/about-us',
    '/offers' => '/special-offers',
    '/contact' => '/contact-us',
    '/terms' => '/terms-of-service',
    '/booking' => '/online-booking',
];

try {
    $pdo = Database::connection();
    $security = new SecurityService($pdo);
    $policy = $security->getSecurityPolicy();
    $portalSlug = '/' . trim((string) ($policy['portalRouteSlug'] ?? '/per-management-access'), '/');

    $redirRows = $pdo->query('SELECT from_path, to_path FROM cms_seo_redirects')->fetchAll();
    foreach ($redirRows as $r) {
        $redirects['/' . trim((string) $r['from_path'], '/')] = '/' . trim((string) $r['to_path'], '/');
    }
} catch (\Throwable) {
    // Graceful static fallback if DB is temporarily unreachable
}

if ($seoAction === 'sitemap' || $cleanPath === '/sitemap.xml') {
    header('Content-Type: application/xml; charset=utf-8');
    if ($pdo instanceof PDO) {
        $cms = new CmsDeploymentService($pdo, __DIR__ . '/storage/cms', __DIR__ . '/backups/cms');
        echo $cms->buildSitemapXml($baseUrl);
    } else {
        echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n  <url><loc>{$baseUrl}/</loc></url>\n</urlset>";
    }
    exit;
}

if ($seoAction === 'robots' || $cleanPath === '/robots.txt') {
    header('Content-Type: text/plain; charset=utf-8');
    if ($pdo instanceof PDO) {
        $cms = new CmsDeploymentService($pdo, __DIR__ . '/storage/cms', __DIR__ . '/backups/cms');
        echo $cms->buildRobotsTxt($baseUrl, $portalSlug);
    } else {
        echo "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: {$portalSlug}\nSitemap: {$baseUrl}/sitemap.xml\n";
    }
    exit;
}

if (preg_match('#^/property/([a-z0-9-]+)$#i', $cleanPath, $pm) === 1) {
    header('Location: ' . $baseUrl . '/properties/' . strtolower($pm[1]), true, 301);
    exit;
}

if (isset($redirects[$cleanPath])) {
    header('Location: ' . $baseUrl . $redirects[$cleanPath], true, 301);
    exit;
}

$indexCandidates = [
    dirname(__DIR__) . '/index.html',
    __DIR__ . '/../index.html',
    $_SERVER['DOCUMENT_ROOT'] . '/index.html',
];
$html = '';
foreach ($indexCandidates as $candidate) {
    if (is_file($candidate) && is_readable($candidate)) {
        $html = (string) file_get_contents($candidate);
        break;
    }
}
if ($html === '') {
    http_response_code(404);
    echo 'Application build entry not found.';
    exit;
}

$isPortal = strcasecmp($cleanPath, $portalSlug) === 0;
$robotsMeta = 'index, follow';
$status = 200;
$title = 'Prime Executive Residency — Executive Apartments & Rooms in Rawalpindi';
$description = 'Executive furnished apartments, shared accommodations, and private single rooms in Commercial Market Satellite Town, Rawalpindi with transparent pricing.';
$ogImage = $baseUrl . '/assets/images/hero-exterior-rawalpindi.jpg';

$routeMeta = [
    '/' => [
        'Prime Executive Residency — Executive Apartments & Rooms in Rawalpindi',
        'Executive furnished apartments, managed shared accommodations, and private single rooms in Commercial Market Satellite Town, Rawalpindi. Book online with transparent pricing.',
    ],
    '/about-us' => [
        'About Us & Facilities | Prime Executive Residency Rawalpindi',
        'Learn about Prime Executive Residency in Commercial Market Satellite Town, Rawalpindi—company mission, 24/7 security, power backup, fiber Wi-Fi, and hospitality standards.',
    ],
    '/apartments' => [
        'Furnished & Shared Apartments in Rawalpindi | Prime Executive Residency',
        'Explore furnished executive suites (daily, weekly, monthly) and managed male and female residency apartments in Satellite Town, Rawalpindi.',
    ],
    '/rooms' => [
        'Private Single Executive Rooms | Prime Executive Residency Rawalpindi',
        'Quiet single executive rooms with attached bathrooms, work desks, and daily, weekly, or monthly rates in Rawalpindi.',
    ],
    '/gallery' => [
        'Property Photo Gallery | Prime Executive Residency',
        'View interior suites, executive rooms, shared residency floors, and lounges at Prime Executive Residency Rawalpindi.',
    ],
    '/special-offers' => [
        'Seasonal & Special Offers | Prime Executive Residency',
        'Approved seasonal discounts and residency promotions on executive apartments and rooms in Rawalpindi.',
    ],
    '/online-booking' => [
        'Online Booking & Instant Availability | Prime Executive Residency',
        'Check real-time property availability and book furnished apartments or rooms in Rawalpindi online.',
    ],
    '/contact-us' => [
        'Contact Us | Prime Executive Residency Rawalpindi',
        'Call or WhatsApp 03077861687, email info@primeexecutiveresidency.com, or visit Commercial Market Satellite Town, Rawalpindi.',
    ],
    '/terms-of-service' => [
        'Residency Policies & Terms of Service | Prime Executive Residency',
        'Check-in policy, refundable security deposit rules, and house residency guidelines at Prime Executive Residency.',
    ],
    '/booking-confirmation' => [
        'Booking Confirmation | Prime Executive Residency',
        'Your Prime Executive Residency booking reference and next steps.',
    ],
];

if ($isPortal) {
    $title = 'Management Portal Access | Prime Executive Residency';
    $robotsMeta = 'noindex, nofollow';
} elseif ($cleanPath === '/booking-confirmation') {
    [$title, $description] = $routeMeta['/booking-confirmation'];
    $robotsMeta = 'noindex, nofollow';
} elseif (isset($routeMeta[$cleanPath])) {
    [$title, $description] = $routeMeta[$cleanPath];
} elseif (preg_match('#^/properties/([a-z0-9-]+)$#', $cleanPath, $pm) === 1 && $pdo instanceof PDO) {
    $pStmt = $pdo->prepare('SELECT name, summary, seo_title, seo_description, hero_image FROM properties WHERE slug = :slug AND is_active = 1 AND archived_at IS NULL LIMIT 1');
    $pStmt->execute([':slug' => $pm[1]]);
    $prop = $pStmt->fetch();
    if ($prop) {
        $title = !empty($prop['seo_title']) ? (string) $prop['seo_title'] : ($prop['name'] . ' | Prime Executive Residency Rawalpindi');
        $description = !empty($prop['seo_description']) ? (string) $prop['seo_description'] : (string) $prop['summary'];
        if (!empty($prop['hero_image'])) {
            $ogImage = str_starts_with((string) $prop['hero_image'], 'http') ? (string) $prop['hero_image'] : ($baseUrl . $prop['hero_image']);
        }
    } else {
        $status = 404;
        $title = 'Page Not Found (404) | Prime Executive Residency';
        $robotsMeta = 'noindex, nofollow';
    }
} else {
    $status = 404;
    $title = 'Page Not Found (404) | Prime Executive Residency';
    $robotsMeta = 'noindex, nofollow';
}

$canonicalUrl = $baseUrl . ($cleanPath === '/' ? '/' : $cleanPath);
$esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_HTML5, 'UTF-8');

$seoHeadInjection = implode("\n    ", [
    '<meta name="robots" content="' . $esc($robotsMeta) . '" />',
    '<link rel="canonical" href="' . $esc($canonicalUrl) . '" />',
    '<meta property="og:url" content="' . $esc($canonicalUrl) . '" />',
    '<meta property="og:image" content="' . $esc($ogImage) . '" />',
    '<meta name="twitter:title" content="' . $esc($title) . '" />',
    '<meta name="twitter:description" content="' . $esc($description) . '" />',
    '<meta name="twitter:image" content="' . $esc($ogImage) . '" />',
]);

$html = preg_replace('/<title>.*?<\/title>/is', '<title>' . $esc($title) . '</title>', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="description"[^>]*>/is', '<meta name="description" content="' . $esc($description) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:title"[^>]*>/is', '<meta property="og:title" content="' . $esc($title) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:description"[^>]*>/is', '<meta property="og:description" content="' . $esc($description) . '" />', $html, 1) ?? $html;
$html = str_replace('</head>', "    {$seoHeadInjection}\n  </head>", $html);

http_response_code($status);
header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');
if ($status === 404 || $isPortal) {
    header('X-Robots-Tag: noindex, nofollow');
}

echo $html;
