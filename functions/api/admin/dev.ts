import { requireAdmin, json, validDomain, type Ctx, type AdminEnv } from '../../_lib/auth';

// GITHUB_TOKEN: token "fine-grained" de SOLO LECTURA (Actions, Contents, Issues, Pull requests).
type Env = AdminEnv & { GITHUB_TOKEN?: string };
type Row = { repo: string; name: string; domain: string; suspended: number | null; due_date: string | null };

export const validRepo = (r: string) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r) && !/\/\.{1,2}$/.test(r);

async function gh(env: Env, path: string): Promise<any> {
  const r = await fetch('https://api.github.com/repos/' + path, {
    headers: {
      Accept: 'application/vnd.github+json', 'User-Agent': 'kadmiel-panel', 'X-GitHub-Api-Version': '2022-11-28',
      ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
    },
  });
  if (!r.ok) throw new Error(r.status === 404 ? 'Sin acceso al repositorio (revisa GITHUB_TOKEN)' : `GitHub respondió ${r.status}`);
  return r.json();
}

const tests = (run: any) => !run ? 'sin' : run.status !== 'completed' ? 'corriendo' : run.conclusion === 'success' ? 'ok' : 'falla';

async function online(domain: string) {
  // Desde un Worker de la misma cuenta no se puede consultar otro *.workers.dev: queda sin verificar.
  if (domain.endsWith('.workers.dev')) return null;
  try {
    const r = await fetch(`https://${domain}/`, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(6000) });
    return r.ok;
  } catch { return false; }
}

async function status(env: Env, p: Row) {
  const base = { repo: p.repo, name: p.name, domain: p.domain, suspended: !!p.suspended, due_date: p.due_date || '' };
  const up = p.domain && !p.suspended ? online(p.domain) : Promise.resolve(null);
  try {
    const [info, runs, pulls, issues, commits] = await Promise.all([
      gh(env, p.repo),
      gh(env, `${p.repo}/actions/runs?per_page=30`),
      gh(env, `${p.repo}/pulls?state=open&per_page=10`),
      gh(env, `${p.repo}/issues?state=open&labels=agente&per_page=10`),
      gh(env, `${p.repo}/commits?per_page=5`),
    ]);
    const all: any[] = (runs.workflow_runs || []).filter((r: any) => r.name === 'Pruebas');
    // Primero la rama principal; si las pruebas aún no llegan ahí, se muestra la última ejecución y su rama.
    const run = all.find((r) => r.head_branch === info.default_branch) || all[0];
    return {
      ...base, online: await up,
      tests: tests(run), branch: run?.head_branch || '', tests_url: run?.html_url || '', tested_at: run?.updated_at || '',
      pulls: pulls.map((x: any) => ({ number: x.number, title: x.title, url: x.html_url, body: String(x.body || '').slice(0, 600), tests: tests(all.find((r) => r.head_sha === x.head.sha)) })),
      notes: issues.filter((x: any) => !x.pull_request).map((x: any) => ({ title: x.title, url: x.html_url, body: String(x.body || '').slice(0, 600) })),
      commits: commits.map((c: any) => ({ title: String(c.commit.message).split('\n')[0], url: c.html_url, at: c.commit.committer.date })),
    };
  } catch (e) {
    return { ...base, online: await up, tests: 'sin', pulls: [], notes: [], commits: [], error: e instanceof Error ? e.message : 'Error' };
  }
}

// GET: lista de proyectos. GET ?repo=: estado de uno (cada petición tiene un límite de consultas externas).
// POST { repo, name, domain }: agrega o edita. DELETE ?repo=
export const onRequest = async ({ request, env }: Ctx) => {
  const who = await requireAdmin(request, env);
  if (who instanceof Response) return who;

  if (request.method === 'POST') {
    const b = (await request.json()) as Record<string, unknown>;
    const repo = String(b.repo || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git|\/)$/, '');
    const domain = String(b.domain || '').trim().toLowerCase().replace(/^www\./, '');
    if (!validRepo(repo)) return json({ error: 'Repositorio inválido (usa dueño/nombre)' }, 400);
    if (domain && !validDomain(domain)) return json({ error: 'Dominio inválido' }, 400);
    await env.DB.prepare(
      `INSERT INTO dev_projects (repo, name, domain) VALUES (?1, ?2, ?3)
       ON CONFLICT(repo) DO UPDATE SET name=?2, domain=?3, updated_at=datetime('now')`
    ).bind(repo, String(b.name || '').trim().slice(0, 120), domain).run();
    return json({ ok: true });
  }
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM dev_projects WHERE repo = ?').bind(new URL(request.url).searchParams.get('repo') || '').run();
    return json({ ok: true });
  }
  if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);

  const rows = (await env.DB.prepare(
    `SELECT p.repo, p.name, p.domain, c.suspended, c.due_date
     FROM dev_projects p LEFT JOIN clients c ON c.domain = p.domain ORDER BY p.name, p.repo`
  ).all()).results as Row[];
  const repo = new URL(request.url).searchParams.get('repo');
  if (repo) {
    const row = rows.find((p) => p.repo === repo);
    return row ? json({ project: await status(env as Env, row) }) : json({ error: 'No está en el panel' }, 404);
  }
  const projects = rows.map((p) => ({ repo: p.repo, name: p.name, domain: p.domain, suspended: !!p.suspended }));
  return json({ projects, email: who, token: Boolean((env as Env).GITHUB_TOKEN) });
};
