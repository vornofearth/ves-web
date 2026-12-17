-- VES staging schema. Run once in a dedicated, empty STAGING database.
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
  image_data LONGBLOB NOT NULL,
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
