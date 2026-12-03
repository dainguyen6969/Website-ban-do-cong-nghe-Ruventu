CREATE TABLE IF NOT EXISTS rv_voucher_directory_sample (
  code VARCHAR(48) NOT NULL PRIMARY KEY,
  group_code VARCHAR(24) NOT NULL,
  type_code VARCHAR(48) NOT NULL,
  type_label VARCHAR(120) NOT NULL,
  party VARCHAR(160) NOT NULL,
  party_note VARCHAR(255) NOT NULL,
  creator VARCHAR(160) NOT NULL,
  issued_at DATETIME NOT NULL,
  amount DECIMAL(19,2),
  status_label VARCHAR(100) NOT NULL,
  status_tone VARCHAR(16) NOT NULL,
  print_issue VARCHAR(120) NOT NULL,
  references_payload JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
