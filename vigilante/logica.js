// Lógica del vigilante, sin dependencias de Cloudflare para poder probarla (tests/vigilante.spec.ts).

export const GRUPOS = 3;

/** Con el cron cada 5 minutos y 3 grupos, cada web se revisa cada 15 (y cada turno hace pocas consultas). */
export const grupo = (ms) => Math.floor(ms / 300000) % GRUPOS;

/** Interpreta la respuesta de una web. `null` = está suspendida a propósito. */
export function juzgar(r) {
  if (/^https:\/\/(www\.)?kadmiel\.cl\/suspendido\/?([?#]|$)/.test(r.url)) return null;
  // Una verificación antirrobots de Cloudflare significa que el sitio está arriba.
  if (r.ok || r.desafio || r.status === 429) return { ok: true, detail: '' };
  const n = r.status;
  const detail = n === 404 ? 'La portada no existe (error 404)'
    : n === 401 || n === 403 ? `El acceso está bloqueado (error ${n})`
    : n >= 520 && n <= 530 ? `Cloudflare no logra conectar con el sitio (error ${n})`
    : n >= 500 ? `El sitio tiene un error interno (error ${n})` : `Respuesta inesperada (error ${n})`;
  return { ok: false, detail };
}

/** Siguiente fila de una web, y el evento para el historial si cambió. */
export function avanzar(old, domain, r, now) {
  const state = r.ok ? 'ok' : old && old.state !== 'nunca' ? 'caida' : 'nunca';
  const same = old?.state === state;
  const row = {
    domain, state, since: same ? old.since : now, checked_at: now, ms: r.ms || 0, detail: r.detail || '',
    notified: old?.notified || 'ok',
    down_since: state === 'caida' ? (same ? old.down_since : now) : (old?.down_since || ''),
  };
  // Que una web nueva responda por primera vez no es una recuperación.
  const event = !same && old && old.state !== 'nunca' ? { domain, state, detail: row.detail, at: now } : null;
  return { row, event };
}

/** Webs cuyo estado todavía no se avisó. Si el correo falla, se reintenta en el turno siguiente. */
export const porAvisar = (rows) => rows.filter((r) => r.state !== 'nunca' && r.state !== r.notified);

const duracion = (ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 1440)} días`;
};
const hora = (d) => new Date(d).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' });
const PANEL = 'https://kadmiel.cl/admin/desarrollo';

export function correo(rows) {
  const down = rows.filter((r) => r.state === 'caida'), up = rows.filter((r) => r.state === 'ok');
  const subject = down.length === 1 ? `🔴 ${down[0].domain} no responde`
    : down.length ? `🔴 ${down.length} webs no responden`
    : up.length === 1 ? `🟢 ${up[0].domain} volvió a funcionar` : `🟢 ${up.length} webs volvieron a funcionar`;
  const text = [
    ...down.map((r) => `${r.domain} no responde desde las ${hora(r.since)}.\nMotivo: ${r.detail}.\nAbrir: https://${r.domain}\n`),
    ...up.map((r) => `${r.domain} volvió a funcionar (${hora(r.since)}).${r.down_since ? ` Estuvo caída cerca de ${duracion(Date.parse(r.since) - Date.parse(r.down_since))}.` : ''}\n`),
    `Historial: ${PANEL}`,
  ].join('\n');
  return { subject, text };
}

/** Correo en formato MIME, con acentos y emojis codificados. */
export function mime({ from, to, subject, text, id, date }) {
  const b64 = (s) => { let b = ''; for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c); return btoa(b); };
  // Cada palabra codificada admite 75 caracteres: el asunto se parte sin cortar letras.
  const words = []; let part = '';
  for (const c of subject) { if (b64(part + c).length > 52) { words.push(part); part = ''; } part += c; }
  words.push(part);
  return [
    `From: Vigilante Kadmiel <${from}>`, `To: <${to}>`, `Subject: ${words.map((w) => `=?UTF-8?B?${b64(w)}?=`).join('\r\n ')}`,
    `Message-ID: <${id}@kadmiel.cl>`, `Date: ${date}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64',
    '', b64(text).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
}
