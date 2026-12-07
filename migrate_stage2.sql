-- Run ONCE in the D1 Console if you already installed stage 1.
ALTER TABLE leads ADD COLUMN sheets TEXT DEFAULT '';
ALTER TABLE leads ADD COLUMN tz TEXT DEFAULT '';
ALTER TABLE leads ADD COLUMN weight TEXT DEFAULT 'medium';
ALTER TABLE leads ADD COLUMN review_start TEXT;
ALTER TABLE leads ADD COLUMN review_end TEXT;
ALTER TABLE leads ADD COLUMN reply_by TEXT;
CREATE TABLE IF NOT EXISTS days_off (date TEXT PRIMARY KEY);
