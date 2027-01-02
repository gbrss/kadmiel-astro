-- Vigilante (vigilante/worker.js): estado de cada web y su historial de caídas.
CREATE TABLE IF NOT EXISTS watch (
  domain TEXT PRIMARY KEY,
  state TEXT NOT NULL,                 -- ok | caida | nunca (todavía no ha respondido ninguna vez)
  since TEXT NOT NULL,                 -- desde cuándo está en ese estado
  checked_at TEXT NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',     -- motivo, en palabras simples
  notified TEXT NOT NULL DEFAULT 'ok', -- último estado avisado por correo
  down_since TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS watch_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain TEXT NOT NULL,
  state TEXT NOT NULL,                 -- caida | ok
  detail TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS watch_events_at ON watch_events (at);
