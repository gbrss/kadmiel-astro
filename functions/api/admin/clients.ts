import { requireAdmin, json, validDomain, type Ctx } from '../../_lib/auth';
import { nextMonth } from '../../_lib/billing';

// GET: lista clientes (D1) + zonas de Cloudflare aún no registradas. POST: crea/actualiza un cliente. DELETE ?domain=
export const onRequest = async ({ request, env }: Ctx) => {
  const who = await requireAdmin(request, env);
  if (who instanceof Response) return who;

  if (request.method === 'POST') {
    const b = (await request.json()) as Record<string, string>;
    const domain = String(b.domain || '').toLowerCase().replace(/^www\./, '');
    if (!validDomain(domain)) return json({ error: 'Dominio inválido' }, 400);
    // Pago del plan mensual: avanza el vencimiento un mes. `from` evita contar dos veces el mismo pago.
    if (b.action === 'paid') {
      const row = (await env.DB.prepare('SELECT due_date, billing_day FROM clients WHERE domain = ?').bind(domain).all()).results[0] as { due_date: string; billing_day: number } | undefined;
      if (!row?.due_date) return json({ error: 'Primero anota la fecha de renovación' }, 400);
      if (row.due_date !== b.from) return json({ error: 'La fecha ya cambió. Recarga la página.' }, 409);
      const n = nextMonth(row.due_date, row.billing_day);
      await env.DB.batch([
        env.DB.prepare(`UPDATE clients SET due_date=?, billing_day=?, updated_at=datetime('now') WHERE domain=?`).bind(n.due, n.day, domain),
        env.DB.prepare('INSERT INTO log (domain, action, by_email) VALUES (?, ?, ?)').bind(domain, `pago: ${row.due_date} → ${n.due}`, who),
      ]);
      return json({ ok: true, due_date: n.due });
    }
    await env.DB.prepare(
      `INSERT INTO clients (domain, name, whatsapp, due_date) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(domain) DO UPDATE SET name=?2, whatsapp=?3, billing_day=CASE WHEN due_date=?4 THEN billing_day ELSE 0 END, due_date=?4, updated_at=datetime('now')`
    ).bind(domain, String(b.name || '').slice(0, 120), String(b.whatsapp || '').replace(/\D/g, '').slice(0, 15), String(b.due_date || '').slice(0, 10)).run();
    if (['mensual', 'unico', 'propio'].includes(b.plan)) await env.DB.prepare('UPDATE clients SET plan=? WHERE domain=?').bind(b.plan, domain).run();
    return json({ ok: true });
  }
  if (request.method === 'DELETE') {
    const d = new URL(request.url).searchParams.get('domain') || '';
    await env.DB.prepare('DELETE FROM clients WHERE domain = ?').bind(d).run();
    return json({ ok: true });
  }

  const rows = (await env.DB.prepare('SELECT * FROM clients ORDER BY suspended DESC, due_date = \'\', due_date').all()).results;
  let zones: string[] = [];
  if (env.CF_API_TOKEN) {
    try {
      const r = await fetch('https://api.cloudflare.com/client/v4/zones?per_page=50', { headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` } });
      zones = ((await r.json()) as { result?: { name: string }[] }).result?.map((z) => z.name) ?? [];
    } catch { /* sin zonas */ }
  }
  const known = new Set(rows.map((r: unknown) => (r as { domain: string }).domain));
  return json({ clients: rows, unregistered: zones.filter((z) => !known.has(z)), email: who });
};
