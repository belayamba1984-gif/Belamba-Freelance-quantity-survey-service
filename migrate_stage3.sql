-- Run ONCE in the D1 Console if you already installed stage 2.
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
