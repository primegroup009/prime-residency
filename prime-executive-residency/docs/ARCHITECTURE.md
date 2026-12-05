# Prime Executive Residency — System Architecture

## Platform Topology

Prime Executive Residency operates cleanly on Hostinger Premium shared hosting with zero permanently running Node.js production server, zero Electron desktop client, and zero external SaaS/BaaS dependencies:

1. **Public Booking Website (`prime-executive-residency/apps/booking-website`)**: Static React + TypeScript SPA built via Vite into `dist/` and served under Hostinger `public_html/`. Uses clean HTML5 History API routing (`/`, `/about-us`, `/apartments`, `/rooms`, `/properties/{slug}`, `/gallery`, `/special-offers`, `/contact-us`, `/terms-of-service`, `/online-booking`, `/booking-confirmation`) with legacy URL redirects and a dedicated `404` page.
2. **Private Management Portal (`prime-executive-residency/apps/management-portal`)**: Browser-based operational workspace accessed exclusively via a Super-Admin-configurable hidden route (default `/per-management-access`) with `noindex, nofollow` metadata and zero links from any public navigation or sitemap.
3. **PHP 8.2+ REST API & SEO Router (`prime-executive-residency/backend`)**:
   - `backend/api/index.php`: Stateless HTTP JSON REST API backed by PDO MySQL/MariaDB.
   - `backend/seo-router.php`: Server-side crawler/SSR meta injector returning HTTP `301` redirects, dynamic `title`/`meta`/`canonical`/`og:*`/`JSON-LD` tags, HTTP `404` for unknown routes, and `noindex, nofollow` for private routes.
4. **Central MySQL 8.0+ / MariaDB 10.6+ Database (`backend/migrations/001`–`005`)**: Managed via `Migrator.php` and incremental SQL migrations.

## Domain Isolation & Data Integrity

- **Zero Fake Persistence**: Every guest booking, payment receipt upload, contact inquiry, staff login, first-time setup claim, ledger entry, and CMS update commits directly to MySQL over the PHP API and verifies server confirmation before reporting success.
- **Zero Fabricated Reviews or Ratings**: `guest_reviews` starts empty until real verified reviews are added by management; the homepage reviews section and Schema.org `AggregateRating`/`Review` nodes remain omitted whenever zero approved published reviews exist.
- **Sequential IDs**: `PER-CUS-YYYY-NNNNN`, `PER-BKG-YYYY-NNNNN`, `PER-SEC-YYYY-NNNNN`, `PER-TXN-YYYY-NNNNN`, `PER-INV-YYYY-NNNNN`, and `PER-INQ-YYYY-NNNNN` are generated atomically inside MySQL `SELECT ... FOR UPDATE` row locks.
- **Security Deposit Liability Segregation**: Deposits are stored in dedicated liability accounts (`is_liability_account = 1`) and `security_deposits`, excluded from operating revenue until a verified damage deduction or revenue forfeiture is recorded.
- **CMS Version Isolation**: Website CMS drafts, published snapshots, theme versions, and release rollbacks modify only `cms_*` and `deployment_releases` tables, never touching reservations, guests, financial ledgers, or staff access records.
