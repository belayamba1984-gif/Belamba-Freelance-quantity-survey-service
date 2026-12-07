-- Fresh install (stages 1, 2 and 3). Already ran an earlier stage? Run only the migrate_stageN.sql files you are missing.
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  scope TEXT NOT NULL,
  estimate TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  notes TEXT DEFAULT '',
  ip_hash TEXT DEFAULT '',
  sheets TEXT DEFAULT '',
  tz TEXT DEFAULT '',
  weight TEXT DEFAULT 'medium',
  review_start TEXT,
  review_end TEXT,
  reply_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_ip ON leads(ip_hash, created_at);
CREATE TABLE IF NOT EXISTS days_off (date TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER,
  token TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  client_name TEXT DEFAULT '',
  client_email TEXT DEFAULT '',
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  paid1 TEXT, paid2 TEXT, paid3 TEXT,
  stage TEXT NOT NULL DEFAULT 'awaiting_deposit',
  draft_url TEXT DEFAULT '',
  delivery_url TEXT DEFAULT '',
  message TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
