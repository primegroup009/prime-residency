-- Prime Executive Residency (PER)
-- Migration 002: Seed Super Admin (no hardcoded password), RBAC Roles, Initial Accounts, and Property Inventory

INSERT INTO roles (slug, name, description) VALUES
  ('super_admin', 'Super Administrator', 'Full unrestricted control across residency operations, security, RBAC, finance, and deployments.'),
  ('operations_manager', 'Operations Manager', 'Manages properties, reservations, check-in/out, and customer records.'),
  ('finance_approver', 'Finance & Deposit Approver', 'Verifies payment receipts, audits liability accounts, and approves security deposit refunds.'),
  ('front_desk', 'Front Desk Reception', 'Handles guest check-ins, check-outs, and payment receipt intake without refund approval authority.'),
  ('cms_publisher', 'Website CMS Publisher', 'Updates public website copy, galleries, and initiates vetted content deployments.')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO permissions (permission_key, description) VALUES
  ('properties.view', 'View property inventory and occupancy'),
  ('properties.manage', 'Add, edit, activate, or deactivate properties'),
  ('bookings.view', 'View reservations and availability locks'),
  ('bookings.create', 'Create management-side bookings'),
  ('bookings.approve', 'Approve or reject pending booking requests'),
  ('bookings.verify_payment', 'Verify customer payment receipts'),
  ('bookings.checkin_checkout', 'Check residents in and out'),
  ('customers.view', 'View customer directory'),
  ('customers.manage', 'Create and edit customer profiles'),
  ('finance.view_ledger', 'View cash, bank, and liability ledgers'),
  ('finance.record_receipt', 'Record rent and security deposit receipts'),
  ('finance.record_expense', 'Record operating expenses and vendor payouts'),
  ('finance.transfer_accounts', 'Transfer funds between residency accounts'),
  ('finance.approve_refunds', 'Approve partial or full security deposit refunds'),
  ('finance.approve_high_value', 'Approve high-value financial disbursements'),
  ('users.manage', 'Create and manage staff accounts'),
  ('roles.manage', 'Assign roles and granular permissions'),
  ('sessions.revoke', 'Inspect and revoke active staff sessions'),
  ('audit.view', 'Inspect system security and operational audit logs'),
  ('cms.edit', 'Edit public website CMS pages and media'),
  ('cms.deploy', 'Publish CMS packages to the public website'),
  ('cms.rollback', 'Roll back public website CMS deployments'),
  ('backups.manage', 'Trigger and verify database/CMS backups')
ON DUPLICATE KEY UPDATE description = VALUES(description);

-- Grant all permissions to super_admin role
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.slug = 'super_admin';

-- Primary Super Admin account (password_hash intentionally NULL; claimed via secure first-time setup)
INSERT INTO users (email, full_name, password_hash, is_super_admin, is_active, must_change_password)
VALUES ('immrmujeeb@gmail.com', 'Primary Super Administrator', NULL, 1, 1, 1)
ON DUPLICATE KEY UPDATE is_super_admin = 1;

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.slug = 'super_admin' WHERE u.email = 'immrmujeeb@gmail.com';

-- Initial Financial Accounts (Security Deposit strictly segregated as a Liability)
INSERT INTO financial_accounts (code, name, account_type, is_liability_account, bank_name, account_number_masked, current_balance_pkr) VALUES
  ('ACC-CASH-01', 'Front Desk Cash in Hand', 'cash_in_hand', 0, NULL, NULL, 0.00),
  ('ACC-BANK-01', 'Primary Operations Bank Account', 'bank_account', 0, 'Meezan Bank Ltd.', '**** 4821', 0.00),
  ('ACC-LIAB-SEC', 'Security Deposit Liability Account', 'security_deposit_liability', 1, 'Escrow / Segregated Ledger', '**** 9104', 0.00)
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Initial Configurable Property Inventory
INSERT INTO properties (
  code, slug, name, category, floor_label, gender_policy, booking_mode, pricing_model,
  supported_durations_json, min_daily_rate_pkr, max_daily_rate_pkr, default_weekly_rate_pkr,
  min_monthly_rate_pkr, security_deposit_pkr, min_occupants, max_occupants, current_occupancy,
  attached_bath, furnished, amenities_json, summary, description, hero_image, gallery_images_json, is_active
) VALUES
  ('APT-01','apartment-1','Apartment 1','furnished_apartment','Floor 1','any','instant','per_unit','["daily","weekly","monthly"]',5000,7500,32000,115000,15000,1,4,0,1,1,'["Fully Furnished Lounge","Equipped Kitchenette","High-Speed Fiber Wi-Fi","24/7 Backup Power"]','Full furnished executive apartment available for daily, weekly, and monthly stays.','Apartment 1 offers a private furnished living lounge, climate-controlled bedrooms, and kitchenette.','/assets/images/apartment-executive-suite.jpg','[]',1),
  ('APT-02','apartment-2','Apartment 2','furnished_apartment','Floor 2','any','approval_required','per_unit','["daily","weekly","monthly"]',5000,7500,32000,115000,15000,1,4,0,1,1,'["Fully Furnished Lounge","Equipped Kitchenette","High-Speed Fiber Wi-Fi","24/7 Backup Power"]','Full furnished executive apartment available for daily, weekly, and monthly stays.','Apartment 2 offers a private furnished living lounge, climate-controlled bedrooms, and kitchenette.','/assets/images/apartment-executive-suite.jpg','[]',1),
  ('APT-03','apartment-3','Apartment 3','furnished_apartment','Floor 3','any','approval_required','per_unit','["daily","weekly","monthly"]',5000,7500,32000,115000,15000,1,4,0,1,1,'["Fully Furnished Lounge","Equipped Kitchenette","High-Speed Fiber Wi-Fi","24/7 Backup Power"]','Full furnished executive apartment available for daily, weekly, and monthly stays.','Apartment 3 offers a private furnished living lounge, climate-controlled bedrooms, and kitchenette.','/assets/images/apartment-executive-suite.jpg','[]',1),
  ('APT-04','apartment-4','Apartment 4','shared_apartment','Floor 2','female','approval_required','per_person','["monthly"]',NULL,NULL,NULL,15000,15000,1,8,5,1,1,'["Female-Only Wing","Dedicated Study Desks","Lockable Wardrobes","24/7 Floor Warden"]','Managed female residency apartment (6-8 occupants) billed per person monthly.','Apartment 4 is a secure female residency wing configured for 6-8 occupants.','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-05','apartment-5','Apartment 5','shared_apartment','Floor 3','female','approval_required','per_person','["monthly"]',NULL,NULL,NULL,15000,15000,1,8,6,1,1,'["Female-Only Wing","Dedicated Study Desks","Lockable Wardrobes","24/7 Floor Warden"]','Managed female residency apartment (6-8 occupants) billed per person monthly.','Apartment 5 is a secure female residency wing configured for 6-8 occupants.','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-06','apartment-6','Apartment 6','shared_apartment','Floor 4','female','approval_required','per_person','["monthly"]',NULL,NULL,NULL,15000,15000,1,8,4,1,1,'["Female-Only Wing","Dedicated Study Desks","Lockable Wardrobes","24/7 Floor Warden"]','Managed female residency apartment (6-8 occupants) billed per person monthly.','Apartment 6 is a secure female residency wing configured for 6-8 occupants.','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-07','apartment-7','Apartment 7','shared_apartment','Floor 2','male','approval_required','per_person','["monthly"]',NULL,NULL,NULL,16500,16500,1,8,6,1,1,'["Male Residency Wing","High-Speed Fiber Wi-Fi","Study Tables","Biometric Access"]','Managed male residency apartment (6-8 occupants) billed per person monthly.','Apartment 7 is configured for male professionals and scholars (6-8 occupants).','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-08','apartment-8','Apartment 8','shared_apartment','Floor 3','male','approval_required','per_person','["monthly"]',NULL,NULL,NULL,16500,16500,1,8,7,1,1,'["Male Residency Wing","High-Speed Fiber Wi-Fi","Study Tables","Biometric Access"]','Managed male residency apartment (6-8 occupants) billed per person monthly.','Apartment 8 is configured for male professionals and scholars (6-8 occupants).','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-09','apartment-9','Apartment 9','shared_apartment','Floor 3','male','approval_required','per_person','["monthly"]',NULL,NULL,NULL,16500,16500,1,8,5,1,1,'["Male Residency Wing","High-Speed Fiber Wi-Fi","Study Tables","Biometric Access"]','Managed male residency apartment (6-8 occupants) billed per person monthly.','Apartment 9 is configured for male professionals and scholars (6-8 occupants).','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-10','apartment-10','Apartment 10','shared_apartment','Floor 4','male','approval_required','per_person','["monthly"]',NULL,NULL,NULL,16500,16500,1,8,5,1,1,'["Male Residency Wing","High-Speed Fiber Wi-Fi","Study Tables","Biometric Access"]','Managed male residency apartment (6-8 occupants) billed per person monthly.','Apartment 10 is configured for male professionals and scholars (6-8 occupants).','/assets/images/shared-residency-suite.jpg','[]',1),
  ('APT-11','apartment-11','Apartment 11','shared_apartment','Floor 4','male','approval_required','per_person','["monthly"]',NULL,NULL,NULL,16500,16500,1,8,5,1,1,'["Male Residency Wing","High-Speed Fiber Wi-Fi","Study Tables","Biometric Access"]','Managed male residency apartment (6-8 occupants) billed per person monthly.','Apartment 11 is configured for male professionals and scholars (6-8 occupants).','/assets/images/shared-residency-suite.jpg','[]',1),
  ('RM-804','room-804','Room 804','single_room','8th Floor','any','instant','per_unit','["daily","weekly","monthly"]',4000,6000,26000,85000,10000,1,2,0,1,1,'["Private Attached Bathroom","Executive Work Desk","Inverter AC & Heating","Smart Key Access"]','Private single executive room with attached bath for daily, weekly, or monthly stays.','Room 804 features a modern attached bathroom and executive writing desk.','/assets/images/single-room-attached-bath.jpg','[]',1),
  ('RM-999','room-999','Room 999','single_room','9th Floor','any','approval_required','per_unit','["daily","weekly","monthly"]',4000,6000,26000,85000,10000,1,2,0,1,1,'["Private Attached Bathroom","Executive Work Desk","Inverter AC & Heating","Upper-Floor Quiet Wing"]','Upper-floor single executive room with attached bathroom and flexible stay plans.','Room 999 sits on the top quiet floor with an attached tiled bathroom.','/assets/images/single-room-attached-bath.jpg','[]',1)
ON DUPLICATE KEY UPDATE name = VALUES(name);
