-- Proyectos que se siguen en /admin/desarrollo. El dominio es opcional (apps sin web) y enlaza con clients.
CREATE TABLE IF NOT EXISTS dev_projects (
  repo TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO dev_projects (repo, name, domain)
VALUES ('gbrss/constructora-martinez', 'Constructora Martínez', 'constructoramartinez.cl');
