ALTER TABLE plans ADD COLUMN price_inr REAL;
ALTER TABLE payments ADD COLUMN invoice_number TEXT;

CREATE TABLE IF NOT EXISTS invoice_counters (
  year INTEGER PRIMARY KEY,
  seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  event TEXT NOT NULL,
  payload TEXT NOT NULL,
  status_code INTEGER,
  success INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_app ON webhook_deliveries(app_id, created_at DESC);

UPDATE plans SET price_inr = 14999 WHERE id = 'edai-starter';
UPDATE plans SET price_inr = 39999 WHERE id = 'edai-campus';
UPDATE plans SET price_inr = 99999 WHERE id = 'edai-enterprise';
UPDATE plans SET price_inr = 1499 WHERE id = 'prf-basic';
UPDATE plans SET price_inr = 3999 WHERE id = 'prf-mid';
UPDATE plans SET price_inr = 7999 WHERE id = 'prf-pro';
