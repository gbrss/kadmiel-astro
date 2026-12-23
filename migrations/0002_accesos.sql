CREATE TABLE IF NOT EXISTS access_sites (
  domain TEXT PRIMARY KEY,
  connected INTEGER NOT NULL DEFAULT 0,
  vault_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
