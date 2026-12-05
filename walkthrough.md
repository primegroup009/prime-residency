# Prime Executive Residency — Production Readiness Walkthrough

## Architecture Summary
Prime Executive Residency (`https://primeexecutiveresidency.com`) is structured for Hostinger Premium shared hosting with three clear runtime layers and zero desktop/Node server dependencies:
1. **Public Booking Website (`/src`, `prime-executive-residency/apps/booking-website`)**: Static React + TypeScript + Vite SPA using clean HTML5 History URLs (`/`, `/about-us`, `/apartments`, `/rooms`, `/properties/:slug`, `/special-offers`, `/gallery`, `/online-booking`, `/contact-us`, `/terms-of-service`).
2. **Private Browser Management Portal (`prime-executive-residency/apps/management-portal`)**: Served only on the configurable hidden slug (default `/per-management-access`, marked `noindex, nofollow`), wired directly to the PHP REST API (`apiClient.ts`) for inventory, bookings, CRM, ledger finance, security deposit liability tracking, inquiries, staff RBAC, CMS publishing/rollback, reviews, offers, and theme studio.
3. **PHP 8.2+ REST API & MySQL/MariaDB Backend (`prime-executive-residency/backend`)**: PDO prepared-statement services, SQL schema migrations (`001` through `005`), server-side SEO router (`seo-router.php`), and Hostinger `.htaccess` routing rules (`public/.htaccess`).

---

# Security Summary

- **Authentication & Initial Setup**: All hardcoded passwords, demo login hints, and client-side bypass paths have been removed. Primary Super Admin `immrmujeeb@gmail.com` ships with `password_hash IS NULL` in SQL migrations until claimed once via `POST /api/v1/auth/first-time-setup` with a strong password (12+ characters including uppercase, lowercase, and digit). Self-service password reset and public staff signup are disabled; password resets display `"Please contact your administrator."`.
- **Session, CSRF & Brute-Force Protection**: Staff sessions issue random server-side tokens stored as HMAC/SHA-256 digests inside HttpOnly, SameSite=Lax cookies (`per_staff_session`), paired with CSRF tokens validated via `X-CSRF-Token` on mutating requests (`SecurityService.php`). Login enforces per-account/IP failed-attempt rate limiting and idle/absolute session expiration.
- **Hidden Portal Isolation & Access Control**: Public navigation (`filterPublicNavLinks`), footer links, `robots.txt`, and dynamic XML sitemaps strictly exclude management routes. Every `/api/v1/portal/*` and `/api/v1/cms/*` endpoint enforces session authentication, active-account status, and granular RBAC permissions server-side, while blocking deletion/demotion of the last active Super Admin.
- **Upload & Redirect Safety**: Receipt and CMS media uploads validate MIME magic bytes and file extensions server-side, rename files to opaque random UIDs outside public execution paths, and block SVG/script uploads. CMS redirects (`validateRedirectRule`) block open redirects to external origins, protocol-relative URLs, and self/portal redirect loops.
- **Server & Frontend Data Integrity**: Client-only persistence (`localStorage` store) has been completely removed; booking confirmations, availability checks, and contact inquiries never fabricate success states when the PHP backend is offline. Security deposits are segregated from P&L operating revenue in MySQL (`is_liability_account = 1`) with server-side row locking (`SELECT ... FOR UPDATE`) to prevent double refunds or over-booking.

---

## PoC Verification

- **Dependency & Bundle Security Check**: Ran package dependency cleanup (`package.json` trimmed to required frontend/tooling packages) and executed dependency audit (`bun audit`: **0 vulnerabilities** across 133 packages).
- **Automated TypeScript Unit & Logic Suite (`28/28` tests passing)**: Executed via `npx --yes tsx --test` across:
  - `pricing.test.ts` (duration units, daily/weekly/monthly pricing, per-person scaling, sequential code formatting, gender policy validation, password strength checks)
  - `offers.test.ts` (date bounds, property eligibility, discount calculations, published/enabled filtering)
  - `rbacEnforcement.test.ts` (last Super Admin guard, permission inheritance, portal slug sanitization, open-redirect blocking, public link stripping)
  - `seo.test.ts` (clean History routing normalization, legacy route redirects, 404 classification, `noindex, nofollow` enforcement on portal/404, non-fabrication of ratings when zero reviews are published)
  - `apiClient.test.ts` (MySQL row mappers, `X-CSRF-Token` header attachment, detection of network/HTML SPA fallback responses on HTTP 200 and HTTP 404 without throwing uncategorized parse crashes)
- **Production Build & Type Checks**: Verified `npx tsc --noEmit`, Vite compilation, and `npm run build`, confirming `dist/` outputs cleanly with `.htaccess`, `/assets/aistudio/image_d8889b75.png` (unchanged official logo), and all 5 residency photographs under `dist/assets/images/`.
- **Real Browser End-to-End Verification (`playwright-cli` + Chromium against `http://localhost:3000`)**:
  - Verified desktop (`1440x900`) and mobile (`390x844`) layouts across `/`, `/about-us`, `/apartments`, `/rooms`, `/properties/apartment-1`, `/special-offers`, `/gallery`, `/online-booking`, `/contact-us`, `/terms-of-service`, legacy routes (`/facilities`, `/property/apartment-1`), `/nonexistent-route-check` (404), and `/per-management-access`.
  - Confirmed `0` broken images, `0` console JS errors, `0px` horizontal overflow across desktop/mobile, clean non-hash URLs in header and footer navigation, `0` portal links exposed anywhere in the public DOM, `noindex, nofollow` applied on `/per-management-access` and 404 routes, and empty credential inputs + offline PHP banner on the portal sign-in screen.
  - Confirmed offline resilience: `/online-booking` gracefully displays a preview availability notice without raw HTML parse errors, and `/contact-us` form submission displays a clear server-unreachable notice directing guests to `03077861687` rather than generating a fake inquiry confirmation.

> **Hostinger Deployment Verification Note**: `php` and `mysql`/`mariadb` CLI binaries are not installed in this build container. Therefore, live PHP 8.2+ execution, MySQL SQL migrations (`001`–`005`), `.htaccess` server rewrites, authenticated staff CRUD flows, and upload persistence must be verified directly on Hostinger Premium using `prime-executive-residency/deployment/documentation/hostinger-deploy-checklist.md`.
