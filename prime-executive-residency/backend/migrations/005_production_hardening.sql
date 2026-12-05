-- Prime Executive Residency (PER)
-- Migration 005: Production Hardening, Non-Admin RBAC Role Matrix, Inquiries,
-- Uploaded File Registry, SEO Redirects, Session Activity Tracking & Booking Lifecycle Columns.
-- Compatible with MySQL 8.0+ and MariaDB 10.6+ (Hostinger Shared Hosting).

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 1. Register inquiries.manage permission and non-admin role permission mappings
INSERT INTO permissions (permission_key, description) VALUES
  ('inquiries.manage', 'View and update guest contact inquiries')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.slug = 'super_admin';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.permission_key IN (
  'properties.view','properties.manage',
  'bookings.view','bookings.create','bookings.approve','bookings.verify_payment','bookings.checkin_checkout',
  'customers.view','customers.manage','inquiries.manage'
)
WHERE r.slug = 'operations_manager';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.permission_key IN (
  'bookings.view','bookings.verify_payment',
  'customers.view',
  'finance.view_ledger','finance.record_receipt','finance.record_expense',
  'finance.transfer_accounts','finance.approve_refunds','finance.approve_high_value',
  'audit.view'
)
WHERE r.slug = 'finance_approver';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.permission_key IN (
  'properties.view',
  'bookings.view','bookings.create','bookings.verify_payment','bookings.checkin_checkout',
  'customers.view','customers.manage',
  'finance.record_receipt','inquiries.manage'
)
WHERE r.slug = 'front_desk';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.permission_key IN (
  'properties.view','cms.edit','cms.deploy','theme.manage','backups.manage'
)
WHERE r.slug = 'cms_publisher';

-- 2. Conditional column upgrades (MySQL 8.0+ & MariaDB 10.6+ safe)
SET @db = DATABASE();

-- user_sessions.last_activity_at
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'last_activity_at');
SET @sql = IF(@c = 0, 'ALTER TABLE user_sessions ADD COLUMN last_activity_at TIMESTAMP NULL AFTER issued_at', 'SELECT 1');
PREPARE s1 FROM @sql; EXECUTE s1; DEALLOCATE PREPARE s1;

-- bookings.receipt_upload_token_hash
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'receipt_upload_token_hash');
SET @sql = IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN receipt_upload_token_hash CHAR(64) NULL AFTER receipt_file_path', 'SELECT 1');
PREPARE s2 FROM @sql; EXECUTE s2; DEALLOCATE PREPARE s2;

-- bookings.invoice_number
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'invoice_number');
SET @sql = IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN invoice_number VARCHAR(32) NULL AFTER booking_code', 'SELECT 1');
PREPARE s3 FROM @sql; EXECUTE s3; DEALLOCATE PREPARE s3;

-- bookings.checked_in_at
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'checked_in_at');
SET @sql = IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN checked_in_at TIMESTAMP NULL AFTER notes', 'SELECT 1');
PREPARE s4 FROM @sql; EXECUTE s4; DEALLOCATE PREPARE s4;

-- bookings.checked_out_at
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'checked_out_at');
SET @sql = IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN checked_out_at TIMESTAMP NULL AFTER checked_in_at', 'SELECT 1');
PREPARE s5 FROM @sql; EXECUTE s5; DEALLOCATE PREPARE s5;

-- bookings.cancelled_at
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'cancelled_at');
SET @sql = IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancelled_at TIMESTAMP NULL AFTER checked_out_at', 'SELECT 1');
PREPARE s6 FROM @sql; EXECUTE s6; DEALLOCATE PREPARE s6;

-- properties.archived_at
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'properties' AND COLUMN_NAME = 'archived_at');
SET @sql = IF(@c = 0, 'ALTER TABLE properties ADD COLUMN archived_at TIMESTAMP NULL AFTER is_active', 'SELECT 1');
PREPARE s7 FROM @sql; EXECUTE s7; DEALLOCATE PREPARE s7;

-- properties.seo_title
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'properties' AND COLUMN_NAME = 'seo_title');
SET @sql = IF(@c = 0, 'ALTER TABLE properties ADD COLUMN seo_title VARCHAR(180) NULL AFTER summary', 'SELECT 1');
PREPARE s8 FROM @sql; EXECUTE s8; DEALLOCATE PREPARE s8;

-- properties.seo_description
SET @c = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'properties' AND COLUMN_NAME = 'seo_description');
SET @sql = IF(@c = 0, 'ALTER TABLE properties ADD COLUMN seo_description VARCHAR(320) NULL AFTER seo_title', 'SELECT 1');
PREPARE s9 FROM @sql; EXECUTE s9; DEALLOCATE PREPARE s9;

-- 3. Normalize any legacy underscore property image paths in existing rows
UPDATE properties SET hero_image = '/assets/images/apartment-executive-suite.jpg'
WHERE hero_image = '/assets/images/apartment_executive_suite.jpg';
UPDATE properties SET hero_image = '/assets/images/shared-residency-suite.jpg'
WHERE hero_image = '/assets/images/shared_executive_room.jpg';
UPDATE properties SET hero_image = '/assets/images/single-room-attached-bath.jpg'
WHERE hero_image = '/assets/images/single_room_attached.jpg';

-- 4. Contact Inquiries & Uploaded Files Tables
CREATE TABLE IF NOT EXISTS contact_inquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inquiry_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(190) NULL,
  subject VARCHAR(180) NOT NULL DEFAULT 'Accommodation Inquiry',
  message TEXT NOT NULL,
  preferred_property_id INT UNSIGNED NULL,
  ip_address VARCHAR(45) NOT NULL DEFAULT '0.0.0.0',
  status ENUM('new','in_progress','resolved','archived') NOT NULL DEFAULT 'new',
  staff_notes TEXT NULL,
  assigned_to_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inquiries_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS uploaded_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  file_uid CHAR(32) NOT NULL UNIQUE,
  category ENUM('receipt','cms_media','document') NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_path VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  sha256 CHAR(64) NOT NULL,
  is_public TINYINT(1) NOT NULL DEFAULT 0,
  entity_type VARCHAR(64) NULL,
  entity_ref VARCHAR(96) NULL,
  uploaded_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_uploaded_entity (entity_type, entity_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Seed default SEO 301 redirects & ensure idleTimeoutMinutes exists in portal_security
INSERT IGNORE INTO cms_seo_redirects (from_path, to_path, status_code) VALUES
  ('/facilities', '/about-us', 301),
  ('/about', '/about-us', 301),
  ('/offers', '/special-offers', 301),
  ('/contact', '/contact-us', 301),
  ('/terms', '/terms-of-service', 301),
  ('/booking', '/online-booking', 301);

UPDATE system_settings
SET setting_value_json = JSON_SET(
  setting_value_json,
  '$.idleTimeoutMinutes',
  COALESCE(JSON_EXTRACT(setting_value_json, '$.idleTimeoutMinutes'), 60)
)
WHERE setting_key = 'portal_security';
