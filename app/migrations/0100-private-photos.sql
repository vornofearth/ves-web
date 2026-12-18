-- Additive private photo storage. Apply only to verified production DB.
CREATE TABLE IF NOT EXISTS ves_photo_blobs (
 photo_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 image_bytes MEDIUMBLOB NOT NULL,
 CONSTRAINT fk_ves_photo_blob FOREIGN KEY(photo_id) REFERENCES ves_photos(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ves_photo_quota (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 used_bytes BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
INSERT IGNORE INTO ves_photo_quota(id,used_bytes) VALUES (1,0);
