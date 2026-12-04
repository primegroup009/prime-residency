# Hostinger Premium Shared Hosting Deployment Checklist

1. **Create MySQL/MariaDB Database** in hPanel -> Databases -> Management.
2. **Run Incremental Migrations** sequentially (`001_initial_schema.sql`, `002_seed_initial_data.sql`, `003_reviews_offers_cms.sql`, `004_portal_rbac_theme_cms.sql`) via phpMyAdmin or `Migrator.php` without dropping existing operational records.
3. **Upload PHP Backend** into `/home/<user>/domains/primeexecutiveresidency.com/public_html/api` (keep `.env` outside `public_html` or protected by `.htaccess`).
4. **Build Static Frontends** (`booking-website` and private `management-portal` bundle) via `npm run build` and upload `dist/` artifacts to `public_html/`. Keep management portal access strictly on the configured private route (`/per-management-access` or Super-Admin-configured slug) with no public navigation links.
5. **Initialize Primary Super Admin** (`immrmujeeb@gmail.com`) via the private management setup flow over HTTPS immediately after initial deployment.
6. **Verify Security Controls**: confirm `/api/config/`, `/api/migrations/`, `.env`, and unauthenticated `/api/v1/portal/*` or `/api/v1/cms/*` requests return HTTP 401/403.
