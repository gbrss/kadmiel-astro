// Verifica el JWT de Cloudflare Access. Si Access no está configurado, TODO queda bloqueado (fail-closed).
// Tipos mínimos de D1 y del contexto de Pages Functions (el proyecto no usa @cloudflare/workers-types).
export interface D1Stmt { bind(...v: unknown[]): D1Stmt; run(): Promise<unknown>; all(): Promise<{ results: unknown[] }> }
export interface D1Database { prepare(q: string): D1Stmt; batch(s: D1Stmt[]): Promise<unknown> }
export interface Ctx { request: Request; env: AdminEnv }

export interface AdminEnv {
  DB: D1Database;
  CF_API_TOKEN?: string;
  CF_ACCESS_TEAM?: string; // p. ej. "kadmiel" → kadmiel.cloudflareaccess.com
  CF_ACCESS_AUD?: string;  // AUD tag de la aplicación de Access
  ADMIN_EMAIL?: string;
  KADMIEL_SIGNING_KEY?: string; // Ed25519 privada (PKCS8 en base64)
}

const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export { json };

export async function requireAdmin(request: Request, env: AdminEnv): Promise<string | Response> {
  if (!env.CF_ACCESS_TEAM || !env.CF_ACCESS_AUD || !env.ADMIN_EMAIL) return json({ error: 'Panel no configurado' }, 503);
  // Las peticiones que modifican algo deben venir del propio panel (evita CSRF).
  if (request.method !== 'GET' && request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'Origen no permitido' }, 403);
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return json({ error: 'No autorizado' }, 401);
  try {
    const [h, p, s] = token.split('.');
    const header = JSON.parse(new TextDecoder().decode(b64(h)));
    const payload = JSON.parse(new TextDecoder().decode(b64(p)));
    const certs = (await (await fetch(`https://${env.CF_ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600 } } as RequestInit)).json()) as { keys: (JsonWebKey & { kid: string })[] };
    const jwk = certs.keys.find((k) => k.kid === header.kid);
    if (!jwk) return json({ error: 'No autorizado' }, 401);
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const fine = ok && aud.includes(env.CF_ACCESS_AUD) && payload.exp * 1000 > Date.now()
      && payload.iss === `https://${env.CF_ACCESS_TEAM}.cloudflareaccess.com`
      && String(payload.email).toLowerCase() === env.ADMIN_EMAIL.toLowerCase();
    return fine ? String(payload.email) : json({ error: 'No autorizado' }, 403);
  } catch {
    return json({ error: 'No autorizado' }, 401);
  }
}

export const validDomain = (d: string) => /^([a-z0-9-]{1,63}\.)+[a-z]{2,24}$/i.test(d);
