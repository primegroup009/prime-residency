-- Prime Executive Residency (PER)
-- Migration 004: Incremental schema additions for System Settings, Private Portal Slug,
-- Theme Versioning, Media Library, SEO/Redirects, and Granular Theme/Settings Permissions.
-- Preserves all existing operational records (users, properties, bookings, finance, deposits, reviews, offers).

INSERT INTO permissions (permission_key, description) VALUES
  ('theme.manage', 'Configure draft and published website theme, branding, typography, and layout'),
  ('settings.manage', 'Manage private portal route slug, session policy, and system security settings')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.slug = 'super_admin';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.permission_key = 'theme.manage'
WHERE r.slug = 'cms_publisher';

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value_json JSON NOT NULL,
  updated_by_user_id BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO system_settings (setting_key, setting_value_json) VALUES
  ('portal_security', JSON_OBJECT(
    'portalRouteSlug', '/per-management-access',
    'sessionTtlMinutes', 480,
    'maxFailedLoginAttempts', 5,
    'lockoutMinutes', 15
  ))
ON DUPLICATE KEY UPDATE setting_key = setting_key;

CREATE TABLE IF NOT EXISTS cms_theme_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version_id VARCHAR(64) NOT NULL UNIQUE,
  label VARCHAR(160) NOT NULL,
  theme_json JSON NOT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  is_draft TINYINT(1) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_theme_pub (is_published, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_content_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version_id VARCHAR(64) NOT NULL UNIQUE,
  summary VARCHAR(255) NOT NULL,
  cms_config_json JSON NOT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cms_ver_pub (is_published, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_media_library (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  media_uid VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  media_url TEXT NOT NULL,
  media_type ENUM('image', 'video') NOT NULL DEFAULT 'image',
  alt_text VARCHAR(255) NOT NULL DEFAULT '',
  description TEXT NULL,
  is_cover TINYINT(1) NOT NULL DEFAULT 0,
  is_public TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  uploaded_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_media_public_order (is_public, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_seo_redirects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  from_path VARCHAR(180) NOT NULL UNIQUE,
  to_path VARCHAR(180) NOT NULL,
  status_code SMALLINT UNSIGNED NOT NULL DEFAULT 301,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
