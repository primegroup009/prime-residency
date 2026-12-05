# Hostinger Premium Shared Hosting Deployment & Rollback Guide

## 1. Create MySQL / MariaDB Database
1. Log into Hostinger **hPanel -> Databases -> Management** and create a new MySQL/MariaDB database and user (MySQL 8.0+ or MariaDB 10.6+).
2. Run migrations sequentially (without dropping existing operational data) via phpMyAdmin or PHP CLI:
   - `prime-executive-residency/backend/migrations/001_initial_schema.sql`
   - `prime-executive-residency/backend/migrations/002_seed_initial_data.sql`
   - `prime-executive-residency/backend/migrations/003_reviews_offers_cms.sql`
   - `prime-executive-residency/backend/migrations/004_portal_rbac_theme_cms.sql`
   - `prime-executive-residency/backend/migrations/005_production_hardening.sql`
   - Or run: `php prime-executive-residency/backend/database/Migrator.php`

## 2. Configure PHP 8.2+ Backend (`public_html/api/`)
1. Copy `prime-executive-residency/backend/` contents into `/home/<cpanel_user>/domains/primeexecutiveresidency.com/public_html/api/` (keeping `seo-router.php` accessible at `api/seo-router.php` or referenced by `public_html/.htaccess`).
2. Copy `prime-executive-residency/backend/.env.example` to `api/.env` (or configure `.env` outside `public_html` if preferred) and fill in production DB credentials (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `APP_URL=https://primeexecutiveresidency.com`, `APP_ENV=production`).
3. Ensure `api/storage/uploads`, `api/storage/cms`, and `api/backups/cms` are writable (`0750`) by PHP and blocked from direct Apache HTTP access via `backend/.htaccess`.
4. Select **PHP 8.2** (or 8.3) in Hostinger **hPanel -> Advanced -> PHP Configuration** with `pdo_mysql`, `fileinfo`, `json`, `mbstring`, and `openssl` enabled.

## 3. Build & Upload Static Frontend (`public_html/`)
1. Locally run:
   ```bash
   npm ci
   npm run lint
   npm run build
   ```
2. Verify `dist/` contains:
   - `index.html` and compiled `assets/*.js`, `assets/*.css`
   - `.htaccess` (copied from `public/.htaccess`)
   - Official brand logo at `assets/aistudio/image_d8889b75.png`
   - Curated property photography under `assets/images/`
3. Upload the contents of `dist/` into `/home/<cpanel_user>/domains/primeexecutiveresidency.com/public_html/` using a clean deploy or atomic folder swap. Confirm `public_html/.htaccess` rewrites `/api/*` to `api/api/index.php?route=...` (adjust the `RewriteRule` target if placing `backend/` contents directly in `public_html/api/`).

## 4. Initial Super Admin Setup & Live Verification
1. Open `https://primeexecutiveresidency.com/per-management-access` over HTTPS immediately after deployment.
2. Select **Initial Super Admin Setup**, enter `immrmujeeb@gmail.com`, and set a strong 12+ character mixed-case + numeric password.
3. Verify security and SEO responses on the live domain:
   - `https://primeexecutiveresidency.com/api/v1/public/health` returns `{ "ok": true }`.
   - Direct requests to `https://primeexecutiveresidency.com/api/.env`, `/api/config/Database.php`, and `/api/migrations/001_initial_schema.sql` return HTTP `403`.
   - Unauthenticated requests to `/api/v1/portal/bookings` and `/api/v1/cms/reviews` return HTTP `401`.
   - `https://primeexecutiveresidency.com/sitemap.xml` and `/robots.txt` return dynamic XML/TXT excluding `/per-management-access`.
   - Unknown paths (e.g., `/nonexistent-check`) return HTTP `404` with `noindex, nofollow`.

## 5. Rollback Procedure
- **CMS / Content Rollback**: In Management Portal -> Website Control -> Publish & Releases, click **Rollback** next to any previous snapshot (`deployment_releases` + `cms_versions`) to restore content without affecting bookings or ledgers.
- **Database Rollback**: Before applying schema changes on an active database, export a full MySQL dump from hPanel (`mysqldump`). Keep the pre-deploy SQL snapshot and previous `public_html` archive for instant restoration if needed.
