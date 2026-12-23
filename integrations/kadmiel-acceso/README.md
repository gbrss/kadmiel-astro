# Kadmiel Acceso

Permite administrar los usuarios de una web desde kadmiel.cl/admin/accesos sin que Kadmiel conozca ninguna clave.

## Instalar en una web

1. Copiar `kadmiel-acceso.ts` al proyecto.
2. Crear `POST /api/kadmiel` que llame a `handleKadmiel(request, env, adapter)`.
3. Implementar `KadmielAdapter` sobre los usuarios de esa web.
4. Definir las variables `KADMIEL_PUBLIC_KEY` (la misma en todas) y `KADMIEL_DOMAIN` (dominio sin www).
5. En el panel, marcar la web como conectada.

Para `useOnce` en D1:

```sql
CREATE TABLE kadmiel_orders (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL);
```

```ts
async useOnce(jti, exp) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO kadmiel_orders (jti, exp) VALUES (?, ?)').bind(jti, exp).run();
  return r.meta.changes === 1;
}
```

## Reglas del adaptador

- Los enlaces de clave deben ser `https` del mismo dominio, de un solo uso y con vencimiento.
- La sesión de soporte debe ser corta y la cookie `HttpOnly; Secure; SameSite=Lax`.
- Conviene que la web registre los ingresos de soporte y que el cliente sepa que existen.
