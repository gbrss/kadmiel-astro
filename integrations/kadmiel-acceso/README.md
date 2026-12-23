# Kadmiel Acceso

Permite administrar los usuarios de una web desde kadmiel.cl/admin/accesos sin que Kadmiel conozca ninguna clave.

## Instalar en una web

1. Copiar `kadmiel-acceso.ts` al proyecto y pegar la llave pública en `PUBLIC_KEY`.
2. Montar `GET` y `POST /api/kadmiel` con `handleKadmiel(request, { db, domain }, adapter)`.
3. Implementar `KadmielAdapter` sobre los usuarios de esa web (solo las funciones que su sistema permita).
4. En el panel, registrar el cliente y marcar la web como conectada.

Las tablas `kadmiel_orders` y `kadmiel_resets` se crean solas en la base D1 de la web.

## Reglas

- El adaptador debe listar únicamente usuarios de administración, nunca cuentas de compradores.
- La sesión de soporte usa la misma cookie y duración del panel de la web.
- Conviene que el cliente sepa que Kadmiel puede entrar como soporte.
