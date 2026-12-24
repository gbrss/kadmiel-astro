import { requireAdmin, json, type Ctx, type AdminEnv } from '../../_lib/auth';

// Muestra una captura del agente (los repositorios son privados, el navegador no puede leerlas directo).
// Solo imágenes de ramas agente/capturas-* de los proyectos del panel. ?v= evita ver una versión guardada anterior.
type Env = AdminEnv & { GITHUB_TOKEN?: string };
const TIPOS: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

export const onRequestGet = async ({ request, env: e }: Ctx) => {
  const who = await requireAdmin(request, e);
  if (who instanceof Response) return who;
  const env = e as Env;
  const q = new URL(request.url).searchParams;
  const repo = q.get('repo') || '', ref = q.get('ref') || '', path = q.get('path') || '';
  const type = TIPOS[path.split('.').pop()!.toLowerCase()];
  if (!type || !/^agente\/capturas-[\w.-]+$/.test(ref) || !/^[\w.-]+(\/[\w.-]+)*$/.test(path) || /\.\./.test(ref + path)) return json({ error: 'Captura no válida' }, 400);
  if (!(await env.DB.prepare('SELECT repo FROM dev_projects WHERE repo = ?').bind(repo).all()).results.length) return json({ error: 'No está en el panel' }, 404);
  const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`, {
    headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'kadmiel-panel', 'X-GitHub-Api-Version': '2022-11-28', Authorization: `Bearer ${env.GITHUB_TOKEN}` },
  });
  if (!r.ok) return json({ error: 'No se encontró la captura' }, 404);
  return new Response(r.body, { headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Cache-Control': 'private, max-age=86400' } });
};
