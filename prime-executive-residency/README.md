# Prime Executive Residency (PER) Ecosystem Monorepo

Production-oriented management, booking, financial ledger, Website Control Center, and theme/CMS deployment ecosystem engineered for Hostinger Premium PHP 8.2+ & MySQL/MariaDB hosting.

## Monorepo Layout
- `apps/booking-website/` — Responsive public property & online booking website
- `apps/management-portal/` — Private browser-based executive operations, finance, RBAC, and Website Control Center portal (served over a Super-Admin-configurable hidden route)
- `backend/` — PHP 8.2+ REST API, PDO MySQL/MariaDB schema, incremental migrations, Argon2id/Bcrypt auth, RBAC, and CMS deployment API
- `shared/` — Shared TypeScript domain contracts, pricing calculators, offer validation, sequential ID helpers, RBAC permission checks, and validators
- `deployment/` — CMS manifest schemas and Hostinger deployment checklists
- `docs/` — Architecture and security baseline documentation
