# Security Baseline — Prime Executive Residency

- **Primary Super Admin**: `immrmujeeb@gmail.com` seeded with `password_hash = NULL` and `must_change_password = 1`. No hardcoded passwords exist anywhere in source control.
- **Password Hashing**: `PASSWORD_ARGON2ID` (64 MiB memory, 4 iterations) with `PASSWORD_BCRYPT` fallback only if Argon2id is unavailable on host PHP build.
- **Session & CSRF Defense**: Opaque 256-bit tokens hashed with SHA-256 server-side, issued in `HttpOnly; Secure; SameSite=Lax` cookies, paired with per-session CSRF tokens validated on all state-changing requests.
- **Brute-Force Protection**: IP + email sliding-window rate limiter (`login_attempts`).
- **Account Lifecycle**: No public staff registration; no self-service forgot-password flow ("Contact Administrator").
- **Database Safety**: All PDO queries enforce `ATTR_EMULATE_PREPARES => false` with bound parameters.
