CREATE TABLE IF NOT EXISTS rv_invoice_adjustment_file (
  id CHAR(36) NOT NULL PRIMARY KEY,
  invoice_kind VARCHAR(16) NOT NULL,
  invoice_id BIGINT NOT NULL,
  content_type VARCHAR(32) NOT NULL,
  payload MEDIUMBLOB NOT NULL,
  created_at DATETIME(6) NOT NULL,
  INDEX idx_invoice_adjustment_file_source (invoice_kind, invoice_id)
) ENGINE=InnoDB;
