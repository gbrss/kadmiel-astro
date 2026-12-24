import { requireAdmin, json, type Ctx, type AdminEnv } from '../../_lib/auth';
import { closes } from './dev';

// Acciones del Centro de desarrollo. POST { action, repo, number, sha, text }
//   aprobar   → mezcla el PR (GITHUB_TOKEN con escritura en Contents, Pull requests y Workflows)
//   descartar → cierra el PR o la sugerencia, con el motivo como comentario
//   analizar | hacer | editar → encargo al agente (AGENTE_TOKEN: token de la tarea "Encargos del panel (API)")
type Env = AdminEnv & { GITHUB_TOKEN?: string; AGENTE_TOKEN?: string };

// Identificador de la tarea, no es secreto: sin AGENTE_TOKEN no sirve para nada.
const AGENTE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_01KMbVvgnHCuGyeJ7TYvRAFf/fire';
/** Pasado este plazo un encargo sin respuesta deja de bloquear otro igual. */
export const PLAZO_MS = 3 * 3600e3;

// Va con cada encargo: el dueño decide en el panel leyendo la primera parte (ver parts() en dev.ts).
const FORMATO = `Formato obligatorio de los issues y PR (lo fija el panel):
- Título: el resultado en una frase corta, sin tecnicismos.
- Primera parte: detallada y en lenguaje de usuario, para alguien que no programa, con las líneas "Qué pasa hoy:", "Qué cambia:" (qué se verá distinto y en qué página), "Qué ganas:" y "Riesgo:". Sin nombres de archivos, código, siglas, tablas ni palabras en inglés; si un término es inevitable, explícalo.
- Después, una línea exacta de título y debajo lo técnico: "## Instrucción" en los issues (la instrucción completa para quien la haga, con archivos y criterios) y "## Detalle técnico" en los PR (archivos, decisiones, pruebas, capturas y "Closes #n").
- Capturas: si el cambio se ve en la página, son obligatorias, porque el panel las muestra como antes y después. "Antes" es siempre la rama principal (lo que está publicado hoy), nunca una versión anterior del PR; "después" es como queda. Mismo lugar, tamaño y datos en las dos. Entre 1 y 3 pares, mostrando justo la parte que cambia (sin página completa), con datos de prueba. Súbelas a una rama "agente/capturas-<descripcion>" como "antes-celular-<que-se-ve>.png" y "despues-celular-<que-se-ve>.png" (o "computador") y enlaza cada archivo con su dirección completa en "## Detalle técnico". Al editar un PR, reemplaza las capturas anteriores.
- Si editas un PR de Dependabot, deja además un comentario en ese PR con el resultado en lenguaje de usuario.`;

class Fallo extends Error { constructor(message: string, readonly status = 400) { super(message); } }

async function gh(env: Env, path: string, method = 'GET', body?: unknown): Promise<any> {
  const r = await fetch('https://api.github.com/repos/' + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json', 'User-Agent': 'kadmiel-panel', 'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json', Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j: any = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 || r.status === 403) throw new Fallo('El token de GitHub no tiene permiso para esto. Dale acceso de escritura a Contents, Issues, Pull requests y Workflows.', 403);
  if (r.status === 404) throw new Fallo('GitHub no lo encontró, o el token no tiene acceso a ese repositorio.', 404);
  if (r.status === 409) throw new Fallo('La mejora cambió desde que abriste el panel. Recarga y revísala de nuevo.', 409);
  if (r.status === 405) throw new Fallo('GitHub no permite aprobarla todavía: tiene conflictos o pruebas obligatorias pendientes. Usa Editar y pide que la ponga al día.', 409);
  throw new Fallo(`GitHub respondió ${r.status}: ${String(j.message || '').slice(0, 160)}`, 502);
}

async function encargar(env: Env, kind: string, repo: string, number: number, text: string) {
  if (!env.AGENTE_TOKEN) throw new Fallo('Falta conectar el agente (secreto AGENTE_TOKEN).', 503);
  const desde = new Date(Date.now() - PLAZO_MS).toISOString();
  const igual = (await env.DB.prepare("SELECT id FROM dev_requests WHERE repo = ? AND kind = ? AND number = ? AND done_at = '' AND created_at > ?")
    .bind(repo, kind, number, desde).all()).results;
  if (igual.length) throw new Fallo('El agente ya está trabajando en eso.', 409);

  const id = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare('INSERT INTO dev_requests (id, repo, kind, number, text, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, repo, kind, number, text, new Date().toISOString()).run();
  try {
    const r = await fetch(AGENTE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.AGENTE_TOKEN}`, 'anthropic-version': '2026-10-21', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: [`Encargo: ${id}`, `Tipo: ${kind}`, `Repositorio: ${repo}`, number ? `Número: ${number}` : '', '', 'Indicaciones del dueño:', text || '(ninguna)', '', FORMATO].filter((l, i) => l || i > 3).join('\n'),
      }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw new Fallo(r.status === 401 ? 'El token del agente no es válido. Genera otro y guárdalo en AGENTE_TOKEN.'
        : r.status === 429 ? 'El agente llegó a su límite por ahora. Prueba más tarde.'
        : `El agente no respondió (${r.status}). Prueba de nuevo.`, 502);
    }
    const url = String(j.claude_code_session_url || '');
    await env.DB.prepare('UPDATE dev_requests SET session_url = ? WHERE id = ?').bind(url.startsWith('https://claude.ai/') ? url : '', id).run();
  } catch (e) {
    await env.DB.prepare('DELETE FROM dev_requests WHERE id = ?').bind(id).run();
    throw e;
  }
}

export const onRequestPost = async ({ request, env: e }: Ctx) => {
  const who = await requireAdmin(request, e);
  if (who instanceof Response) return who;
  const env = e as Env;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const action = String(b.action || ''), repo = String(b.repo || ''), number = Number(b.number || 0);
    const text = String(b.text || '').trim().slice(0, 6000);
    if (!(await env.DB.prepare('SELECT repo FROM dev_projects WHERE repo = ?').bind(repo).all()).results.length) throw new Fallo('Ese proyecto no está en el panel', 404);
    if (action !== 'analizar' && !(Number.isInteger(number) && number > 0)) throw new Fallo('Falta el número');

    if (action === 'analizar') { await encargar(env, action, repo, 0, text); return json({ ok: true }); }
    if (action === 'hacer' || action === 'editar') {
      if (!text) throw new Fallo('Escribe qué quieres que haga');
      await encargar(env, action, repo, number, text);
      return json({ ok: true });
    }
    if (!env.GITHUB_TOKEN) throw new Fallo('Falta el secreto GITHUB_TOKEN', 503);

    if (action === 'aprobar') {
      const [info, pr] = await Promise.all([gh(env, repo), gh(env, `${repo}/pulls/${number}`)]);
      if (pr.state !== 'open') throw new Fallo('Esa mejora ya no está abierta. Recarga el panel.', 409);
      if (pr.head?.repo?.full_name !== info.full_name) throw new Fallo('Viene de otra cuenta: revísala y apruébala en GitHub.');
      if (pr.base.ref !== info.default_branch) throw new Fallo('No apunta a la rama principal: revísala en GitHub.');
      if (pr.draft) throw new Fallo('Todavía es un borrador.');
      // sha: solo se aprueba exactamente lo que se estaba viendo.
      const sha = String(b.sha || '');
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new Fallo('Recarga el panel e intenta de nuevo');
      await gh(env, `${repo}/pulls/${number}/merge`, 'PUT', { sha, merge_method: info.allow_squash_merge ? 'squash' : info.allow_merge_commit ? 'merge' : 'rebase' });
      return json({ ok: true });
    }
    if (action === 'descartar') {
      if (text) await gh(env, `${repo}/issues/${number}/comments`, 'POST', { body: text });
      // Un PR también es un issue: cerrarlo así no mezcla nada.
      const x = await gh(env, `${repo}/issues/${number}`, 'PATCH', { state: 'closed' });
      // Al descartar una mejora hecha se cierra también la idea de la que salió, para que no vuelva a aparecer.
      if (x.pull_request && x.author_association === 'OWNER') {
        for (const n of closes(x.body).slice(0, 5)) {
          const idea = await gh(env, `${repo}/issues/${n}`);
          if (idea.state === 'open' && !idea.pull_request && idea.labels.some((l: any) => l.name === 'agente')) await gh(env, `${repo}/issues/${n}`, 'PATCH', { state: 'closed' });
        }
      }
      return json({ ok: true });
    }
    throw new Fallo('Acción desconocida');
  } catch (err) {
    return err instanceof Fallo ? json({ error: err.message }, err.status) : json({ error: 'No se pudo completar. Prueba de nuevo.' }, 500);
  }
};
