-- Prime Executive Residency (PER)
-- Migration 001: Core Schema for MySQL 8.0+ / MariaDB 10.6+ (Hostinger Premium Compatible)

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS schema_migrations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version VARCHAR(64) NOT NULL UNIQUE,
  checksum_sha256 CHAR(64) NOT NULL,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Users, RBAC, Sessions & Security
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NULL,
  is_super_admin TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  password_changed_at TIMESTAMP NULL,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  permission_key VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id BIGINT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  granted TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, permission_id),
  CONSTRAINT fk_up_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_up_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(64) PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  csrf_token CHAR(64) NOT NULL,
  device_label VARCHAR(120) NOT NULL DEFAULT 'Web Browser',
  ip_address VARCHAR(45) NOT NULL,
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_sess_user_active (user_id, revoked_at, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  succeeded TINYINT(1) NOT NULL DEFAULT 0,
  attempted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_login_email_ip_time (email, ip_address, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_email VARCHAR(190) NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_ref VARCHAR(100) NOT NULL,
  summary TEXT NOT NULL,
  metadata_json JSON NULL,
  ip_address VARCHAR(45) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_entity (entity_type, entity_ref),
  INDEX idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Sequential Business ID Registry (PER-CUS-YYYY-00001, PER-BKG-YYYY-00001, PER-SEC-YYYY-00001)
CREATE TABLE IF NOT EXISTS id_sequences (
  sequence_key VARCHAR(32) NOT NULL,
  sequence_year SMALLINT UNSIGNED NOT NULL,
  last_number INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (sequence_key, sequence_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Configurable Property Inventory
CREATE TABLE IF NOT EXISTS properties (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  category ENUM('furnished_apartment', 'shared_apartment', 'single_room') NOT NULL,
  floor_label VARCHAR(64) NOT NULL,
  gender_policy ENUM('any', 'female', 'male') NOT NULL DEFAULT 'any',
  booking_mode ENUM('instant', 'approval_required') NOT NULL DEFAULT 'approval_required',
  pricing_model ENUM('per_unit', 'per_person') NOT NULL DEFAULT 'per_unit',
  supported_durations_json JSON NOT NULL,
  min_daily_rate_pkr DECIMAL(12,2) NULL,
  max_daily_rate_pkr DECIMAL(12,2) NULL,
  default_weekly_rate_pkr DECIMAL(12,2) NULL,
  min_monthly_rate_pkr DECIMAL(12,2) NULL,
  security_deposit_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  min_occupants TINYINT UNSIGNED NOT NULL DEFAULT 1,
  max_occupants TINYINT UNSIGNED NOT NULL DEFAULT 1,
  current_occupancy TINYINT UNSIGNED NOT NULL DEFAULT 0,
  attached_bath TINYINT(1) NOT NULL DEFAULT 1,
  furnished TINYINT(1) NOT NULL DEFAULT 1,
  amenities_json JSON NOT NULL,
  summary VARCHAR(280) NOT NULL,
  description TEXT NOT NULL,
  hero_image VARCHAR(255) NOT NULL,
  gallery_images_json JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Customers & Bookings (Guest Bookings Supported)
CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NULL,
  phone VARCHAR(32) NOT NULL,
  cnic_or_passport VARCHAR(64) NULL,
  gender ENUM('male', 'female', 'unspecified') NOT NULL DEFAULT 'unspecified',
  is_guest_booking TINYINT(1) NOT NULL DEFAULT 1,
  emergency_contact VARCHAR(150) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_customer_phone (phone),
  INDEX idx_customer_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  customer_id BIGINT UNSIGNED NOT NULL,
  property_id INT UNSIGNED NOT NULL,
  booking_mode_applied ENUM('instant', 'approval_required') NOT NULL,
  duration_type ENUM('daily', 'weekly', 'monthly') NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  occupants TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status ENUM('pending_approval','approved_awaiting_payment','confirmed','checked_in','checked_out','cancelled','rejected') NOT NULL,
  payment_status ENUM('unpaid','receipt_uploaded','verified','rejected') NOT NULL DEFAULT 'unpaid',
  unit_rate_pkr DECIMAL(12,2) NOT NULL,
  base_rent_pkr DECIMAL(12,2) NOT NULL,
  discount_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  net_rent_pkr DECIMAL(12,2) NOT NULL,
  security_deposit_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_payable_pkr DECIMAL(12,2) NOT NULL,
  advance_paid_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  outstanding_balance_pkr DECIMAL(12,2) NOT NULL,
  receipt_reference VARCHAR(120) NULL,
  receipt_file_path VARCHAR(255) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bkg_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_bkg_property FOREIGN KEY (property_id) REFERENCES properties(id),
  INDEX idx_bkg_dates (property_id, check_in_date, check_out_date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Financial Accounts, Ledger & Security Deposits (Liabilities)
CREATE TABLE IF NOT EXISTS financial_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  account_type ENUM('cash_in_hand','bank_account','security_deposit_liability','other_account') NOT NULL,
  is_liability_account TINYINT(1) NOT NULL DEFAULT 0,
  bank_name VARCHAR(120) NULL,
  account_number_masked VARCHAR(64) NULL,
  current_balance_pkr DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendors (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  bank_details VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_deposits (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  security_code VARCHAR(32) NOT NULL UNIQUE,
  booking_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  received_account_id INT UNSIGNED NOT NULL,
  received_amount_pkr DECIMAL(12,2) NOT NULL,
  deduction_amount_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  refunded_amount_pkr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  refundable_balance_pkr DECIMAL(12,2) NOT NULL,
  status ENUM('held_liability','refund_pending_approval','partially_refunded','fully_refunded','forfeited_to_revenue') NOT NULL DEFAULT 'held_liability',
  deduction_reason TEXT NULL,
  refund_approval_state ENUM('not_required','pending_approval','approved','rejected') NOT NULL DEFAULT 'not_required',
  approved_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sec_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
  CONSTRAINT fk_sec_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_sec_account FOREIGN KEY (received_account_id) REFERENCES financial_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ledger_transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_ref VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(96) NOT NULL UNIQUE,
  entry_type ENUM('rent_receipt','security_deposit_receipt','security_refund','security_deduction','operating_expense','account_transfer','other_income') NOT NULL,
  account_id INT UNSIGNED NOT NULL,
  counter_account_id INT UNSIGNED NULL,
  amount_pkr DECIMAL(14,2) NOT NULL,
  direction ENUM('credit','debit') NOT NULL,
  is_liability_movement TINYINT(1) NOT NULL DEFAULT 0,
  customer_id BIGINT UNSIGNED NULL,
  booking_id BIGINT UNSIGNED NULL,
  security_deposit_id BIGINT UNSIGNED NULL,
  vendor_id INT UNSIGNED NULL,
  description VARCHAR(255) NOT NULL,
  approval_state ENUM('not_required','pending_approval','approved','rejected') NOT NULL DEFAULT 'not_required',
  approved_by_user_id BIGINT UNSIGNED NULL,
  created_by_user_id BIGINT UNSIGNED NOT NULL,
  occurred_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ledger_acc FOREIGN KEY (account_id) REFERENCES financial_accounts(id),
  CONSTRAINT fk_ledger_counter FOREIGN KEY (counter_account_id) REFERENCES financial_accounts(id),
  CONSTRAINT fk_ledger_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id),
  INDEX idx_ledger_refs (customer_id, booking_id, security_deposit_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Desktop Offline Sync Deduplication & History
CREATE TABLE IF NOT EXISTS sync_receipts (
  client_txn_id VARCHAR(96) PRIMARY KEY,
  operation VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_ref VARCHAR(96) NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('synced','conflict','rejected') NOT NULL,
  conflict_reason VARCHAR(255) NULL,
  processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Website CMS & Deployment Version History (Isolated from Operational Tables)
CREATE TABLE IF NOT EXISTS cms_site_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_pages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  seo_title VARCHAR(180) NOT NULL,
  seo_description VARCHAR(320) NOT NULL,
  content_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_deployments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version_tag VARCHAR(64) NOT NULL UNIQUE,
  manifest_hash_sha256 CHAR(64) NOT NULL,
  method ENUM('zip_upload','direct_api') NOT NULL,
  published_by_user_id BIGINT UNSIGNED NOT NULL,
  summary VARCHAR(255) NOT NULL,
  files_count INT UNSIGNED NOT NULL DEFAULT 0,
  backup_archive_ref VARCHAR(255) NOT NULL,
  status ENUM('active','superseded','rolled_back') NOT NULL DEFAULT 'active',
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_deploy_user FOREIGN KEY (published_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
