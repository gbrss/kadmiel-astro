// Firma de órdenes hacia las webs de clientes (Ed25519). Kadmiel guarda la llave privada;
// cada web solo tiene la pública, así que una web comprometida no puede dar órdenes a otra.
const b64u = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));

export type Action = 'list' | 'login' | 'reset' | 'invite' | 'disable' | 'enable';

export async function signOrder(privateKeyB64: string, aud: string, act: Action, data: { sub?: string; email?: string } = {}) {
  const der = Uint8Array.from(atob(privateKeyB64.trim()), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const body = `${enc({ alg: 'EdDSA', typ: 'JWT' })}.${enc({ iss: 'kadmiel', aud, act, ...data, iat, exp: iat + 60, jti: crypto.randomUUID() })}`;
  return `${body}.${b64u(await crypto.subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(body)))}`;
}
