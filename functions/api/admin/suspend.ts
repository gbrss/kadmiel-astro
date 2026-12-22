import { requireAdmin, json, validDomain, type Ctx } from '../../_lib/auth';

const REF = 'kadmiel-suspension';

// POST { domain, action: "on" | "off" } → agrega o quita la Redirect Rule 302 en la zona del cliente.
export const onRequestPost = async ({ request, env }: Ctx) => {
  const who = await requireAdmin(request, env);
  if (who instanceof Response) return who;
  if (!env.CF_API_TOKEN) return json({ error: 'Falta CF_API_TOKEN' }, 503);

  const b = (await request.json()) as { domain?: string; action?: string };
  const d = String(b.domain || '').toLowerCase().replace(/^www\./, '');
  if (!validDomain(d) || (b.action !== 'on' && b.action !== 'off')) return json({ error: 'Datos inválidos' }, 400);

  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch('https://api.cloudflare.com/client/v4' + path, {
      method, headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = (await r.json()) as { success: boolean; result: any; errors: unknown };
    if (!j.success && r.status !== 404) throw new Error(JSON.stringify(j.errors));
    return { status: r.status, result: j.result };
  };

  try {
    const zone = (await api('GET', `/zones?name=${d}`)).result?.[0];
    if (!zone) return json({ error: `No encontré la zona ${d} en Cloudflare` }, 404);
    const phase = `/zones/${zone.id}/rulesets/phases/http_request_dynamic_redirect/entrypoint`;
    const cur = await api('GET', phase);
    const rules: any[] = cur.status === 404 ? [] : cur.result.rules || [];
    const others = rules.filter((r) => r.ref !== REF);
    const next = b.action === 'on'
      ? [{
          ref: REF, description: 'Kadmiel: sitio suspendido por falta de renovación',
          expression: `(http.host eq "${d}" or http.host eq "www.${d}")`, action: 'redirect',
          action_parameters: { from_value: { status_code: 302, preserve_query_string: false, target_url: { value: `https://kadmiel.cl/suspendido?d=${d}` } } },
        }, ...others]
      : others;
    await api('PUT', phase, { rules: next });
  } catch (e) {
    return json({ error: 'Cloudflare rechazó el cambio', detail: String(e).slice(0, 300) }, 502);
  }

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO clients (domain, suspended) VALUES (?1, ?2) ON CONFLICT(domain) DO UPDATE SET suspended=?2, updated_at=datetime('now')`).bind(d, b.action === 'on' ? 1 : 0),
    env.DB.prepare('INSERT INTO log (domain, action, by_email) VALUES (?, ?, ?)').bind(d, b.action === 'on' ? 'suspendido' : 'reactivado', who),
  ]);
  return json({ ok: true, domain: d, suspended: b.action === 'on' });
};
