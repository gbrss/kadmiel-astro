import { requireAdmin, json, validDomain, type Ctx } from '../../_lib/auth';
import { signOrder, type Action } from '../../_lib/signing';

const ACTIONS: Action[] = ['list', 'login', 'reset', 'invite', 'disable', 'enable'];
const clean = (v: unknown, n: number) => String(v || '').trim().slice(0, n);

// GET: clientes con su configuración de acceso + últimas acciones.
// POST { domain, action, ... }: firma una orden y la ejecuta en la web del cliente. Nunca se guardan claves.
export const onRequest = async ({ request, env }: Ctx) => {
  const who = await requireAdmin(request, env);
  if (who instanceof Response) return who;

  if (request.method === 'GET') {
    const sites = (await env.DB.prepare(
      `SELECT c.domain, c.name, c.whatsapp, c.due_date, c.suspended, c.plan, COALESCE(a.connected, 0) AS connected, COALESCE(a.vault_url, '') AS vault_url
       FROM clients c LEFT JOIN access_sites a ON a.domain = c.domain ORDER BY connected DESC, c.domain`
    ).all()).results;
    const log = (await env.DB.prepare(`SELECT domain, action, at FROM log WHERE action LIKE 'acceso:%' ORDER BY id DESC LIMIT 20`).all()).results;
    return json({ sites, log, email: who, ready: Boolean(env.KADMIEL_SIGNING_KEY) });
  }

  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const b = (await request.json()) as Record<string, unknown>;
  const domain = clean(b.domain, 253).toLowerCase().replace(/^www\./, '');
  if (!validDomain(domain)) return json({ error: 'Dominio inválido' }, 400);
  const known = (await env.DB.prepare('SELECT domain FROM clients WHERE domain = ?').bind(domain).all()).results;
  if (!known.length) return json({ error: 'Primero registra el cliente en el panel' }, 404);

  if (b.action === 'config') {
    const vault = clean(b.vault_url, 500);
    if (vault && !vault.startsWith('https://')) return json({ error: 'El enlace de la bóveda debe comenzar con https://' }, 400);
    await env.DB.prepare(
      `INSERT INTO access_sites (domain, connected, vault_url) VALUES (?1, ?2, ?3)
       ON CONFLICT(domain) DO UPDATE SET connected=?2, vault_url=?3, updated_at=datetime('now')`
    ).bind(domain, b.connected ? 1 : 0, vault).run();
    return json({ ok: true });
  }

  const action = b.action as Action;
  if (!ACTIONS.includes(action)) return json({ error: 'Acción inválida' }, 400);
  if (!env.KADMIEL_SIGNING_KEY) return json({ error: 'Falta el secreto KADMIEL_SIGNING_KEY' }, 503);

  const data = { sub: clean(b.sub, 120) || undefined, email: clean(b.email, 200).toLowerCase() || undefined };
  if (action === 'invite' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || '')) return json({ error: 'Correo inválido' }, 400);
  if (['login', 'reset', 'disable', 'enable'].includes(action) && !data.sub) return json({ error: 'Falta el usuario' }, 400);

  const token = await signOrder(env.KADMIEL_SIGNING_KEY, domain, action, data);
  const url = `https://${domain}/api/kadmiel`;
  const record = () => env.DB.prepare('INSERT INTO log (domain, action, by_email) VALUES (?, ?, ?)')
    .bind(domain, `acceso:${action}${data.sub || data.email ? ' ' + (data.email || data.sub) : ''}`, who).run();

  // El ingreso lo hace tu navegador (para recibir la cookie de sesión); el resto va de servidor a servidor.
  if (action === 'login') { await record(); return json({ url, token }); }

  try {
    const send = (to: string) => fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), redirect: 'manual' });
    let r = await send(url);
    // Algunas webs agregan la barra final (308). Solo se sigue si apunta a la misma ruta del propio dominio.
    if (r.status === 307 || r.status === 308) {
      const next = new URL(r.headers.get('Location') || '', url);
      if (next.origin === `https://${domain}` && next.pathname === '/api/kadmiel/') r = await send(next.href);
    }
    const j = (await r.json()) as { error?: string; link?: string; users?: unknown[]; canInvite?: boolean };
    if (!r.ok) return json({ error: `${domain}: ${clean(j.error, 200) || 'error ' + r.status}` }, 502);
    // Solo se aceptan enlaces del propio dominio del cliente.
    if (j.link) {
      const h = new URL(j.link);
      if (h.protocol !== 'https:' || h.hostname.replace(/^www\./, '') !== domain) return json({ error: 'La web devolvió un enlace no válido' }, 502);
    }
    if (action !== 'list') await record();
    return json({ link: j.link, users: j.users, canInvite: j.canInvite });
  } catch {
    return json({ error: `${domain} no respondió. ¿Ya tiene instalado el módulo de acceso?` }, 502);
  }
};
