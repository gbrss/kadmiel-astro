// Módulo "Kadmiel Acceso" para la web de un cliente. Se monta en POST /api/kadmiel.
// No contiene secretos: solo verifica órdenes firmadas por Kadmiel con su llave pública.
export interface KadmielUser { id: string; email: string; name?: string; disabled?: boolean; lastLogin?: string }

/** Cada web implementa estas funciones según su propio sistema de usuarios. */
export interface KadmielAdapter {
  /** Guarda el jti (un solo uso). Devuelve false si ya existía. */
  useOnce(jti: string, exp: number): Promise<boolean>;
  listUsers(): Promise<KadmielUser[]>;
  /** Crea una sesión de soporte y devuelve la respuesta (cookie + redirección al panel). */
  login(userId: string): Promise<Response>;
  /** Devuelve un enlace con vencimiento para definir una clave nueva. */
  resetLink(userId: string): Promise<string>;
  /** Crea el usuario y devuelve un enlace con vencimiento para definir su clave. */
  invite(email: string): Promise<string>;
  /** Desactivar debe cerrar también las sesiones abiertas. */
  setDisabled(userId: string, disabled: boolean): Promise<void>;
}

export interface KadmielEnv {
  KADMIEL_PUBLIC_KEY?: string; // Ed25519 pública (raw, base64)
  KADMIEL_DOMAIN?: string;     // dominio de esta web, sin www
}

const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const reply = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function verify(token: string, env: KadmielEnv) {
  const [h, p, s] = token.split('.');
  const key = await crypto.subtle.importKey('raw', fromB64(env.KADMIEL_PUBLIC_KEY!.trim()), { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, fromB64(s), new TextEncoder().encode(`${h}.${p}`)))) return null;
  const c = JSON.parse(new TextDecoder().decode(fromB64(p)));
  const now = Math.floor(Date.now() / 1000);
  const fine = c.iss === 'kadmiel' && c.aud === env.KADMIEL_DOMAIN && c.exp > now && c.iat <= now + 30 && c.exp - c.iat <= 60 && c.jti;
  return fine ? (c as { act: string; sub?: string; email?: string; exp: number; jti: string }) : null;
}

export async function handleKadmiel(request: Request, env: KadmielEnv, adapter: KadmielAdapter): Promise<Response> {
  if (request.method !== 'POST') return reply({ error: 'Método no permitido' }, 405);
  if (!env.KADMIEL_PUBLIC_KEY || !env.KADMIEL_DOMAIN) return reply({ error: 'Acceso de Kadmiel sin configurar' }, 503);
  try {
    const isForm = (request.headers.get('Content-Type') || '').includes('form');
    const token = isForm ? String((await request.formData()).get('token')) : String(((await request.json()) as { token?: string }).token);
    const c = await verify(token, env);
    // Las órdenes de ingreso solo llegan como formulario; las demás, solo como JSON.
    if (!c || isForm !== (c.act === 'login')) return reply({ error: 'Orden no válida' }, 401);
    if (!(await adapter.useOnce(c.jti, c.exp))) return reply({ error: 'Orden ya utilizada' }, 401);

    switch (c.act) {
      case 'list': return reply({ users: await adapter.listUsers() });
      case 'login': return await adapter.login(c.sub!);
      case 'reset': return reply({ link: await adapter.resetLink(c.sub!) });
      case 'invite': return reply({ link: await adapter.invite(c.email!) });
      case 'disable':
      case 'enable': await adapter.setDisabled(c.sub!, c.act === 'disable'); return reply({ ok: true });
      default: return reply({ error: 'Acción desconocida' }, 400);
    }
  } catch {
    return reply({ error: 'No se pudo completar la orden' }, 500);
  }
}
