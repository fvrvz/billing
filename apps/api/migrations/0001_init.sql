CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  webhook_url TEXT,
  webhook_secret TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL,
  name TEXT NOT NULL,
  price_usd REAL NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 365,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(app_id, plan_code)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  starts_at TEXT NOT NULL DEFAULT (datetime('now')),
  ends_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(app_id, tenant_id)
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  amount_usd REAL NOT NULL DEFAULT 0,
  amount_inr REAL NOT NULL DEFAULT 0,
  reference_id TEXT NOT NULL,
  external_ref TEXT,
  notes TEXT,
  period_days INTEGER NOT NULL DEFAULT 365,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_app_tenant ON payments(app_id, tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at DESC);

-- Default app & plan catalogs for EdAI and ProfilEase
INSERT OR IGNORE INTO apps (id, name) VALUES
  ('edai', 'EdAI Smart Campus'),
  ('profilease', 'ProfilEase');

INSERT OR IGNORE INTO plans (id, app_id, plan_code, name, price_usd, duration_days) VALUES
  ('edai-starter', 'edai', 'starter_yearly', 'Starter Yearly', 199, 365),
  ('edai-campus', 'edai', 'campus_yearly', 'Campus Yearly', 499, 365),
  ('edai-enterprise', 'edai', 'enterprise_yearly', 'Institution Enterprise', 1299, 365),
  ('prf-basic', 'profilease', 'basic', 'Basic Plan', 20, 365),
  ('prf-mid', 'profilease', 'mid', 'Mid / Growth Plan', 49, 365),
  ('prf-pro', 'profilease', 'pro', 'Pro White-Label', 99, 365);
