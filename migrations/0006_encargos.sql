-- Encargos al agente desde /admin/desarrollo (analizar, hacer una sugerencia, editar una mejora).
CREATE TABLE IF NOT EXISTS dev_requests (
  id TEXT PRIMARY KEY,
  repo TEXT NOT NULL,
  kind TEXT NOT NULL,              -- analizar | hacer | editar
  number INTEGER NOT NULL DEFAULT 0, -- issue o PR; 0 al analizar
  text TEXT NOT NULL DEFAULT '',
  session_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS dev_requests_repo ON dev_requests (repo, done_at);
