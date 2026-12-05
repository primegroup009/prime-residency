-- Prime Executive Residency (PER)
-- Migration 003: Incremental schema additions for Guest Reviews, Seasonal Offers, and Offer Tracking
-- Preserves all existing properties, customers, bookings, financial accounts, and security deposits.

CREATE TABLE IF NOT EXISTS guest_reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  guest_name VARCHAR(150) NOT NULL,
  rating TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT NOT NULL,
  stay_unit_label VARCHAR(120) NULL,
  review_date DATE NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 0,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_reviews_public (is_published, is_approved, review_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seasonal_offers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(140) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  banner_image_url TEXT NULL,
  applicable_property_ids_json JSON NOT NULL,
  discount_type ENUM('percentage', 'fixed') NOT NULL DEFAULT 'percentage',
  discount_value DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  promo_price_pkr DECIMAL(12,2) NULL,
  start_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  terms_text TEXT NULL,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_offers_active_dates (is_enabled, is_published, start_date, expiry_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @col1 = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'applied_offer_id');
SET @sql1 = IF(@col1 = 0, 'ALTER TABLE bookings ADD COLUMN applied_offer_id BIGINT UNSIGNED NULL AFTER discount_pkr', 'SELECT 1');
PREPARE s1 FROM @sql1; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @col2 = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'applied_offer_title');
SET @sql2 = IF(@col2 = 0, 'ALTER TABLE bookings ADD COLUMN applied_offer_title VARCHAR(180) NULL AFTER applied_offer_id', 'SELECT 1');
PREPARE s2 FROM @sql2; EXECUTE s2; DEALLOCATE PREPARE s2;
