// Módulo "Kadmiel Acceso": se monta en /api/kadmiel en la web de un cliente.
// No contiene secretos: solo verifica órdenes firmadas por Kadmiel con su llave pública.
// Sin llave pública, todo queda cerrado.
const PUBLIC_KEY = '3N066LZxmxBp6Wn8lZhLQ5sp+KxByObx+0dRGvNWPAA='; // KADMIEL_PUBLIC_KEY (Ed25519 raw, base64)

export type Can = 'login' | 'reset' | 'disable';
export interface KadmielUser { id: string; email: string; name?: string; disabled?: boolean; lastLogin?: string; can: Can[] }

/** Cada web implementa lo que su sistema de usuarios permita. */
export interface KadmielAdapter {
  listUsers(): Promise<KadmielUser[]>;
  /** Crea una sesión de soporte: `cookie` (Set-Cookie) o `storage` (localStorage), y la ruta de destino. */
  login(userId: string): Promise<{ to: string; cookie?: string; storage?: Record<string, string> }>;
  /** Guarda una clave nueva y cierra las sesiones. Devuelve un mensaje si la clave no sirve. */
  setPassword?(userId: string, password: string): Promise<string | null>;
  /** Crea el usuario sin clave utilizable y devuelve su id. */
  invite?(email: string): Promise<string>;
  setDisabled?(userId: string, disabled: boolean): Promise<void>;
}

interface Stmt { bind(...v: unknown[]): Stmt; run(): Promise<{ meta?: { changes?: number } } | any>; first(): Promise<any> }
export interface KadmielOptions { db: { prepare(q: string): any }; domain: string; publicKey?: string }

const enc = new TextEncoder();
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hash = async (s: string) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const now = () => Math.floor(Date.now() / 1000);
const reply = (o: unknown, status = 200, cookie?: string) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  });

async function tables(db: KadmielOptions['db']) {
  await (db.prepare('CREATE TABLE IF NOT EXISTS kadmiel_orders (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL)') as Stmt).run();
  await (db.prepare('CREATE TABLE IF NOT EXISTS kadmiel_resets (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, exp INTEGER NOT NULL)') as Stmt).run();
}

async function verify(token: string, key: string, domain: string) {
  const [h, p, s] = token.split('.');
  const k = await crypto.subtle.importKey('raw', fromB64(key), { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'Ed25519' }, k, fromB64(s), enc.encode(`${h}.${p}`)))) return null;
  const c = JSON.parse(new TextDecoder().decode(fromB64(p)));
  const fine = c.iss === 'kadmiel' && c.aud === domain && c.exp > now() && c.iat <= now() + 30 && c.exp - c.iat <= 60 && c.jti;
  return fine ? (c as { act: string; sub?: string; email?: string; exp: number; jti: string }) : null;
}

async function resetLink(o: KadmielOptions, userId: string) {
  const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await (o.db.prepare('DELETE FROM kadmiel_resets WHERE user_id = ? OR exp < ?') as Stmt).bind(userId, now()).run();
  await (o.db.prepare('INSERT INTO kadmiel_resets (hash, user_id, exp) VALUES (?, ?, ?)') as Stmt).bind(await hash(secret), userId, now() + 86400).run();
  return `https://${o.domain}/api/kadmiel#r=${secret}`;
}

// Página puente: lee el fragmento de la URL (que nunca llega al servidor) y lo envía desde el mismo sitio.
const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>Acceso</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090d16;color:#e2e8f0;font:15px system-ui,sans-serif}main{width:min(92vw,360px);border:1px solid #1e293b;border-radius:16px;padding:24px;background:#111827}input,button{box-sizing:border-box;width:100%;margin-top:10px;padding:11px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;font:inherit}button{border:0;background:linear-gradient(90deg,#7c3aed,#06b6d4);font-weight:700}[hidden]{display:none}</style></head><body><main>
<p id="m">Verificando…</p><form id="f" hidden><input id="a" type="password" autocomplete="new-password" placeholder="Nueva contraseña" minlength="10" required><input id="b" type="password" autocomplete="new-password" placeholder="Repita la contraseña" required><button>Guardar contraseña</button></form></main>
<script>
const q=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'',location.pathname);
const m=document.getElementById('m'),f=document.getElementById('f');
const send=async b=>{const r=await fetch('/api/kadmiel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'No se pudo completar');return j};
if(q.get('t'))send({token:q.get('t')}).then(j=>{for(const k in j.storage||{})localStorage.setItem(k,j.storage[k]);location.replace(j.to)}).catch(e=>m.textContent=e.message);
else if(q.get('r')){m.textContent='Defina su nueva contraseña (mínimo 10 caracteres).';f.hidden=false;f.onsubmit=async e=>{e.preventDefault();const a=document.getElementById('a').value;if(a!==document.getElementById('b').value){m.textContent='Las contraseñas no coinciden.';return}try{await send({reset:q.get('r'),password:a});f.hidden=true;m.textContent='Listo. Ya puede ingresar con su nueva contraseña.'}catch(x){m.textContent=x.message}}}
else m.textContent='Enlace no válido.';
</script></body></html>`;

export async function handleKadmiel(request: Request, o: KadmielOptions, adapter: KadmielAdapter): Promise<Response> {
  const key = o.publicKey ?? PUBLIC_KEY;
  if (!key) return reply({ error: 'Acceso de Kadmiel sin configurar' }, 503);
  if (request.method === 'GET') {
    return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
  }
  if (request.method !== 'POST') return reply({ error: 'Método no permitido' }, 405);
  const sameOrigin = request.headers.get('Origin') === new URL(request.url).origin;
  try {
    const body = (await request.json()) as { token?: string; reset?: string; password?: string };
    await tables(o.db);

    if (body.reset) {
      if (!sameOrigin || !adapter.setPassword) return reply({ error: 'No permitido' }, 403);
      const id = await hash(String(body.reset));
      const row = await (o.db.prepare('SELECT user_id FROM kadmiel_resets WHERE hash = ? AND exp > ?') as Stmt).bind(id, now()).first();
      if (!row) return reply({ error: 'El enlace venció o ya fue usado.' }, 401);
      const problem = await adapter.setPassword(row.user_id, String(body.password || '').slice(0, 200));
      if (problem) return reply({ error: problem }, 400);
      await (o.db.prepare('DELETE FROM kadmiel_resets WHERE hash = ?') as Stmt).bind(id).run();
      return reply({ ok: true });
    }

    const c = await verify(String(body.token), key, o.domain);
    if (!c) return reply({ error: 'Orden no válida' }, 401);
    // El ingreso solo se acepta desde la página puente de esta misma web.
    if (c.act === 'login' && !sameOrigin) return reply({ error: 'Origen no permitido' }, 403);
    await (o.db.prepare('DELETE FROM kadmiel_orders WHERE exp < ?') as Stmt).bind(now() - 60).run();
    const used = await (o.db.prepare('INSERT OR IGNORE INTO kadmiel_orders (jti, exp) VALUES (?, ?)') as Stmt).bind(c.jti, c.exp).run();
    if (used.meta?.changes !== 1) return reply({ error: 'Orden ya utilizada' }, 401);

    const users = await adapter.listUsers();
    if (c.act === 'list') return reply({ users, canInvite: Boolean(adapter.invite && adapter.setPassword) });
    if (c.act === 'invite') {
      if (!adapter.invite || !adapter.setPassword) return reply({ error: 'Esta web no permite invitar usuarios' }, 400);
      if (users.some((u) => u.email.toLowerCase() === c.email)) return reply({ error: 'Ese correo ya tiene usuario' }, 400);
      return reply({ link: await resetLink(o, await adapter.invite(c.email!)) });
    }

    // Toda acción sobre un usuario exige que esté en la lista y que la web la permita.
    const user = users.find((u) => u.id === c.sub);
    const need = c.act === 'login' ? 'login' : c.act === 'reset' ? 'reset' : 'disable';
    if (!user || !user.can.includes(need)) return reply({ error: 'Esta web no permite esa acción' }, 400);
    if (c.act === 'login') {
      const s = await adapter.login(user.id);
      return reply({ to: s.to, storage: s.storage }, 200, s.cookie);
    }
    if (c.act === 'reset' && adapter.setPassword) return reply({ link: await resetLink(o, user.id) });
    if ((c.act === 'disable' || c.act === 'enable') && adapter.setDisabled) {
      await adapter.setDisabled(user.id, c.act === 'disable');
      return reply({ ok: true });
    }
    return reply({ error: 'Esta web no permite esa acción' }, 400);
  } catch {
    return reply({ error: 'No se pudo completar la orden' }, 500);
  }
}
