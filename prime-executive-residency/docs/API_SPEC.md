# Prime Executive Residency — REST API Specification

Base URL: `/api` (routed cleanly to `backend/api/index.php?route=...` via `public/.htaccess` and `backend/.htaccess`)
Response Envelope:
- Success: `{ "ok": true, "data": { ... } }`
- Error: `{ "ok": false, "error": { "code": "ERROR_CODE", "message": "...", "details": { ... } } }`

## 1. Public Endpoints (`/v1/public/*`)

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `v1/public/health` | Health check (`status`, `service`) |
| `GET` | `v1/public/site` | Published CMS site config, active theme, public media, SEO redirects |
| `GET` | `v1/public/properties` | Active, non-archived properties and pricing/occupancy fields |
| `GET` | `v1/public/properties/{slug}` | Single active property details |
| `GET` | `v1/public/reviews` | Published and approved genuine guest reviews only |
| `GET` | `v1/public/offers` | Active, enabled, published seasonal offers within UTC date range |
| `GET` | `v1/public/bookings/availability` | Live room/bed overlap and occupancy availability check |
| `POST` | `v1/public/bookings` | Guest reservation submission (returns `bookingCode`, `customerCode`, `receiptUploadToken`) |
| `POST` | `v1/public/bookings/receipt-upload` | Multipart upload for payment receipt using `bookingCode` + `token` |
| `POST` | `v1/public/inquiries` | Contact Us inquiry submission (returns `PER-INQ-...`) |
| `GET` | `v1/public/files/{fileUid}` | Stream public CMS media images cleanly with safe MIME/inline headers |
| `GET` | `v1/public/sitemap.xml` | Dynamic XML sitemap across public routes and active `/properties/{slug}` pages |
| `GET` | `v1/public/robots.txt` | Dynamic `robots.txt` disallowing `/api/` and the configured hidden portal slug |

## 2. Authentication & Session Endpoints (`/v1/auth/*`)

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `v1/auth/portal-entry?path=...` | Public | Checks if `path` matches `portal_route_slug` and whether initial Super Admin password claim is pending |
| `POST` | `v1/auth/first-time-setup` | Rate-limited | Claims initial password for seeded active Super Admin (`password_hash IS NULL`) |
| `POST` | `v1/auth/login` | Rate-limited | Issues `HttpOnly; SameSite=Lax` cookie session and returns CSRF token |
| `GET` | `v1/auth/me` | Session | Returns authenticated user permissions, CSRF token, and security policy |
| `POST` | `v1/auth/logout` | Session + CSRF | Revokes current session token in MySQL and clears cookie |
| `POST` | `v1/auth/change-password` | Session + CSRF | Verifies current password, updates hash, revokes other active sessions |

## 3. Management Portal Operations (`/v1/portal/*`, Session + CSRF + RBAC)

- **Properties**: `GET/POST v1/portal/properties`, `PUT/DELETE v1/portal/properties/{id}`
- **Customers**: `GET/POST v1/portal/customers`, `GET/PUT v1/portal/customers/{customerCode}`
- **Bookings**: `GET/POST v1/portal/bookings`, `GET/PUT v1/portal/bookings/{bookingCode}`, `POST v1/portal/bookings/{bookingCode}/{approve|reject|cancel|check-in|check-out|verify-payment}`
- **Finance & Accounting**:
  - `GET/POST v1/portal/finance/accounts`
  - `GET v1/portal/finance/ledger`
  - `GET v1/portal/finance/reports`
  - `POST v1/portal/finance/income`, `POST v1/portal/finance/expense`, `POST v1/portal/finance/transfer`, `POST v1/portal/finance/reconcile`
  - `GET/POST v1/portal/vendors`, `PUT v1/portal/vendors/{id}`
- **Security Deposits**:
  - `GET v1/portal/deposits`
  - `GET v1/portal/deposits/customer/{customerCode}`
  - `POST v1/portal/deposits/{securityCode}/{refund|deduct|transfer-revenue}`
- **Inquiries, Staff, Sessions, Settings, Backups & Uploads**:
  - `GET v1/portal/inquiries`, `PUT v1/portal/inquiries/{inquiryCode}`
  - `GET v1/portal/roles`, `GET/POST v1/portal/staff`, `PUT/DELETE v1/portal/staff/{id}`
  - `GET v1/portal/sessions`, `POST v1/portal/sessions/revoke`
  - `GET/PUT v1/portal/settings`
  - `GET v1/portal/audit-logs`, `GET v1/portal/backup`
  - `POST v1/portal/uploads`, `GET v1/portal/files/{fileUid}`

## 4. Website Control Center & Releases (`/v1/cms/*`, Session + CSRF + RBAC)

- `GET/POST v1/cms/reviews`, `PUT/DELETE v1/cms/reviews/{id}`
- `GET/POST v1/cms/offers`, `PUT/DELETE v1/cms/offers/{id}`
- `GET/POST v1/cms/theme` (draft/published versions & snapshot rollback)
- `GET/POST v1/cms/media`, `PUT/DELETE v1/cms/media/{id}`
- `PUT v1/cms/seo` (dynamic internal redirect rules)
- `GET v1/portal/cms/state`, `POST v1/portal/cms/draft`
- `POST v1/cms/publish` (creates release manifest SHA-256 + pre-deploy backup), `POST v1/cms/rollback`
