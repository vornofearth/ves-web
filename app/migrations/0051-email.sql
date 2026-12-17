-- v0.5.1 additive migration, staging only. Back up first.
-- Run once on an explicitly selected and verified staging database.
-- Existing rows remain pending with zero attempts; activation boundary excludes historical records.
ALTER TABLE ves_notification_outbox
  ADD COLUMN attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN lease_expires_at DATETIME(6) NULL,
  ADD COLUMN next_attempt_at DATETIME(6) NULL,
  ADD COLUMN last_error VARCHAR(40) CHARACTER SET ascii NULL,
  ADD COLUMN message_id VARCHAR(320) CHARACTER SET ascii NULL,
  ADD COLUMN sent_at DATETIME(6) NULL,
  ADD INDEX ix_ves_outbox_delivery (state,id,next_attempt_at);
