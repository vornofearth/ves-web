-- VES production schema. Import only into dedicated empty production DB.
CREATE TABLE IF NOT EXISTS ves_counters (
  ref_year SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  next_number BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ves_enquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  customer VARCHAR(120) NOT NULL,
  telephone VARCHAR(40) NOT NULL,
  email VARCHAR(254) NULL,
  location VARCHAR(120) NOT NULL,
  category VARCHAR(32) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'received',
  acknowledged_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS ves_photos (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id BIGINT UNSIGNED NOT NULL,
  position SMALLINT UNSIGNED NOT NULL,
  content_type VARCHAR(32) NOT NULL DEFAULT 'image/jpeg',
  content_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  byte_length INT UNSIGNED NOT NULL,
  storage_bucket VARCHAR(63) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  object_key VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  object_version VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NULL,
  storage_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  created_at DATETIME(6) NOT NULL,
  verified_at DATETIME(6) NULL,
  UNIQUE KEY uq_photo_object (storage_bucket,object_key),
  UNIQUE KEY (enquiry_id,position),
  CONSTRAINT fk_photo_enquiry FOREIGN KEY (enquiry_id) REFERENCES ves_enquiries(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ves_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_event_enquiry FOREIGN KEY (enquiry_id) REFERENCES ves_enquiries(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ves_notification_outbox (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id BIGINT UNSIGNED NOT NULL UNIQUE,
  state VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_outbox_enquiry FOREIGN KEY (enquiry_id) REFERENCES ves_enquiries(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Initial delivery columns for empty production schema.
ALTER TABLE ves_notification_outbox
  ADD COLUMN attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN lease_expires_at DATETIME(6) NULL,
  ADD COLUMN next_attempt_at DATETIME(6) NULL,
  ADD COLUMN last_error VARCHAR(40) CHARACTER SET ascii NULL,
  ADD COLUMN message_id VARCHAR(320) CHARACTER SET ascii NULL,
  ADD COLUMN sent_at DATETIME(6) NULL,
  ADD INDEX ix_ves_outbox_delivery (state,id,next_attempt_at);
