# Prime Executive Residency — System Architecture

## Platform Topology
1. **Public Booking Website (`apps/booking-website`)**: Static React + TypeScript SPA served from Hostinger `public_html/`, reading published CMS configuration, theme tokens, public properties, approved reviews, and active seasonal offers, and submitting guest bookings over HTTPS to `/api/v1/public/*`.
2. **Private Management Portal (`apps/management-portal`)**: Browser-based SPA accessed via a Super-Admin-configurable direct route (default `/per-management-access`) and completely excluded from public website navigation. Protected by Argon2id/Bcrypt authentication, HttpOnly session cookies, CSRF tokens, rate limiting, and server-verified RBAC permissions. Includes full Website Control Center (Content, Theme & Branding Studio, Media Library, Navigation, SEO, and Release/Rollback Packaging).
3. **PHP 8.2+ REST API (`backend/`)**: Zero-Node-server production backend compatible with Hostinger Premium Apache + MySQL/MariaDB.

## Domain Isolation & Data Integrity
- **Sequential IDs**: `PER-CUS-YYYY-NNNNN`, `PER-BKG-YYYY-NNNNN`, and `PER-SEC-YYYY-NNNNN` are generated exclusively inside MySQL `SELECT ... FOR UPDATE` transactions.
- **Security Deposits**: Segregated as liabilities (`is_liability_account = 1`) in `financial_accounts` and `security_deposits`, never counted as operating revenue.
- **CMS & Theme Isolation**: CMS and Theme edits use draft/preview/publish versioned snapshots and modify only CMS/theme/media tables, leaving operational tables (`bookings`, `customers`, `financial_accounts`, `ledger_transactions`, `users`) untouched.
