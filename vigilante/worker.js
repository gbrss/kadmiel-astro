import { EmailMessage } from 'cloudflare:email';
import { GRUPOS, grupo, juzgar, avanzar, porAvisar, correo, mime } from './logica.js';

// Vigilante de las webs del panel: cada una se revisa cada 15 minutos y solo se avisa cuando se cae o vuelve.
// Bindings: DB (kadmiel-admin), CORREO (send_email) y AVISAR_A (correo verificado). Ver README.md.
const DESDE = 'vigilante@kadmiel.cl';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function pedir(domain) {
  const t = Date.now();
  try {
    const r = await fetch(`https://${domain}/`, {
      redirect: 'follow', signal: AbortSignal.timeout(15000), cache: 'no-store',
      headers: { 'User-Agent': 'KadmielVigilante/1.0 (+https://kadmiel.cl)', Accept: 'text/html' },
    });
    await r.body?.cancel();
    const v = juzgar({ url: r.url, ok: r.ok, status: r.status, desafio: r.headers.get('cf-mitigated') === 'challenge' });
    return v && { ...v, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, detail: e?.name === 'TimeoutError' ? 'Tardó más de 15 segundos en responder' : 'No se pudo conectar con el sitio' };
  }
}

async function enviar(env, { subject, text }) {
  const raw = mime({ from: DESDE, to: env.AVISAR_A, subject, text, id: crypto.randomUUID(), date: new Date().toUTCString().replace('GMT', '+0000') });
  await env.CORREO.send(new EmailMessage(DESDE, env.AVISAR_A, raw));
}

async function revisar(env, ahora) {
  const db = env.DB;
  const [webs, antes] = (await db.batch([
    // Las suspendidas no se revisan: no están caídas.
    db.prepare(`SELECT domain FROM (SELECT domain FROM dev_projects WHERE domain <> '' UNION SELECT domain FROM clients)
                WHERE domain NOT IN (SELECT domain FROM clients WHERE suspended = 1) ORDER BY domain`),
    db.prepare('SELECT * FROM watch'),
  ])).map((r) => r.results);
  const old = new Map(antes.map((r) => [r.domain, r]));
  const mias = webs.map((w) => w.domain).filter((_, i) => i % GRUPOS === grupo(ahora));

  const res = new Map(await Promise.all(mias.map(async (d) => [d, await pedir(d)])));
  // Una falla solo cuenta si se repite 20 segundos después.
  const malas = mias.filter((d) => res.get(d)?.ok === false);
  if (malas.length) {
    await espera(20000);
    await Promise.all(malas.map(async (d) => res.set(d, await pedir(d))));
    // Si falla todo, puede ser la red del vigilante: se comprueba con un sitio ajeno antes de dar la alarma.
    if (mias.length > 2 && mias.every((d) => res.get(d)?.ok === false)) {
      const red = await fetch('https://www.google.com/generate_204', { signal: AbortSignal.timeout(10000) }).then((r) => r.status === 204, () => false);
      if (!red) { console.error('Sin red: no se registra este turno'); return; }
    }
  }

  const now = new Date(ahora).toISOString(), filas = new Map(old), ops = [];
  for (const [d, r] of res) {
    if (!r) continue;
    const { row, event } = avanzar(old.get(d), d, r, now);
    filas.set(d, row);
    ops.push(db.prepare(`INSERT OR REPLACE INTO watch (domain, state, since, checked_at, ms, detail, notified, down_since) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(row.domain, row.state, row.since, row.checked_at, row.ms, row.detail, row.notified, row.down_since));
    if (event) ops.push(db.prepare('INSERT INTO watch_events (domain, state, detail, at) VALUES (?, ?, ?, ?)').bind(event.domain, event.state, event.detail, event.at));
  }
  // Lo que se quitó del panel o se suspendió deja de vigilarse.
  const fuera = antes.filter((r) => !webs.some((w) => w.domain === r.domain) || res.get(r.domain) === null);
  for (const r of fuera) { filas.delete(r.domain); ops.push(db.prepare('DELETE FROM watch WHERE domain = ?').bind(r.domain)); }
  ops.push(db.prepare("DELETE FROM watch_events WHERE at < ?").bind(new Date(ahora - 180 * 864e5).toISOString()));
  await db.batch(ops);

  // Sin AVISAR_A todo se registra igual y los avisos quedan pendientes.
  const avisos = porAvisar([...filas.values()]);
  if (avisos.length && env.AVISAR_A) {
    await enviar(env, correo(avisos));
    await db.batch(avisos.map((r) => db.prepare('UPDATE watch SET notified = ? WHERE domain = ?').bind(r.state, r.domain)));
  }
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(revisar(env, event.scheduledTime)); },
};
